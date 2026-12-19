alter table public.driver_payout_requests
  add column if not exists request_source text not null default 'manual',
  add column if not exists auto_approved_at timestamptz,
  add column if not exists auto_approved_reason text;
alter table public.driver_payout_requests drop constraint if exists driver_payout_requests_request_source_check;
alter table public.driver_payout_requests add constraint driver_payout_requests_request_source_check
  check (request_source in ('manual','delivery_auto'));
alter table public.paystack_driver_payout_records alter column initiated_by drop not null;
alter table public.driver_delivery_payout_queue drop constraint if exists driver_delivery_payout_queue_transfer_reference_key;
create index if not exists driver_delivery_payout_queue_transfer_reference_idx
  on public.driver_delivery_payout_queue(transfer_reference) where transfer_reference is not null;

create or replace function public.claim_driver_delivery_payout_batch(p_driver_user_id uuid,p_trigger_queue_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  v_profile public.driver_profiles%rowtype;
  v_user_role text;
  v_bank jsonb;
  v_cash_balance bigint;
  v_open_request uuid;
  v_queue_ids uuid[];
  v_amount bigint;
  v_request public.driver_payout_requests%rowtype;
begin
  if p_driver_user_id is null or p_trigger_queue_id is null then return jsonb_build_object('status','invalid_request'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_driver_user_id::text,0));
  if not exists(select 1 from public.driver_delivery_payout_queue q where q.id=p_trigger_queue_id and q.driver_user_id=p_driver_user_id and q.status='queued')
    then return jsonb_build_object('status','no_work'); end if;
  select role into v_user_role from public.user_profiles where id=p_driver_user_id and account_status='active';
  if v_user_role is distinct from 'driver' then
    update public.driver_delivery_payout_queue set status='held',hold_reason='driver_account_not_active',updated_at=now() where driver_user_id=p_driver_user_id and status='queued';
    return jsonb_build_object('status','held','reason','driver_account_not_active');
  end if;
  select * into v_profile from public.driver_profiles where user_id=p_driver_user_id for update;
  if not found or v_profile.verification_status<>'approved' then
    update public.driver_delivery_payout_queue set status='held',hold_reason='driver_profile_not_approved',updated_at=now() where driver_user_id=p_driver_user_id and status='queued';
    return jsonb_build_object('status','held','reason','driver_profile_not_approved');
  end if;
  select coalesce(sum(amount_cents),0)::bigint into v_cash_balance from public.driver_cash_clearing_ledger where driver_user_id=p_driver_user_id;
  if v_cash_balance>0 then
    update public.driver_delivery_payout_queue set status='held',hold_reason='cash_liability_outstanding',updated_at=now() where driver_user_id=p_driver_user_id and status='queued';
    return jsonb_build_object('status','held','reason','cash_liability_outstanding','outstanding_cash_cents',v_cash_balance);
  end if;
  select id into v_open_request from public.driver_payout_requests where driver_user_id=p_driver_user_id and status in ('pending','approved') order by created_at desc limit 1 for update;
  if v_open_request is not null then
    update public.driver_delivery_payout_queue set status='held',hold_reason='open_payout_request',updated_at=now() where driver_user_id=p_driver_user_id and status='queued';
    return jsonb_build_object('status','held','reason','open_payout_request','payout_request_id',v_open_request);
  end if;
  update public.driver_delivery_payout_queue set status='queued',hold_reason=null,updated_at=now()
   where driver_user_id=p_driver_user_id and status='held' and hold_reason in ('cash_liability_outstanding','open_payout_request');
  if v_profile.bank_details_encrypted is null or v_profile.account_number_aesgcm is null or v_profile.account_number_aesgcm not like 'v1:%:%' then
    update public.driver_delivery_payout_queue set status='held',hold_reason='verified_bank_details_unavailable',updated_at=now() where driver_user_id=p_driver_user_id and status='queued';
    return jsonb_build_object('status','held','reason','verified_bank_details_unavailable');
  end if;
  begin v_bank:=public.decrypt_driver_pii(v_profile.bank_details_encrypted)::jsonb; exception when others then v_bank:='{}'::jsonb; end;
  if coalesce(v_bank->>'bank_name','') not in ('FNB','Nedbank','Standard Bank','Absa','Capitec','TymeBank')
    or length(coalesce(v_bank->>'account_holder','')) not between 2 and 120
    or coalesce(v_bank->>'account_type','') not in ('current','cheque','savings','transmission','other')
    or coalesce(v_bank->>'universal_branch_code','') !~ '^[0-9]{6}$' then
    update public.driver_delivery_payout_queue set status='held',hold_reason='verified_bank_details_unavailable',updated_at=now() where driver_user_id=p_driver_user_id and status='queued';
    return jsonb_build_object('status','held','reason','verified_bank_details_unavailable');
  end if;
  update public.driver_delivery_payout_queue q set status='held',hold_reason='delivery_verification_changed',updated_at=now()
   where q.driver_user_id=p_driver_user_id and q.status='queued'
   and not exists(
    select 1 from public.customer_bookings b where b.waybill=q.waybill and b.driver_user_id=p_driver_user_id
      and b.status='delivered' and b.refunded_at is null and b.paid_at is not null
      and (b.payment_method='cash' or exists(select 1 from public.payment_transactions pt where pt.booking_waybill=b.waybill and pt.provider='paystack' and pt.status='complete'))
      and exists(select 1 from public.driver_earnings_ledger l where l.driver_user_id=p_driver_user_id and l.event_key='paid-delivery:'||b.waybill and l.amount_cents=q.amount_cents and l.amount_cents>0)
   );
  select array_agg(x.id),coalesce(sum(x.amount_cents),0)::bigint into v_queue_ids,v_amount
   from (select q.id,q.amount_cents from public.driver_delivery_payout_queue q
     where q.driver_user_id=p_driver_user_id and q.status='queued' and q.payout_request_id is null
     order by q.queued_at for update skip locked) x;
  if coalesce(array_length(v_queue_ids,1),0)=0 then return jsonb_build_object('status','no_eligible_work'); end if;
  if v_amount<1000 then return jsonb_build_object('status','below_minimum','amount_cents',v_amount,'minimum_cents',1000); end if;
  insert into public.driver_payout_requests(driver_user_id,amount_cents,bank_name,account_holder,account_number,account_number_aesgcm,account_number_last4,account_type,branch_code,status,reviewed_at,request_source,auto_approved_at,auto_approved_reason)
  values(p_driver_user_id,v_amount,v_bank->>'bank_name',v_bank->>'account_holder',null,v_profile.account_number_aesgcm,null,v_bank->>'account_type',v_bank->>'universal_branch_code','approved',now(),'delivery_auto',now(),'Batch of verified delivered waybills with recipient PIN confirmation; cash liability cleared.')
  returning * into v_request;
  insert into public.driver_earnings_ledger(driver_user_id,event_key,event_type,amount_cents,payout_request_id,description)
  values(p_driver_user_id,'payout-reserve:'||v_request.id::text,'payout_reserved',-v_amount,v_request.id,'Reserved for automatic verified-delivery payout batch '||v_request.id);
  update public.driver_delivery_payout_queue set payout_request_id=v_request.id,status='initiating',hold_reason=null,initiated_at=now(),attempt_count=attempt_count+1,updated_at=now()
   where id=any(v_queue_ids) and status='queued';
  return jsonb_build_object('status','ready','payout_request_id',v_request.id,'driver_user_id',p_driver_user_id,'amount_cents',v_amount,'waybill_count',array_length(v_queue_ids,1));
end
$function$;
revoke all on function public.claim_driver_delivery_payout_batch(uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_driver_delivery_payout_batch(uuid,uuid) to service_role;

do $block$
begin
  if not exists(select 1 from vault.secrets where name='swifthaul_delivery_payout_hmac') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'swifthaul_delivery_payout_hmac','HMAC key for signed automatic delivery payout worker requests');
  end if;
end
$block$;
create or replace function public.verify_swifthaul_delivery_payout_signature(p_driver_user_id uuid,p_queue_id uuid,p_signature text)
returns boolean language sql security definer set search_path=''
as $function$
  select coalesce((select encode(extensions.hmac(convert_to(p_driver_user_id::text||':'||p_queue_id::text,'UTF8'),convert_to(s.decrypted_secret,'UTF8'),'sha256'),'hex')=lower(coalesce(p_signature,''))
    from vault.decrypted_secrets s where s.name='swifthaul_delivery_payout_hmac' limit 1),false);
$function$;
revoke all on function public.verify_swifthaul_delivery_payout_signature(uuid,uuid,text) from public,authenticated;
grant execute on function public.verify_swifthaul_delivery_payout_signature(uuid,uuid,text) to anon;

create or replace function public.invoke_driver_delivery_payout_worker()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_secret text; v_apikey text; v_signature text;
begin
  if new.status<>'queued' then return new; end if;
  if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='swifthaul_delivery_payout_hmac' limit 1;
  select decrypted_secret into v_apikey from vault.decrypted_secrets where name='swifthaul_ops_publishable_key' limit 1;
  if v_secret is null or v_apikey is null then
    update public.driver_delivery_payout_queue set status='held',hold_reason='payout_worker_configuration_unavailable',updated_at=now() where id=new.id;
    return new;
  end if;
  v_signature:=encode(extensions.hmac(convert_to(new.driver_user_id::text||':'||new.id::text,'UTF8'),convert_to(v_secret,'UTF8'),'sha256'),'hex');
  perform net.http_post(url:='https://tagkbropgzthsbjlhyvz.supabase.co/functions/v1/driver-delivery-payout-worker',
    body:=jsonb_build_object('driver_user_id',new.driver_user_id,'trigger_queue_id',new.id),
    headers:=jsonb_build_object('Content-Type','application/json','apikey',v_apikey,'x-swifthaul-signature',v_signature),timeout_milliseconds:=5000);
  return new;
end
$function$;
revoke all on function public.invoke_driver_delivery_payout_worker() from public,anon,authenticated;
drop trigger if exists driver_delivery_payout_worker_hook on public.driver_delivery_payout_queue;
create trigger driver_delivery_payout_worker_hook after insert or update of status on public.driver_delivery_payout_queue
for each row execute function public.invoke_driver_delivery_payout_worker();
