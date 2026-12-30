-- Persist the exact Paystack checkout reference on pending driver memberships.
-- provider_payment_id remains the verified transaction identifier written at settlement.
alter table public.driver_memberships
  add column if not exists provider_reference text;

-- SwiftHaul no longer processes PayFast transactions or notifications.
-- Historical PayFast rows and identifiers remain untouched for audit/reference only.
-- The legacy RPCs are made inert and inaccessible to API roles, including service_role.
-- New online payments must use the dedicated Paystack checkout and webhook flows.

create or replace function public.apply_payfast_payment(
  p_payment_id uuid,
  p_pf_payment_id text,
  p_amount numeric,
  p_payload jsonb
)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select false;
$function$;

create or replace function public.apply_payfast_driver_membership(
  p_membership_id uuid,
  p_pf_payment_id text,
  p_amount numeric
)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select false;
$function$;

revoke all on function public.apply_payfast_payment(uuid, text, numeric, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.apply_payfast_driver_membership(uuid, text, numeric)
  from public, anon, authenticated, service_role;
revoke all on function public.apply_payfast_wallet_repayment(uuid, text, numeric, jsonb)
  from public, anon, authenticated, service_role;

-- Prevent concurrent Paystack Premium checkouts for one driver.
-- Historical PayFast rows are excluded from the pending Paystack index and retained for audit only.
create unique index if not exists driver_memberships_one_pending_paystack_per_driver
  on public.driver_memberships(driver_user_id)
  where status = 'pending' and provider = 'paystack';