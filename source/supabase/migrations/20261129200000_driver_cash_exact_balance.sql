-- Return the driver's exact cash-held liability independently of the
-- 100-row activity feed. This prevents older receipts being omitted from
-- the balance displayed in the Driver app.
create or replace function public.get_driver_cash_held_balance()
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver uuid := auth.uid();
  v_balance bigint;
begin
  if v_driver is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.user_profiles up
    join public.driver_profiles dp on dp.user_id = up.id
    where up.id = v_driver
      and up.role = 'driver'
      and up.account_status = 'active'
      and dp.verification_status = 'approved'
  ) then
    raise exception 'Approved active driver required' using errcode = '42501';
  end if;

  select coalesce(sum(l.amount_cents), 0)::bigint
    into v_balance
  from public.driver_cash_clearing_ledger l
  where l.driver_user_id = v_driver;

  return v_balance;
end;
$$;

revoke all on function public.get_driver_cash_held_balance() from public, anon;
grant execute on function public.get_driver_cash_held_balance() to authenticated;
