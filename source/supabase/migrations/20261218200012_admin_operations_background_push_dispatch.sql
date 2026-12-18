alter table public.admin_operations_events
  add column if not exists push_status text not null default 'queued',
  add column if not exists push_sent_at timestamptz,
  add column if not exists push_last_attempt_at timestamptz,
  add column if not exists push_last_error text;
alter table public.admin_operations_events drop constraint if exists admin_operations_events_push_status_check;
alter table public.admin_operations_events add constraint admin_operations_events_push_status_check
  check (push_status in ('queued','processing','sent','failed','skipped'));
do $block$
begin
  if not exists (select 1 from vault.secrets where name='swifthaul_ops_event_hmac') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'swifthaul_ops_event_hmac',
      'HMAC key for signed internal Admin operations event push dispatch');
  end if;
end
$block$;
create or replace function public.verify_swifthaul_ops_event_signature(p_event_id uuid,p_signature text)
returns boolean language sql security definer set search_path=''
as $function$
  select coalesce((
    select encode(extensions.hmac(convert_to(p_event_id::text,'UTF8'),convert_to(s.decrypted_secret,'UTF8'),'sha256'),'hex')=lower(coalesce(p_signature,''))
    from vault.decrypted_secrets s where s.name='swifthaul_ops_event_hmac' limit 1
  ),false);
$function$;
revoke all on function public.verify_swifthaul_ops_event_signature(uuid,text) from public,authenticated;
grant execute on function public.verify_swifthaul_ops_event_signature(uuid,text) to anon;
create or replace function public.dispatch_admin_operations_event_push()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_secret text; v_signature text;
begin
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s where s.name='swifthaul_ops_event_hmac' limit 1;
  if v_secret is null then
    update public.admin_operations_events set push_status='failed',push_last_error='Internal push signing key unavailable',updated_at=now() where id=new.id;
    return new;
  end if;
  v_signature:=encode(extensions.hmac(convert_to(new.id::text,'UTF8'),convert_to(v_secret,'UTF8'),'sha256'),'hex');
  perform net.http_post(
    url:='https://tagkbropgzthsbjlhyvz.supabase.co/functions/v1/operations-centre',
    body:=jsonb_build_object('action','dispatch_event_push','event_id',new.id),
    headers:=jsonb_build_object('Content-Type','application/json','x-swifthaul-signature',v_signature),
    timeout_milliseconds:=5000
  );
  return new;
end
$function$;
revoke all on function public.dispatch_admin_operations_event_push() from public,anon,authenticated;
drop trigger if exists admin_operations_event_push on public.admin_operations_events;
create trigger admin_operations_event_push after insert on public.admin_operations_events
for each row execute function public.dispatch_admin_operations_event_push();
