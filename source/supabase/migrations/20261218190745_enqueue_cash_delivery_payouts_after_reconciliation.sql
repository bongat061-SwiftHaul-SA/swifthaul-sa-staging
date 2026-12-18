-- Queue cash-delivery earnings only after the driver's full cash liability
-- has been reconciled against SwiftHaul's actual bank statement.
-- The existing cash workflow records the full customer collection as a liability;
-- it does not create a Paystack transfer until that liability reaches zero.

create or replace function public.enqueue_reconciled_cash_delivery_payouts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_outstanding bigint;
begin
  if new.event_type <> 'cash_deposit_reconciled' then
    return new;
  end if;

  -- Serialize this decision with cash receipt/deposit activity for this driver.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.driver_user_id::text, 0)
  );

  select coalesce(sum(l.amount_cents), 0)::bigint
    into v_outstanding
  from public.driver_cash_clearing_ledger l
  where l.driver_user_id = new.driver_user_id;

  -- A partial deposit must never release delivery earnings.
  if v_outstanding <> 0 then
    return new;
  end if;

  insert into public.driver_delivery_payout_queue (
    waybill,
    driver_user_id,
    amount_cents,
    currency,
    status
  )
  select
    b.waybill,
    e.driver_user_id,
    e.amount_cents,
    'ZAR',
    'queued'
  from public.driver_earnings_ledger e
  join public.customer_bookings b
    on b.waybill = e.waybill
  where e.driver_user_id = new.driver_user_id
    and e.event_type = 'earning'
    and e.event_key = 'paid-delivery:' || b.waybill
    and e.amount_cents > 0
    and b.driver_user_id = new.driver_user_id
    and b.payment_method = 'cash'
    and b.payment_source = 'cash'
    and b.status = 'delivered'
    and b.paid_at is not null
    and b.refunded_at is null
    and exists (
      select 1
      from public.proof_of_delivery p
      where p.waybill = b.waybill
        and p.driver_user_id = new.driver_user_id
        and p.recipient_pin_verified_at is not null
    )
  on conflict (waybill) do nothing;

  return new;
end;
$function$;

revoke all on function public.enqueue_reconciled_cash_delivery_payouts() from public;
revoke all on function public.enqueue_reconciled_cash_delivery_payouts() from anon, authenticated;

drop trigger if exists enqueue_cash_delivery_payouts_after_reconciliation
  on public.driver_cash_clearing_ledger;

create trigger enqueue_cash_delivery_payouts_after_reconciliation
after insert on public.driver_cash_clearing_ledger
for each row
when (new.event_type = 'cash_deposit_reconciled')
execute function public.enqueue_reconciled_cash_delivery_payouts();

comment on function public.enqueue_reconciled_cash_delivery_payouts() is
'Queues eligible cash delivery earnings only when the driver cash-clearing ledger is fully reconciled; never initiates a transfer.';
