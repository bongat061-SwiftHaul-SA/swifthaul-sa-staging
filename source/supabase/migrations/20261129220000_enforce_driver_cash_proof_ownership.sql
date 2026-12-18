-- Ensure cash proof files are owned by the authenticated driver, not merely
-- stored under a path that begins with that driver's UUID.
create or replace function public.record_driver_cash_receipt(
  p_waybill text,
  p_amount_cents bigint,
  p_customer_signed_name text,
  p_customer_signature_object text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_driver uuid := auth.uid();
  v_booking public.customer_bookings%rowtype;
  v_expected bigint;
  v_receipt public.driver_cash_receipts%rowtype;
  v_reference text;
begin
  if v_driver is null or p_waybill is null or length(trim(p_waybill)) not between 3 and 100
    or p_amount_cents is null or p_amount_cents <= 0
    or p_customer_signed_name is null or length(trim(p_customer_signed_name)) not between 2 and 120
    or p_customer_signature_object is null
    or p_customer_signature_object not like v_driver::text || '/%'
    or length(trim(p_customer_signature_object)) not between 3 and 500
    or not exists (select 1 from storage.objects so
      where so.bucket_id='driver-cash-receipts'
        and so.name=trim(p_customer_signature_object)
        and so.owner_id=v_driver::text) then
    raise exception 'Valid cash receipt details and customer signature are required' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_driver::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_waybill, 0));
  select * into v_booking from public.customer_bookings where waybill = p_waybill for update;
  if not found then raise exception 'Booking not found' using errcode='P0002'; end if;
  if not exists (select 1 from public.user_profiles where id=v_driver and role='driver' and account_status='active')
    or not exists (select 1 from public.driver_profiles where user_id=v_driver and verification_status='approved') then
    raise exception 'Approved active driver required' using errcode='42501';
  end if;
  if v_booking.driver_user_id is distinct from v_driver or v_booking.payment_method <> 'cash'
    or v_booking.status <> 'delivered' then
    raise exception 'Only the assigned driver on an active cash booking may record receipt' using errcode='42501';
  end if;
  if v_booking.paid_at is not null then
    raise exception 'This booking is already recorded as paid' using errcode='23505';
  end if;
  v_expected := round(v_booking.price * 100)::bigint;
  if coalesce(v_booking.assistance_requested,false) and v_booking.assistance_status = 'accepted' then
    v_expected := v_expected + coalesce(v_booking.assistance_fee_cents,0);
  end if;
  if p_amount_cents <> v_expected then
    raise exception 'Cash amount does not match the confirmed booking total' using errcode='22023';
  end if;
  v_reference := 'SHC-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,16));
  insert into public.driver_cash_receipts(
    waybill,driver_user_id,amount_cents,customer_signed_name,customer_signature_object,receipt_reference
  ) values (p_waybill,v_driver,p_amount_cents,trim(p_customer_signed_name),trim(p_customer_signature_object),v_reference)
  returning * into v_receipt;
  insert into public.driver_cash_clearing_ledger(
    driver_user_id,event_key,event_type,amount_cents,waybill,cash_receipt_id,description,created_by
  ) values (v_driver,'cash-received:' || v_receipt.id,'cash_received_from_customer',p_amount_cents,
    p_waybill,v_receipt.id,'Customer cash received for waybill ' || p_waybill,v_driver);
  update public.customer_bookings set paid_at = now(), payment_source = 'cash'
    where waybill = p_waybill and paid_at is null;
  return jsonb_build_object('receipt_id',v_receipt.id,'receipt_reference',v_reference,
    'amount_cents',p_amount_cents,'currency','ZAR','status','cash_received_pending_company_reconciliation');
end;
$function$;

create or replace function public.submit_driver_cash_deposit_proof(
  p_deposit_id uuid, p_proof_object text, p_driver_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_driver uuid := auth.uid();
  v_deposit public.driver_cash_deposits%rowtype;
begin
  if v_driver is null
     or not exists (select 1 from public.user_profiles where id=v_driver and role='driver' and account_status='active')
     or not exists (select 1 from public.driver_profiles where user_id=v_driver and verification_status='approved') then
    raise exception 'Approved active driver required' using errcode='42501';
  end if;
  if p_deposit_id is null or p_proof_object is null
    or p_proof_object not like v_driver::text || '/%'
    or length(trim(p_proof_object)) not between 3 and 500
    or not exists (select 1 from storage.objects so
      where so.bucket_id='driver-cash-deposit-proofs'
        and so.name=trim(p_proof_object)
        and so.owner_id=v_driver::text)
    or (p_driver_note is not null and length(p_driver_note)>500) then
    raise exception 'Valid deposit proof is required' using errcode='22023';
  end if;
  update public.driver_cash_deposits
    set proof_object=trim(p_proof_object),driver_note=nullif(trim(p_driver_note),''),
        status='proof_submitted',updated_at=now()
    where id=p_deposit_id and driver_user_id=v_driver and status='awaiting_deposit'
    returning * into v_deposit;
  if not found then raise exception 'Pending deposit instruction not found' using errcode='P0002'; end if;
  return jsonb_build_object('id',v_deposit.id,'reference',v_deposit.reference,'status',v_deposit.status);
end;
$function$;

revoke all on function public.record_driver_cash_receipt(text,bigint,text,text) from public, anon;
revoke all on function public.submit_driver_cash_deposit_proof(uuid,text,text) from public, anon;
grant execute on function public.record_driver_cash_receipt(text,bigint,text,text) to authenticated;
grant execute on function public.submit_driver_cash_deposit_proof(uuid,text,text) to authenticated;
