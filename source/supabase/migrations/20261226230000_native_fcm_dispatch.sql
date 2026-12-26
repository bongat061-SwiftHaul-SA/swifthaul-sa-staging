-- Send newly-created in-app notifications to native Android devices.
-- Delivery is authenticated with a dedicated Vault HMAC, not a public endpoint token.

do $block$
begin
  if not exists (select 1 from vault.secrets where name='swifthaul_user_notification_hmac') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32),'hex'),
      'swifthaul_user_notification_hmac',
      'HMAC key for trusted native FCM notification dispatch'
    );
  end if;
end
$block$;

create or replace function public.verify_swifthaul_user_notification_signature(
  p_notification_id uuid,
  p_signature text
)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select coalesce((
    select encode(
      extensions.hmac(
        convert_to(p_notification_id::text,'UTF8'),
        convert_to(s.decrypted_secret,'UTF8'),
        'sha256'
      ),
      'hex'
    ) = lower(coalesce(p_signature,''))
    from vault.decrypted_secrets s
    where s.name='swifthaul_user_notification_hmac'
    limit 1
  ),false);
$function$;

revoke all on function public.verify_swifthaul_user_notification_signature(uuid,text)
  from public, anon, authenticated;
grant execute on function public.verify_swifthaul_user_notification_signature(uuid,text)
  to service_role;

create or replace function public.dispatch_native_fcm_for_user_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_secret text;
  v_apikey text;
  v_signature text;
begin
  select s.decrypted_secret into v_secret
  from vault.decrypted_secrets s
  where s.name='swifthaul_user_notification_hmac'
  limit 1;

  select s.decrypted_secret into v_apikey
  from vault.decrypted_secrets s
  where s.name='swifthaul_ops_publishable_key'
  limit 1;

  if v_secret is null or v_apikey is null then
    raise warning 'Native FCM dispatch skipped: internal signing configuration is unavailable.';
    return new;
  end if;

  v_signature := encode(
    extensions.hmac(
      convert_to(new.id::text,'UTF8'),
      convert_to(v_secret,'UTF8'),
      'sha256'
    ),
    'hex'
  );

  perform net.http_post(
    url := 'https://tagkbropgzthsbjlhyvz.supabase.co/functions/v1/native-fcm-dispatch',
    body := jsonb_build_object('notification_id',new.id),
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'apikey',v_apikey,
      'x-swifthaul-signature',v_signature
    ),
    timeout_milliseconds := 5000
  );

  return new;
end;
$function$;

revoke all on function public.dispatch_native_fcm_for_user_notification()
  from public, anon, authenticated;

drop trigger if exists user_notification_native_fcm_dispatch on public.user_notifications;
create trigger user_notification_native_fcm_dispatch
after insert on public.user_notifications
for each row execute function public.dispatch_native_fcm_for_user_notification();
