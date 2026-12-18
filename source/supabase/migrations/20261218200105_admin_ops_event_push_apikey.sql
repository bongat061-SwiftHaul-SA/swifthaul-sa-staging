create or replace function public.dispatch_admin_operations_event_push()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_secret text; v_apikey text; v_signature text;
begin
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s where s.name='swifthaul_ops_event_hmac' limit 1;
  select s.decrypted_secret into v_apikey from vault.decrypted_secrets s where s.name='swifthaul_ops_publishable_key' limit 1;
  if v_secret is null or v_apikey is null then
    update public.admin_operations_events set push_status='failed',push_last_error='Internal push configuration unavailable',updated_at=now() where id=new.id;
    return new;
  end if;
  v_signature:=encode(extensions.hmac(convert_to(new.id::text,'UTF8'),convert_to(v_secret,'UTF8'),'sha256'),'hex');
  perform net.http_post(
    url:='https://tagkbropgzthsbjlhyvz.supabase.co/functions/v1/operations-centre',
    body:=jsonb_build_object('action','dispatch_event_push','event_id',new.id),
    headers:=jsonb_build_object('Content-Type','application/json','apikey',v_apikey,'x-swifthaul-signature',v_signature),
    timeout_milliseconds:=5000
  );
  return new;
end
$function$;
