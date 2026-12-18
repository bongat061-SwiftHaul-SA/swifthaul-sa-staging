-- Staging payout hardening: permit legacy failed-transfer reversals and
-- reconcile signed Paystack success even if cash liability appeared after approval.
begin;

alter table public.driver_earnings_ledger
  drop constraint if exists driver_earnings_ledger_event_type_check;
alter table public.driver_earnings_ledger
  add constraint driver_earnings_ledger_event_type_check
  check (event_type = any (array[
    'earning'::text,
    'payout_reserved'::text,
    'payout_released'::text,
    'payout_reversal'::text,
    'admin_adjustment'::text
  ]));

create or replace function public.guard_driver_payout_cash_liability()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_outstanding bigint;
  v_reversal_reopen boolean := false;
  v_confirmed_paystack_success boolean := false;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.driver_user_id::text, 0));
  select coalesce(sum(amount_cents),0) into v_outstanding
    from public.driver_cash_clearing_ledger
    where driver_user_id=new.driver_user_id;

  if tg_op='UPDATE' then
    v_reversal_reopen :=
      old.status='paid'
      and new.status='approved'
      and new.admin_reference is null
      and new.paid_at is null;

    v_confirmed_paystack_success :=
      old.status='approved'
      and new.status='paid'
      and new.admin_reference is not null
      and exists (
        select 1 from public.paystack_driver_payout_records t
        where t.payout_request_id=new.id
          and t.reference=new.admin_reference
          and t.status='success'
      );
  end if;

  if v_outstanding > 0 and (
    tg_op='INSERT'
    or (tg_op='UPDATE' and new.status='approved' and not v_reversal_reopen)
    or (tg_op='UPDATE' and new.status='paid' and not v_confirmed_paystack_success)
  ) then
    raise exception 'Outstanding cash held for SwiftHaul must be reconciled before payout approval or manual payment'
      using errcode='55000';
  end if;
  return new;
end;
$function$;

commit;
