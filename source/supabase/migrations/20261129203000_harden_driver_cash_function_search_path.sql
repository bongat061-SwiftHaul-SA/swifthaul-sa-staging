-- Harden the existing cash workflow's SECURITY DEFINER functions without
-- changing their behaviour or the authenticated RPC flow used by the Edge Function.
-- All application objects in these function bodies are schema-qualified
-- (public.*, auth.uid(), storage.objects); built-ins resolve from pg_catalog.

begin;

alter function public.record_driver_cash_receipt(text,bigint,text,text)
  set search_path = '';
alter function public.create_driver_cash_deposit(bigint,text)
  set search_path = '';
alter function public.submit_driver_cash_deposit_proof(uuid,text,text)
  set search_path = '';
alter function public.reconcile_driver_cash_deposit(uuid,text,text,text)
  set search_path = '';
alter function public.get_admin_driver_cash_balances()
  set search_path = '';
alter function public.get_driver_cash_held_balance()
  set search_path = '';

-- These functions are intentionally invoked by the authenticated
-- driver-cash-operations Edge Function using the caller's JWT. Keep that
-- access, while ensuring neither PUBLIC nor anon can invoke them.
revoke all on function public.record_driver_cash_receipt(text,bigint,text,text)
  from public, anon;
revoke all on function public.create_driver_cash_deposit(bigint,text)
  from public, anon;
revoke all on function public.submit_driver_cash_deposit_proof(uuid,text,text)
  from public, anon;
revoke all on function public.reconcile_driver_cash_deposit(uuid,text,text,text)
  from public, anon;
revoke all on function public.get_admin_driver_cash_balances()
  from public, anon;
revoke all on function public.get_driver_cash_held_balance()
  from public, anon;

grant execute on function public.record_driver_cash_receipt(text,bigint,text,text)
  to authenticated;
grant execute on function public.create_driver_cash_deposit(bigint,text)
  to authenticated;
grant execute on function public.submit_driver_cash_deposit_proof(uuid,text,text)
  to authenticated;
grant execute on function public.reconcile_driver_cash_deposit(uuid,text,text,text)
  to authenticated;
grant execute on function public.get_admin_driver_cash_balances()
  to authenticated;
grant execute on function public.get_driver_cash_held_balance()
  to authenticated;

commit;
