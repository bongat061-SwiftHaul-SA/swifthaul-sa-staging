-- Driver vehicle capacity, parcel measurement and combined-load review foundation.
-- Evidence stays in a private bucket. No record created here authorises stacked dispatch;
-- route acceptance remains fail-closed until the later atomic cargo-proof integration.

create table if not exists public.driver_vehicle_capacity_profiles (
  driver_user_id uuid primary key references public.driver_profiles(user_id) on delete cascade,
  vehicle_registration text not null,
  vehicle_make text not null,
  vehicle_model text not null,
  vehicle_year integer not null check (vehicle_year between 1950 and 2100),
  gvm_kg numeric(10,2) not null check (gvm_kg > 0 and gvm_kg <= 100000),
  tare_kg numeric(10,2) not null check (tare_kg > 0 and tare_kg < gvm_kg),
  payload_capacity_kg numeric(10,2) not null,
  usable_cargo_length_cm numeric(10,2) not null check (usable_cargo_length_cm > 0 and usable_cargo_length_cm <= 50000),
  usable_cargo_width_cm numeric(10,2) not null check (usable_cargo_width_cm > 0 and usable_cargo_width_cm <= 10000),
  usable_cargo_height_cm numeric(10,2) not null check (usable_cargo_height_cm > 0 and usable_cargo_height_cm <= 10000),
  measurement_method text not null check (measurement_method in ('manufacturer_spec','manual_tape')),
  evidence_storage_path text not null,
  verification_status text not null default 'pending' check (verification_status in ('pending','approved','rejected')),
  admin_review_note text,
  reviewed_by uuid references public.user_profiles(id),
  reviewed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint driver_vehicle_payload_limit check (payload_capacity_kg > 0 and payload_capacity_kg <= gvm_kg - tare_kg),
  constraint driver_vehicle_capacity_review_consistency check (
    (verification_status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (verification_status in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null)
  )
);
alter table public.driver_vehicle_capacity_profiles enable row level security;
revoke all on public.driver_vehicle_capacity_profiles from anon, authenticated;
grant all on public.driver_vehicle_capacity_profiles to service_role;

create table if not exists public.driver_cargo_measurements (
  id uuid primary key default gen_random_uuid(),
  driver_user_id uuid not null references public.driver_profiles(user_id) on delete cascade,
  waybill text not null references public.customer_bookings(waybill) on delete cascade,
  measured_weight_kg numeric(10,2) not null check (measured_weight_kg > 0 and measured_weight_kg <= 8000),
  length_cm numeric(10,2) not null check (length_cm > 0 and length_cm <= 50000),
  width_cm numeric(10,2) not null check (width_cm > 0 and width_cm <= 10000),
  height_cm numeric(10,2) not null check (height_cm > 0 and height_cm <= 10000),
  measurement_method text not null check (measurement_method in ('manual_tape','camera_reference','ar_depth')),
  confidence text not null check (confidence in ('low','medium','high')),
  evidence_storage_paths text[] not null check (cardinality(evidence_storage_paths) between 1 and 6),
  driver_confirmed boolean not null default false,
  review_status text not null default 'pending' check (review_status in ('pending','approved','rejected')),
  admin_review_note text,
  reviewed_by uuid references public.user_profiles(id),
  reviewed_at timestamptz,
  measured_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(driver_user_id, waybill),
  constraint driver_cargo_measurement_review_consistency check (
    (review_status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (review_status in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null)
  )
);
create index if not exists driver_cargo_measurements_waybill_status_idx
  on public.driver_cargo_measurements(waybill, review_status);
create index if not exists driver_cargo_measurements_driver_updated_idx
  on public.driver_cargo_measurements(driver_user_id, updated_at desc);
alter table public.driver_cargo_measurements enable row level security;
revoke all on public.driver_cargo_measurements from anon, authenticated;
grant all on public.driver_cargo_measurements to service_role;

create table if not exists public.driver_cargo_load_verifications (
  id uuid primary key default gen_random_uuid(),
  driver_user_id uuid not null references public.driver_profiles(user_id) on delete cascade,
  candidate_waybill text not null references public.customer_bookings(waybill) on delete cascade,
  included_waybills text[] not null check (cardinality(included_waybills) between 2 and 26),
  vehicle_payload_capacity_kg numeric(10,2) not null check (vehicle_payload_capacity_kg > 0),
  combined_measured_weight_kg numeric(10,2) not null check (combined_measured_weight_kg > 0),
  physical_space_confirmed boolean not null default false,
  loaded_cargo_photo_path text not null,
  verification_status text not null default 'pending' check (verification_status in ('pending','approved','rejected')),
  admin_review_note text,
  reviewed_by uuid references public.user_profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint candidate_must_be_included check (candidate_waybill = any(included_waybills)),
  constraint load_must_fit_payload check (combined_measured_weight_kg <= vehicle_payload_capacity_kg),
  constraint driver_cargo_load_review_consistency check (
    (verification_status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (verification_status in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null)
  )
);
create index if not exists driver_cargo_load_verifications_review_idx
  on public.driver_cargo_load_verifications(verification_status, created_at);
alter table public.driver_cargo_load_verifications enable row level security;
revoke all on public.driver_cargo_load_verifications from anon, authenticated;
grant all on public.driver_cargo_load_verifications to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-cargo-evidence', 'driver-cargo-evidence', false, 8388608,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Drivers upload their own cargo evidence" on storage.objects;
create policy "Drivers upload their own cargo evidence"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'driver-cargo-evidence'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);


-- Feed cargo workflow transitions into the existing Company Admin event inbox.
-- Existing Admin event-push trigger will send an alert according to push_attention / push_info settings.
create or replace function public.emit_admin_vehicle_capacity_event()
returns trigger language plpgsql security invoker set search_path=''
as $function$
declare
  v_severity text;
  v_title text;
begin
  if tg_op='UPDATE' then
    if old.verification_status is not distinct from new.verification_status then return new; end if;
  end if;
  v_severity := case when new.verification_status='approved' then 'info' else 'attention' end;
  v_title := case new.verification_status
    when 'approved' then 'Driver vehicle capacity verified'
    when 'rejected' then 'Driver vehicle capacity rejected'
    else 'Driver vehicle capacity needs review' end;
  insert into public.admin_operations_events(event_key,category,severity,source,title,message,payload)
  values(
    'driver-vehicle-capacity:'||new.driver_user_id::text||':'||new.verification_status||':'||to_char(new.updated_at at time zone 'UTC','YYYYMMDDHH24MISSMS'),
    'cargo',v_severity,'driver-vehicle-capacity',v_title,
    'Review the Driver vehicle registration, GVM, tare, declared payload and usable cargo-space evidence before enabling any combined-load checks.',
    jsonb_build_object('driver_user_id',new.driver_user_id,'vehicle_registration',new.vehicle_registration,
      'gvm_kg',new.gvm_kg,'tare_kg',new.tare_kg,'payload_capacity_kg',new.payload_capacity_kg,
      'verification_status',new.verification_status)
  ) on conflict(event_key) do nothing;
  return new;
end
$function$;
revoke all on function public.emit_admin_vehicle_capacity_event() from public,anon,authenticated;
drop trigger if exists admin_vehicle_capacity_event on public.driver_vehicle_capacity_profiles;
create trigger admin_vehicle_capacity_event
after insert or update of verification_status on public.driver_vehicle_capacity_profiles
for each row execute function public.emit_admin_vehicle_capacity_event();

create or replace function public.emit_admin_cargo_measurement_review_event()
returns trigger language plpgsql security invoker set search_path=''
as $function$
declare v_severity text; v_title text;
begin
  if tg_op='UPDATE' then
    if old.review_status is not distinct from new.review_status then return new; end if;
  end if;
  v_severity := case when new.review_status='approved' then 'info' else 'attention' end;
  v_title := case new.review_status when 'approved' then 'Driver parcel measurement verified'
    when 'rejected' then 'Driver parcel measurement rejected' else 'Driver parcel measurement needs review' end;
  insert into public.admin_operations_events(event_key,category,severity,source,title,message,related_waybill,payload)
  values('driver-cargo-measurement:'||new.id::text||':'||new.review_status,
    'cargo',v_severity,'driver-cargo-measurement',v_title,
    'Review the parcel weight, dimensions, Driver confirmation and photo evidence. Camera photos are evidence, not an automatic weight measurement.',
    new.waybill,jsonb_build_object('measurement_id',new.id,'driver_user_id',new.driver_user_id,
      'waybill',new.waybill,'weight_kg',new.measured_weight_kg,'length_cm',new.length_cm,
      'width_cm',new.width_cm,'height_cm',new.height_cm,'method',new.measurement_method,
      'confidence',new.confidence,'review_status',new.review_status)
  ) on conflict(event_key) do nothing;
  return new;
end
$function$;
revoke all on function public.emit_admin_cargo_measurement_review_event() from public,anon,authenticated;
drop trigger if exists admin_driver_cargo_measurement_event on public.driver_cargo_measurements;
create trigger admin_driver_cargo_measurement_event
after insert or update of review_status on public.driver_cargo_measurements
for each row execute function public.emit_admin_cargo_measurement_review_event();

create or replace function public.emit_admin_combined_load_review_event()
returns trigger language plpgsql security invoker set search_path=''
as $function$
declare v_severity text; v_title text;
begin
  if tg_op='UPDATE' and old.verification_status is not distinct from new.verification_status then return new; end if;
  v_severity := case when new.verification_status='approved' then 'info' else 'attention' end;
  v_title := case new.verification_status when 'approved' then 'Combined cargo load verified'
    when 'rejected' then 'Combined cargo load rejected' else 'Combined cargo load needs review' end;
  insert into public.admin_operations_events(event_key,category,severity,source,title,message,related_waybill,payload)
  values('driver-combined-load:'||new.id::text||':'||new.verification_status,
    'cargo',v_severity,'driver-combined-load',v_title,
    'Review the combined measured weight, verified vehicle payload, included waybills and actual loaded-cargo photo before any stacked dispatch decision.',
    new.candidate_waybill,jsonb_build_object('load_verification_id',new.id,'driver_user_id',new.driver_user_id,
      'candidate_waybill',new.candidate_waybill,'included_waybills',to_jsonb(new.included_waybills),
      'combined_weight_kg',new.combined_measured_weight_kg,'payload_capacity_kg',new.vehicle_payload_capacity_kg,
      'physical_space_confirmed',new.physical_space_confirmed,'verification_status',new.verification_status)
  ) on conflict(event_key) do nothing;
  return new;
end
$function$;
revoke all on function public.emit_admin_combined_load_review_event() from public,anon,authenticated;
drop trigger if exists admin_driver_combined_load_event on public.driver_cargo_load_verifications;
create trigger admin_driver_combined_load_event
after insert or update of verification_status on public.driver_cargo_load_verifications
for each row execute function public.emit_admin_combined_load_review_event();


drop policy if exists "Drivers read their own cargo evidence" on storage.objects;
create policy "Drivers read their own cargo evidence"
on storage.objects for select to authenticated
using (
  bucket_id = 'driver-cargo-evidence'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
