create table if not exists public.driver_signup_intents (
  id uuid primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  claimed_user_id uuid references auth.users(id) on delete set null
);
alter table public.driver_signup_intents enable row level security;
revoke all on public.driver_signup_intents from anon, authenticated;
grant select, insert, update, delete on public.driver_signup_intents to service_role;

create or replace function public.claim_driver_signup_intent(p_intent_id uuid,p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_intent public.driver_signup_intents%rowtype;
begin
  select * into v_intent from public.driver_signup_intents
  where id=p_intent_id and consumed_at is null and expires_at>now()
  for update;
  if not found then raise exception 'driver_signup_intent_invalid_or_expired'; end if;
  if not exists (
    select 1 from auth.users u
    where u.id=p_user_id
      and u.created_at>=v_intent.created_at
      and u.created_at<=v_intent.expires_at
      and u.email_confirmed_at is not null
  ) then raise exception 'driver_signup_user_not_eligible'; end if;
  if not exists (
    select 1 from public.user_profiles p
    where p.id=p_user_id and p.role='customer' and p.account_status='active'
  ) then raise exception 'driver_signup_profile_not_eligible'; end if;
  if exists (select 1 from public.driver_profiles d where d.user_id=p_user_id) then
    raise exception 'driver_profile_already_exists';
  end if;
  update public.user_profiles set role='driver',updated_at=now() where id=p_user_id;
  update public.driver_signup_intents set consumed_at=now(),claimed_user_id=p_user_id where id=p_intent_id;
  return jsonb_build_object('role','driver','user_id',p_user_id);
end;
$$;
revoke all on function public.claim_driver_signup_intent(uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_driver_signup_intent(uuid,uuid) to service_role;

-- All newly created accounts begin as Customer profiles. A Driver role is granted
-- only after the server validates a one-time, expiring Driver signup intent.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles(id,full_name,phone,role,city,province)
  values(
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name',''),
    '',
    'customer',
    nullif(left(btrim(new.raw_user_meta_data ->> 'city'),100),''),
    nullif(left(btrim(new.raw_user_meta_data ->> 'province'),40),'')
  );
  return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public,anon,authenticated;
