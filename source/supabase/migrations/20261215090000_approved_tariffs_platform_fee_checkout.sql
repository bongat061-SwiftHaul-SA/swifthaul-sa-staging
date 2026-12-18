-- Approved SwiftHaul commercial tariffs and separate platform fee.
-- Delivery fare remains customer_bookings.price so the existing 75/25 driver split
-- continues to apply to the delivery fare only. VAT is deliberately not calculated.
alter table public.customer_bookings
  add column if not exists platform_fee_cents integer not null default 0;

alter table public.customer_bookings
  drop constraint if exists customer_bookings_platform_fee_nonnegative;
alter table public.customer_bookings
  add constraint customer_bookings_platform_fee_nonnegative
  check (platform_fee_cents >= 0) not valid;
alter table public.customer_bookings
  validate constraint customer_bookings_platform_fee_nonnegative;

create or replace function public.customer_dash_preview_voucher(
  p_user_id uuid, p_voucher_code text, p_gross_cents bigint, p_platform_fee_cents bigint default 6000
) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
  v_milestone public.customer_dash_milestones%rowtype;
  v_discount bigint;
  v_payable bigint;
begin
  if p_user_id is null or p_gross_cents < 20000 or p_platform_fee_cents < 0
     or length(trim(coalesce(p_voucher_code,''))) < 4 then
    raise exception 'voucher_requires_quote_of_at_least_R200' using errcode='22023';
  end if;
  select dm.* into v_milestone
    from public.customer_dash_milestones dm
   where dm.user_id=p_user_id
     and upper(dm.voucher_code)=upper(trim(p_voucher_code))
     and dm.status='redeemed'
     and (dm.voucher_applied_booking_waybill is null or (
       dm.voucher_applied_at < now()-interval '15 minutes'
       and not exists(select 1 from public.customer_bookings b where b.waybill=dm.voucher_applied_booking_waybill)
     ))
   limit 1;
  if not found then raise exception 'voucher_invalid_already_used_or_not_redeemed' using errcode='22023'; end if;
  v_discount := least(v_milestone.reward_cents::bigint,greatest(0,p_gross_cents-100));
  if v_discount<=0 then raise exception 'voucher_not_applicable' using errcode='22023'; end if;
  v_payable := p_gross_cents+p_platform_fee_cents-v_discount;
  return jsonb_build_object('valid',true,'voucher_code',v_milestone.voucher_code,
    'discount_cents',v_discount,'gross_cents',p_gross_cents,
    'platform_fee_cents',p_platform_fee_cents,'customer_total_cents',v_payable);
end;
$$;

revoke all on function public.customer_dash_preview_voucher(uuid,text,bigint,bigint) from public,anon,authenticated;
grant execute on function public.customer_dash_preview_voucher(uuid,text,bigint,bigint) to service_role;

create or replace function public.customer_dash_claim_voucher(
  p_user_id uuid, p_voucher_code text, p_booking_waybill text, p_gross_cents bigint
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  m public.customer_dash_milestones%rowtype;
  discount bigint;
  payable bigint;
begin
  if p_gross_cents < 20000 then raise exception 'voucher_requires_quote_of_at_least_R200'; end if;
  if length(trim(coalesce(p_voucher_code,''))) < 4 or length(p_booking_waybill)>100 then
    raise exception 'invalid_voucher_request';
  end if;
  select * into m from public.customer_dash_milestones
   where user_id=p_user_id and upper(voucher_code)=upper(trim(p_voucher_code))
     and status='redeemed'
     and (voucher_applied_booking_waybill is null or (
       voucher_applied_at < now()-interval '15 minutes'
       and not exists(select 1 from public.customer_bookings b where b.waybill=voucher_applied_booking_waybill)
     ))
   for update;
  if not found then raise exception 'voucher_invalid_already_used_or_not_redeemed'; end if;
  discount := least(m.reward_cents::bigint,greatest(0,p_gross_cents-100));
  if discount<=0 then raise exception 'voucher_not_applicable'; end if;
  payable := p_gross_cents+6000-discount;
  update public.customer_dash_milestones
     set voucher_applied_booking_waybill=p_booking_waybill,voucher_applied_at=now()
   where id=m.id;
  return jsonb_build_object('ok',true,'milestone_id',m.id,'voucher_code',m.voucher_code,
    'discount_cents',discount,'gross_cents',p_gross_cents,
    'platform_fee_cents',6000,'customer_total_cents',payable);
end;
$$;

create or replace function public.create_wallet_funded_booking(
  p_owner_hash text, p_quote_id uuid, p_waybill text, p_pin text, p_booking jsonb
) returns jsonb
language plpgsql set search_path=public as $$
declare
  v_quote public.delivery_quotes%rowtype;
  v_wallet public.wallet_accounts%rowtype;
  v_existing public.customer_bookings%rowtype;
  v_refund_used bigint;
  v_promo_used bigint;
  v_total_cents bigint;
  v_order public.customer_bookings%rowtype;
begin
  if p_owner_hash is null or p_quote_id is null or p_booking is null
     or jsonb_typeof(p_booking)<>'object'
     or p_waybill !~ '^SH-[A-F0-9-]{36}$'
     or p_pin !~ '^\d{4}$'
     or length(trim(coalesce(p_booking->>'recipient','')))=0
     or length(p_booking->>'recipient')>500 then
    raise exception 'Invalid wallet booking request' using errcode='22023';
  end if;
  select * into v_existing from public.customer_bookings where quote_id=p_quote_id and owner_hash=p_owner_hash for update;
  if found then return jsonb_build_object('order',to_jsonb(v_existing),'already_created',true); end if;
  select * into v_quote from public.delivery_quotes where id=p_quote_id and owner_hash=p_owner_hash and expires_at>now() for update;
  if not found then raise exception 'Quote expired or not found' using errcode='P0002'; end if;
  select * into v_wallet from public.wallet_accounts where owner_hash=p_owner_hash for update;
  if not found then raise exception 'Wallet account not found' using errcode='P0002'; end if;

  v_total_cents := round(v_quote.price*100)::bigint+6000;
  if v_total_cents<=0 then raise exception 'Invalid booking total' using errcode='22023'; end if;
  v_refund_used := least(v_wallet.refund_cents,v_total_cents);
  v_promo_used := v_total_cents-v_refund_used;
  if v_promo_used>greatest(0,v_wallet.promo_cents-v_wallet.promo_debt_cents) then
    raise exception 'Insufficient wallet balance' using errcode='P0001';
  end if;

  insert into public.customer_bookings (
    waybill,owner_hash,pin,pickup,dropoff,recipient,vehicle,price,
    platform_fee_cents,customer_total_cents,
    distance_meters,price_band,quote_id,scheduled_at,return_address,return_at,
    load,distance_fee,payment_method,counter_offer,counter_offer_status,
    pickup_latitude,pickup_longitude,pickup_plus_code,pickup_geohash,
    dropoff_latitude,dropoff_longitude,dropoff_plus_code,dropoff_geohash,
    payment_source,paid_at,wallet_refund_used,wallet_promo_used
  ) values (
    p_waybill,p_owner_hash,p_pin,v_quote.pickup,v_quote.dropoff,trim(p_booking->>'recipient'),
    v_quote.vehicle,v_quote.price,6000,v_total_cents,
    v_quote.distance_meters,v_quote.price_band,v_quote.id,
    nullif(p_booking->>'scheduled_at','')::timestamptz,nullif(p_booking->>'return_address',''),
    nullif(p_booking->>'return_at','')::timestamptz,v_quote.load,v_quote.distance_fee,'dispatch',
    nullif(p_booking->>'counter_offer','')::numeric,coalesce(p_booking->>'counter_offer_status','none'),
    nullif(p_booking->>'pickup_latitude','')::double precision,
    nullif(p_booking->>'pickup_longitude','')::double precision,
    nullif(p_booking->>'pickup_plus_code',''),nullif(p_booking->>'pickup_geohash',''),
    nullif(p_booking->>'dropoff_latitude','')::double precision,
    nullif(p_booking->>'dropoff_longitude','')::double precision,
    nullif(p_booking->>'dropoff_plus_code',''),nullif(p_booking->>'dropoff_geohash',''),
    'wallet',now(),v_refund_used,v_promo_used
  ) returning * into v_order;

  update public.wallet_accounts set refund_cents=refund_cents-v_refund_used,
    promo_cents=promo_cents-v_promo_used where owner_hash=p_owner_hash;
  insert into public.wallet_ledger(id,owner_hash,event_key,refund_delta,promo_delta,description,promo_debt_delta)
  values(gen_random_uuid(),p_owner_hash,'wallet-booking:'||p_waybill,-v_refund_used,-v_promo_used,
    'Wallet payment for delivery booking '||p_waybill,0);
  return jsonb_build_object('order',to_jsonb(v_order),'already_created',false);
end;
$$;

create or replace function public.record_driver_cash_receipt(
  p_waybill text,p_amount_cents bigint,p_customer_signed_name text,p_customer_signature_object text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_driver uuid:=auth.uid();
  v_booking public.customer_bookings%rowtype;
  v_expected bigint;
  v_receipt public.driver_cash_receipts%rowtype;
  v_reference text;
begin
  if v_driver is null or p_waybill is null or length(trim(p_waybill)) not between 3 and 100
    or p_amount_cents is null or p_amount_cents<=0
    or p_customer_signed_name is null or length(trim(p_customer_signed_name)) not between 2 and 120
    or p_customer_signature_object is null
    or p_customer_signature_object not like v_driver::text||'/%'
    or length(trim(p_customer_signature_object)) not between 3 and 500
    or not exists(select 1 from storage.objects so where so.bucket_id='driver-cash-receipts'
      and so.name=trim(p_customer_signature_object) and so.owner_id=v_driver::text) then
    raise exception 'Valid cash receipt details and customer signature are required' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_driver::text,0));
  perform pg_advisory_xact_lock(hashtextextended(p_waybill,0));
  select * into v_booking from public.customer_bookings where waybill=p_waybill for update;
  if not found then raise exception 'Booking not found' using errcode='P0002'; end if;
  if not exists(select 1 from public.user_profiles where id=v_driver and role='driver' and account_status='active')
    or not exists(select 1 from public.driver_profiles where user_id=v_driver and verification_status='approved') then
    raise exception 'Approved active driver required' using errcode='42501';
  end if;
  if v_booking.driver_user_id is distinct from v_driver or v_booking.payment_method<>'cash' or v_booking.status<>'delivered' then
    raise exception 'Only the assigned driver on a delivered cash booking may record receipt' using errcode='42501';
  end if;
  if v_booking.paid_at is not null then raise exception 'This booking is already recorded as paid' using errcode='23505'; end if;
  v_expected:=coalesce(v_booking.customer_total_cents,round(v_booking.price*100)::bigint);
  if p_amount_cents<>v_expected then raise exception 'Cash amount does not match the confirmed booking total' using errcode='22023'; end if;

  v_reference:='SHC-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,16));
  insert into public.driver_cash_receipts(waybill,driver_user_id,amount_cents,customer_signed_name,customer_signature_object,receipt_reference)
  values(p_waybill,v_driver,p_amount_cents,trim(p_customer_signed_name),trim(p_customer_signature_object),v_reference)
  returning * into v_receipt;
  insert into public.driver_cash_clearing_ledger(driver_user_id,event_key,event_type,amount_cents,waybill,cash_receipt_id,description,created_by)
  values(v_driver,'cash-received:'||v_receipt.id,'cash_received_from_customer',p_amount_cents,
    p_waybill,v_receipt.id,'Customer cash received for waybill '||p_waybill,v_driver);
  update public.customer_bookings set paid_at=now(),payment_source='cash' where waybill=p_waybill and paid_at is null;
  return jsonb_build_object('receipt_id',v_receipt.id,'receipt_reference',v_reference,
    'amount_cents',p_amount_cents,'currency','ZAR','status','cash_received_pending_company_reconciliation');
end;
$$;

create or replace function public.request_booking_refund(
  p_owner_id uuid,p_waybill text,p_request_type text,p_reason text
) returns jsonb language plpgsql set search_path=public as $$
declare
  v_booking public.customer_bookings%rowtype;
  v_existing public.booking_refund_requests%rowtype;
  v_source text:='none';
  v_amount bigint:=0;
  v_refund bigint:=0;
  v_promo bigint:=0;
  v_req public.booking_refund_requests%rowtype;
begin
  if p_owner_id is null or p_waybill is null or length(p_waybill)>100
     or p_request_type is null or p_request_type not in ('cancellation','refund')
     or p_reason is null or length(trim(p_reason))<3 or length(p_reason)>1000 then
    raise exception 'Invalid refund request' using errcode='22023';
  end if;
  select * into v_booking from public.customer_bookings
    where waybill=p_waybill and owner_hash=p_owner_id::text for update;
  if not found then raise exception 'Booking not found' using errcode='P0002'; end if;
  if v_booking.refunded_at is not null then raise exception 'Booking already refunded' using errcode='23505'; end if;
  if p_request_type='cancellation' then
    if v_booking.status not in ('pending','assigned','accepted') then raise exception 'Booking can no longer be cancelled online' using errcode='55000'; end if;
  elsif v_booking.status not in ('failed','cancelled') then
    raise exception 'Refund requests are available for failed or cancelled deliveries' using errcode='55000';
  end if;
  if v_booking.paid_at is not null then
    if v_booking.payment_source='wallet' then
      v_source:='wallet'; v_refund:=v_booking.wallet_refund_used; v_promo:=v_booking.wallet_promo_used; v_amount:=v_refund+v_promo;
    else
      v_source:='provider';
      select round(pt.amount*100)::bigint into v_amount
        from public.payment_transactions pt
       where pt.booking_waybill=v_booking.waybill and pt.status='complete'
       order by pt.completed_at desc nulls last,pt.created_at desc limit 1;
      if v_amount is null then
        v_amount:=coalesce(v_booking.customer_total_cents,round(v_booking.price*100)::bigint);
      end if;
      if v_amount<=0 then raise exception 'Verified provider payment amount not found' using errcode='55000'; end if;
    end if;
  end if;
  select * into v_existing from public.booking_refund_requests
   where waybill=p_waybill and status in ('pending','approved','provider_pending') for update;
  if found then return jsonb_build_object('request',to_jsonb(v_existing),'already_requested',true); end if;
  insert into public.booking_refund_requests(owner_id,waybill,request_type,reason,refund_source,refund_amount_cents,
    refund_wallet_refund_cents,refund_wallet_promo_cents)
  values(p_owner_id,p_waybill,p_request_type,trim(p_reason),v_source,v_amount,v_refund,v_promo)
  returning * into v_req;
  if p_request_type='cancellation' then
    update public.payment_transactions set status='cancelled',updated_at=now()
      where booking_waybill=p_waybill and status='pending';
    update public.customer_bookings set status='cancelled',cancelled_at=now()
      where waybill=p_waybill and status in ('pending','assigned','accepted');
  end if;
  return jsonb_build_object('request',to_jsonb(v_req),'already_requested',false);
end;
$$;

revoke all on function public.create_wallet_funded_booking(text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.create_wallet_funded_booking(text,uuid,text,text,jsonb) to service_role;
revoke all on function public.record_driver_cash_receipt(text,bigint,text,text) from public,anon;
grant execute on function public.record_driver_cash_receipt(text,bigint,text,text) to authenticated;
