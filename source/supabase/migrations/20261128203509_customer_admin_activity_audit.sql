create table if not exists public.customer_admin_activity (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  actor_id uuid,
  actor_email text not null default '',
  activity_type text not null check (activity_type in ('admin_note','customer_contact','operational_decision','complaint','follow_up','account_review')),
  title text not null check (char_length(trim(title)) between 3 and 160),
  note text not null check (char_length(trim(note)) between 3 and 5000),
  booking_waybill text,
  created_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object')
);

create index if not exists customer_admin_activity_customer_created_idx
  on public.customer_admin_activity (customer_id, created_at desc);
create index if not exists customer_admin_activity_actor_created_idx
  on public.customer_admin_activity (actor_id, created_at desc);

alter table public.customer_admin_activity enable row level security;
revoke all on public.customer_admin_activity from anon, authenticated;
grant select, insert on public.customer_admin_activity to service_role;

create or replace function public.prevent_customer_admin_activity_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'Customer activity audit entries are append-only and cannot be changed or deleted';
end;
$$;

drop trigger if exists customer_admin_activity_no_update on public.customer_admin_activity;
create trigger customer_admin_activity_no_update
before update or delete on public.customer_admin_activity
for each row execute function public.prevent_customer_admin_activity_mutation();

comment on table public.customer_admin_activity is
  'Append-only administrator notes and operational activity history for customer profiles. Accessed only through the admin-authenticated customer-directory Edge Function.';
