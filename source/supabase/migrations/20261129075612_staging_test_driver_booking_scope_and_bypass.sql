-- Permit only the explicitly approved staging test drivers to work on the
-- explicitly allowlisted staging customer accounts. Driver profiles, documents,
-- verification status and online state are intentionally left unchanged.
begin;

create or replace function public.staging_driver_test_job_eligible(
  p_driver_user_id uuid,
  p_customer_owner_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v public.driver_profiles%rowtype;
begin
  if p_customer_owner_hash not in (
    'b83c79d6-bed3-4af3-bced-5357f3e66667',
    '8ee9bb78-36f7-4fcd-939c-94948ec18a15',
    'd13ad963-4181-4418-ad18-716321dcea13'
  ) or not public.is_swifthaul_staging_test_driver(p_driver_user_id) then
    return false;
  end if;

  select * into v
  from public.driver_profiles
  where user_id = p_driver_user_id;

  -- Staging-only bypass for the two explicitly approved test drivers.
  -- Their actual onboarding, verification and online profile values stay intact.
  return found
    and v.onboarding_status = 'pending_review'
    and v.verification_status in ('pending', 'pending_review')
    and v.can_go_online is false
    and v.is_online is false;
end;
$function$;

commit;
