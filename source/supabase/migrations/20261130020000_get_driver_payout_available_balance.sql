-- Keep the driver payout screen balance aligned with the server-side payout request calculation.
-- Aggregate the full earnings and rewards ledgers in Postgres; do not sum a capped REST page.
create or replace function public.get_driver_payout_available_balance(p_driver_id uuid)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    coalesce((
      select sum(amount_cents)
      from public.driver_earnings_ledger
      where driver_user_id = p_driver_id
    ), 0)
    +
    coalesce((
      select sum(amount_cents)
      from public.driver_reward_ledger
      where driver_user_id = p_driver_id
    ), 0);
$function$;

revoke all on function public.get_driver_payout_available_balance(uuid) from public, anon, authenticated;
grant execute on function public.get_driver_payout_available_balance(uuid) to service_role;
