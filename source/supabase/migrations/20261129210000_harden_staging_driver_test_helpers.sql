-- Restrict staging-only driver eligibility helpers to trusted backend execution.
-- Their only callers are SECURITY DEFINER dispatch/eligibility routines; callers
-- execute as the function owner, so direct client RPC access is unnecessary.
begin;
alter function public.is_swifthaul_staging_test_driver(uuid) set search_path = '';
alter function public.staging_driver_test_job_eligible(uuid,text) set search_path = '';
revoke all on function public.is_swifthaul_staging_test_driver(uuid) from public, anon, authenticated;
revoke all on function public.staging_driver_test_job_eligible(uuid,text) from public, anon, authenticated;
grant execute on function public.is_swifthaul_staging_test_driver(uuid) to service_role;
grant execute on function public.staging_driver_test_job_eligible(uuid,text) to service_role;
commit;
