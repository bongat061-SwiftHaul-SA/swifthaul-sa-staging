-- Queue only: this migration never initiates a Paystack transfer.
-- A later, separately configured sandbox worker will process eligible rows.
create table if not exists public.driver_delivery_payout_queue (
  id uuid primary key default gen_random_uuid(),
  waybill text not null unique references public.customer_bookings(waybill) on delete restrict,
  driver_user_id uuid not null references auth.users(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  currency text not null default 'ZAR' check (currency = 'ZAR'),
  status text not null default 'queued'
    check (status in ('queued','held','initiating','pending','paid','failed','reversed')),
  hold_reason text,
  payout_request_id uuid references public.driver_payout_requests(id) on delete restrict,
  transfer_reference text unique,
  transfer_code text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  failure_message text,
  queued_at timestamptz not null default now(),
  initiated_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint driver_delivery_payout_queue_request_unique unique (payout_request_id)
);

create index if not exists driver_delivery_payout_queue_status_created_idx
  on public.driver_delivery_payout_queue(status, queued_at)
  where status in ('queued','held');

create index if not exists driver_delivery_payout_queue_driver_created_idx
  on public.driver_delivery_payout_queue(driver_user_id, created_at desc);

alter table public.driver_delivery_payout_queue enable row level security;
revoke all on public.driver_delivery_payout_queue from public, anon, authenticated;
grant select, insert, update, delete on public.driver_delivery_payout_queue to service_role;

create or replace function public.enqueue_verified_paystack_delivery_payout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_booking public.customer_bookings%rowtype;
  v_payment_ok boolean;
  v_pin_ok boolean;
begin
  -- The settlement function writes this event only after its paid/delivered/PIN checks.
  if new.event_type <> 'earning'
     or new.event_key <> ('paid-delivery:' || coalesce(new.waybill, ''))
     or new.waybill is null
     or new.amount_cents <= 0 then
    return new;
  end if;

  select * into v_booking
  from public.customer_bookings
  where waybill = new.waybill;

  if not found
     or v_booking.status <> 'delivered'
     or v_booking.paid_at is null
     or v_booking.refunded_at is not null
     or v_booking.driver_user_id is distinct from new.driver_user_id then
    return new;
  end if;

  select exists (
    select 1
    from public.payment_transactions pt
    where pt.booking_waybill = new.waybill
      and pt.provider = 'paystack'
      and pt.status = 'complete'
      and pt.currency = 'ZAR'
      and pt.refunded_at is null
  ) into v_payment_ok;

  select exists (
    select 1
    from public.proof_of_delivery pod
    where pod.waybill = new.waybill
      and pod.driver_user_id = new.driver_user_id
      and pod.recipient_pin_verified_at is not null
  ) into v_pin_ok;

  if not v_payment_ok or not v_pin_ok then
    return new;
  end if;

  insert into public.driver_delivery_payout_queue
    (waybill, driver_user_id, amount_cents, status)
  values
    (new.waybill, new.driver_user_id, new.amount_cents, 'queued')
  on conflict (waybill) do nothing;

  return new;
end;
$function$;

revoke all on function public.enqueue_verified_paystack_delivery_payout() from public, anon, authenticated;

drop trigger if exists enqueue_verified_paystack_delivery_payout_after_earning
  on public.driver_earnings_ledger;

create trigger enqueue_verified_paystack_delivery_payout_after_earning
after insert on public.driver_earnings_ledger
for each row
execute function public.enqueue_verified_paystack_delivery_payout();

comment on table public.driver_delivery_payout_queue is
  'Automatic driver payout queue. Queue rows are created only for completed, non-refunded Paystack deliveries with verified recipient PIN. This table alone never initiates a transfer.';
