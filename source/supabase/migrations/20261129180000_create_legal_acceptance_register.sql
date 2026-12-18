create table if not exists public.legal_acceptance_register (
  id uuid primary key default gen_random_uuid(),
  party_type text not null check (party_type in ('customer','driver')),
  user_id uuid not null,
  reference_type text not null check (reference_type in ('booking_quote','driver_application','account_registration')),
  reference_id uuid,
  terms_version text not null,
  accepted_at timestamptz not null,
  acceptance_method text not null default 'checkbox',
  source_table text not null,
  source_record_id uuid,
  created_at timestamptz not null default now(),
  constraint legal_acceptance_register_source_unique unique (source_table, source_record_id)
);
create index if not exists legal_acceptance_register_user_time_idx on public.legal_acceptance_register (user_id, accepted_at desc);
create index if not exists legal_acceptance_register_type_time_idx on public.legal_acceptance_register (party_type, accepted_at desc);
alter table public.legal_acceptance_register enable row level security;
revoke all on public.legal_acceptance_register from anon, authenticated;
grant all on public.legal_acceptance_register to service_role;
create or replace function public.prevent_legal_acceptance_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'legal acceptance records are immutable';
end;
$$;
revoke all on function public.prevent_legal_acceptance_mutation() from public, anon, authenticated;
drop trigger if exists legal_acceptance_register_immutable on public.legal_acceptance_register;
create trigger legal_acceptance_register_immutable before update or delete on public.legal_acceptance_register for each row execute function public.prevent_legal_acceptance_mutation();
alter table public.driver_onboarding_applications add column if not exists terms_version text, add column if not exists terms_accepted_at timestamptz, add column if not exists background_consent_at timestamptz;
create or replace function public.mirror_customer_booking_terms_acceptance()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.legal_acceptance_register (party_type,user_id,reference_type,reference_id,terms_version,accepted_at,acceptance_method,source_table,source_record_id)
  values ('customer',new.owner_id,'booking_quote',new.quote_id,new.terms_version,new.accepted_at,'checkbox','customer_booking_terms_acceptances',null)
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.mirror_customer_booking_terms_acceptance() from public, anon, authenticated;
drop trigger if exists customer_booking_terms_acceptance_mirror on public.customer_booking_terms_acceptances;
create trigger customer_booking_terms_acceptance_mirror after insert on public.customer_booking_terms_acceptances for each row execute function public.mirror_customer_booking_terms_acceptance();
insert into public.legal_acceptance_register (party_type,user_id,reference_type,reference_id,terms_version,accepted_at,acceptance_method,source_table,source_record_id)
select 'customer',owner_id,'booking_quote',quote_id,terms_version,accepted_at,'checkbox','customer_booking_terms_acceptances',null from public.customer_booking_terms_acceptances
on conflict do nothing;