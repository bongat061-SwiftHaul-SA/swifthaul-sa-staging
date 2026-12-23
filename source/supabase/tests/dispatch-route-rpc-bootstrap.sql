-- Disposable PostgreSQL contract-test schema. Never run against SwiftHaul staging.
do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;

create schema if not exists auth;
create or replace function auth.uid()
returns uuid language sql stable
as $function$ select null::uuid; $function$;

create table public.user_profiles (
  id uuid primary key,
  role text not null,
  account_status text not null
);

create table public.driver_profiles (
  user_id uuid primary key,
  is_online boolean not null default false,
  verification_status text not null,
  can_go_online boolean not null default false,
  vehicle_type text not null,
  allow_stacked_orders boolean not null default true,
  vehicle_registration text not null default 'TEST-123',
  vehicle_gvm_kg integer not null default 3500
);

create table public.customer_bookings (
  waybill text primary key,
  owner_hash text not null default 'ordinary-customer',
  status text not null,
  driver_user_id uuid,
  refunded_at timestamptz,
  payment_method text not null,
  paid_at timestamptz,
  counter_offer_status text not null default 'none',
  pickup text not null default 'Pickup',
  dropoff text not null default 'Dropoff',
  pickup_latitude double precision,
  pickup_longitude double precision,
  dropoff_latitude double precision,
  dropoff_longitude double precision,
  assigned_driver text,
  completed_at timestamptz,
  accepted_at timestamptz,
  arrived_pickup_at timestamptz,
  picked_up_at timestamptz,
  in_transit_at timestamptz,
  arrived_dropoff_at timestamptz,
  failed_at timestamptz,
  failure_reason text,
  pin text not null default '1234',
  pin_attempts integer not null default 0,
  pin_locked_until timestamptz
);

create table public.driver_delivery_offers (
  id uuid primary key,
  waybill text not null,
  driver_user_id uuid not null,
  status text not null,
  expires_at timestamptz not null,
  responded_at timestamptz,
  capacity_confirmed_at timestamptz
);

create table public.driver_online_locations (
  driver_user_id uuid primary key,
  latitude double precision not null,
  longitude double precision not null,
  accuracy_m double precision,
  updated_at timestamptz not null default now()
);

create table public.vehicle_classes (
  vehicle_type text primary key,
  max_concurrent_orders integer not null
);

create table public.driver_route_stops (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null,
  order_id text not null,
  stop_type text not null,
  sequence_order integer not null,
  address text not null default '',
  lat double precision,
  lng double precision,
  status text not null default 'pending',
  completed_at timestamptz,
  unique(order_id, stop_type)
);

create table public.delivery_status_events (
  id uuid primary key default gen_random_uuid(),
  waybill text not null,
  actor_user_id uuid,
  previous_status text,
  new_status text not null,
  notes text,
  metadata jsonb not null default '{}'::jsonb
);

create table public.proof_of_delivery (
  id uuid primary key default gen_random_uuid(),
  waybill text not null,
  driver_user_id uuid not null,
  recipient_pin_verified_at timestamptz
);

create or replace function public.is_swifthaul_staging_test_driver(p_driver_user_id uuid)
returns boolean language sql stable
as $$
  select p_driver_user_id = '00000000-0000-0000-0000-000000000005'::uuid;
$$;

create or replace function public.staging_driver_test_job_eligible(p_driver_user_id uuid, p_customer_owner_hash text)
returns boolean language sql stable
as $$ select false; $$;

create or replace function public.driver_can_accept_work(p_driver_user_id uuid)
returns boolean language sql stable
as $$ select true; $$;

grant execute on function public.is_swifthaul_staging_test_driver(uuid) to service_role;
grant execute on function public.staging_driver_test_job_eligible(uuid,text) to service_role;
grant execute on function public.driver_can_accept_work(uuid) to service_role;
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;

-- Minimal private Storage schema used only to validate the cargo-evidence migration policies.
create schema if not exists storage;
create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null,
  name text not null
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text)
returns text[] language sql immutable
as $function$ select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'),1)-1,0)]; $function$;
grant usage on schema storage to service_role;
grant all privileges on all tables in schema storage to service_role;

create table public.admin_operations_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  category text not null,
  severity text not null,
  status text not null default 'new',
  source text not null,
  title text not null,
  message text not null,
  related_waybill text references public.customer_bookings(waybill),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
