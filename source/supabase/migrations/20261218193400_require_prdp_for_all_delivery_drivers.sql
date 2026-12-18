-- SwiftHaul policy: every delivery driver must hold a current, approved PrDP.
-- Keep ordinary driver's licence, vehicle certificate and vehicle licence disc requirements intact.
create or replace function public.refresh_driver_online_eligibility(p_driver_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.driver_profiles%rowtype;
  today date := timezone('Africa/Johannesburg', now())::date;
  ok boolean;
begin
  select * into v from public.driver_profiles where user_id = p_driver_user_id;
  if not found then return false; end if;

  if public.is_swifthaul_staging_test_driver(p_driver_user_id)
     and v.onboarding_status = 'pending_review'
     and v.verification_status in ('pending', 'pending_review') then
    update public.driver_profiles
       set can_go_online = false, is_online = false,
           availability_status = 'offline', updated_at = now()
     where user_id = p_driver_user_id;
    return false;
  end if;

  select v.onboarding_status = 'approved'
     and v.verification_status = 'approved'
     and v.criminal_background_clearance is true
     and v.license_expiry >= today
     and exists (
       select 1 from public.driver_documents d
        where d.driver_user_id = p_driver_user_id
          and d.document_type in ('drivers_licence', 'licence_front', 'licence_back')
          and d.verification_status = 'approved'
          and (d.expiry_date is null or d.expiry_date >= today)
     )
     and exists (
       select 1 from public.driver_documents d
        where d.driver_user_id = p_driver_user_id
          and d.document_type in ('vehicle_document', 'enatis_certificate')
          and d.verification_status = 'approved'
          and (d.expiry_date is null or d.expiry_date >= today)
     )
     and exists (
       select 1 from public.driver_documents d
        where d.driver_user_id = p_driver_user_id
          and d.document_type = 'vehicle_licence_disc'
          and d.verification_status = 'approved'
          and d.expiry_date is not null
          and d.expiry_date >= today
     )
     and exists (
       select 1 from public.driver_documents d
        where d.driver_user_id = p_driver_user_id
          and d.document_type = 'prdp'
          and d.verification_status = 'approved'
          and d.expiry_date is not null
          and d.expiry_date >= today
     )
    into ok;

  update public.driver_profiles
     set can_go_online = coalesce(ok, false),
         is_online = case when coalesce(ok, false) then is_online else false end,
         availability_status = case when coalesce(ok, false) then availability_status else 'offline' end,
         updated_at = now()
   where user_id = p_driver_user_id;
  return coalesce(ok, false);
end;
$$;

create or replace function public.staging_driver_test_job_eligible(
  p_driver_user_id uuid,
  p_customer_owner_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.driver_profiles%rowtype;
  today date := timezone('Africa/Johannesburg', now())::date;
begin
  if p_customer_owner_hash is null
     or p_customer_owner_hash not in (
       'b83c79d6-bed3-4af3-bced-5357f3e66667',
       '8ee9bb78-36f7-4fcd-939c-94948ec18a15',
       'd13ad963-4181-4418-ad18-716321dcea13',
       '435eb973-ca80-4132-b93a-e729bce45326'
     )
     or not public.is_swifthaul_staging_test_driver(p_driver_user_id) then
    return false;
  end if;

  select * into v
    from public.driver_profiles
   where user_id = p_driver_user_id;

  return found
     and v.onboarding_status = 'pending_review'
     and v.verification_status in ('pending', 'pending_review')
     and v.can_go_online is false
     and v.is_online is false
     and exists (
       select 1 from public.driver_documents d
        where d.driver_user_id = p_driver_user_id
          and d.document_type = 'prdp'
          and d.verification_status in ('pending', 'approved')
          and d.expiry_date is not null
          and d.expiry_date >= today
     );
end;
$$;
