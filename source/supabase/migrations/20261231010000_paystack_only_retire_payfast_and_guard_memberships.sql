-- SwiftHaul payment policy: Paystack only for new online payments; cash remains separate.
-- Preserve historical PayFast rows and identifiers unchanged for audit/reference.
-- This migration disables the legacy PayFast settlement RPCs without rewriting history.

alter table public.driver_memberships
  add column if not exists provider_reference text;

do $migration$
declare
  target_name text;
  target_count integer;
  target_oid oid;
begin
  foreach target_name in array array[
    'apply_payfast_payment',
    'apply_payfast_driver_membership',
    'apply_payfast_wallet_repayment'
  ]
  loop
    select count(*)
      into target_count
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = target_name;

    if target_count = 0 then
      raise exception 'Expected legacy PayFast RPC public.% was not found; refusing partial retirement', target_name;
    end if;

    for target_oid in
      select p.oid
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = target_name
    loop
      execute format(
        'revoke all privileges on function %s from public, anon, authenticated, service_role',
        target_oid::regprocedure
      );
    end loop;
  end loop;

  if exists (
    select 1
      from public.driver_memberships
     where status = 'pending'
       and provider = 'paystack'
     group by driver_user_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate pending Paystack memberships exist; reconcile them before creating the uniqueness guard';
  end if;
end;
$migration$;

create unique index if not exists driver_memberships_one_pending_paystack_per_driver
  on public.driver_memberships (driver_user_id)
  where status = 'pending' and provider = 'paystack';

comment on column public.driver_memberships.provider_reference is
  'Exact Paystack checkout reference reserved at initialization; verified provider transaction ID remains in provider_payment_id.';
