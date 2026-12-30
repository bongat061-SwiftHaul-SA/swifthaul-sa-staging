-- Persist the exact Paystack checkout reference on pending driver memberships.
-- provider_payment_id remains the verified transaction identifier written at settlement.
alter table public.driver_memberships
  add column if not exists provider_reference text;

-- PayFast is retired for all new SwiftHaul online payments.
-- Keep only the legacy notification path for exact pre-existing PayFast attempts.
-- Historical rows are deliberately retained.

create or replace function public.apply_payfast_payment(
  p_payment_id uuid,
  p_pf_payment_id text,
  p_amount numeric,
  p_payload jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_payment public.payment_transactions%rowtype;
  v_booking public.customer_bookings%rowtype;
  v_updated integer;
begin
  select * into v_payment
  from public.payment_transactions
  where id = p_payment_id
  for update;

  if not found then return false; end if;

  -- The locked row must be a legacy PayFast attempt. Never settle a Paystack row.
  if v_payment.provider is distinct from 'payfast' then return false; end if;

  if v_payment.status = 'complete' then
    return v_payment.pf_payment_id = p_pf_payment_id;
  end if;

  if v_payment.status <> 'pending'
     or round(v_payment.amount, 2) <> round(p_amount, 2)
     or p_pf_payment_id is null
     or length(p_pf_payment_id) > 100 then
    return false;
  end if;

  select * into v_booking
  from public.customer_bookings
  where waybill = v_payment.booking_waybill
    and owner_hash = v_payment.owner_id::text
  for update;

  if not found
     or v_booking.payment_method <> 'card'
     or v_booking.paid_at is not null
     or v_booking.refunded_at is not null
     or v_booking.status not in ('pending', 'assigned') then
    return false;
  end if;

  update public.payment_transactions
  set status = 'complete',
      pf_payment_id = p_pf_payment_id,
      raw_itn = p_payload,
      completed_at = now(),
      updated_at = now()
  where id = p_payment_id
    and provider = 'payfast'
    and status = 'pending';

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then return false; end if;

  update public.customer_bookings
  set paid_at = now(),
      payment_source = 'payfast'
  where waybill = v_booking.waybill
    and owner_hash = v_payment.owner_id::text
    and payment_method = 'card'
    and paid_at is null
    and refunded_at is null
    and status in ('pending', 'assigned');

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'Booking is no longer eligible for legacy PayFast confirmation';
  end if;

  return true;
end;
$function$;

create or replace function public.apply_payfast_driver_membership(
  p_membership_id uuid,
  p_pf_payment_id text,
  p_amount numeric
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  m public.driver_memberships%rowtype;
begin
  if p_pf_payment_id is null or length(p_pf_payment_id) not between 1 and 100 or p_amount is null then
    return false;
  end if;

  select * into m
  from public.driver_memberships
  where id = p_membership_id
  for update;

  if not found then return false; end if;

  -- PayFast can never activate a membership initialized for Paystack.
  if m.provider is distinct from 'payfast' then return false; end if;

  if m.status = 'active' and m.provider_payment_id = p_pf_payment_id then return true; end if;
  if m.status <> 'pending'
     or m.provider_payment_id is not null
     or round(m.amount_cents::numeric / 100, 2) <> round(p_amount, 2) then
    return false;
  end if;

  if exists (
    select 1 from public.driver_memberships
    where driver_user_id = m.driver_user_id
      and status = 'active'
      and ends_at > now()
  ) then
    return false;
  end if;

  update public.driver_memberships
  set status = 'active',
      starts_at = now(),
      ends_at = case when plan = 'monthly' then now() + interval '1 month' else now() + interval '1 year' end,
      provider_payment_id = p_pf_payment_id,
      updated_at = now()
  where id = m.id
    and provider = 'payfast'
    and status = 'pending';

  if not found then return false; end if;

  insert into public.driver_membership_revenue_ledger(
    event_key, driver_user_id, membership_id, event_type, amount_cents, provider_reference, description
  )
  values (
    'membership-paid:' || m.id, m.driver_user_id, m.id, 'subscription_paid',
    m.amount_cents, p_pf_payment_id, 'Verified legacy PayFast driver membership payment'
  )
  on conflict(event_key) do nothing;

  return true;
end;
$function$;

revoke all on function public.apply_payfast_payment(uuid, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.apply_payfast_payment(uuid, text, numeric, jsonb) to service_role;
revoke all on function public.apply_payfast_driver_membership(uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.apply_payfast_driver_membership(uuid, text, numeric) to service_role;
revoke all on function public.apply_payfast_wallet_repayment(uuid, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.apply_payfast_wallet_repayment(uuid, text, numeric, jsonb) to service_role;

-- Prevent concurrent Paystack Premium checkouts for one driver.
-- Legacy PayFast pending rows are excluded and remain available for reconciliation.
create unique index if not exists driver_memberships_one_pending_paystack_per_driver
  on public.driver_memberships(driver_user_id)
  where status = 'pending' and provider = 'paystack';
