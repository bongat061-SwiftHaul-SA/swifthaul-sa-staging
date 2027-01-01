-- Verified vehicle supply for location-aware Customer booking.
-- Admin approval is explicit; registration alone never makes a vehicle bookable.
alter table public.driver_profiles
  add column if not exists verified_vehicle_class text
    check (verified_vehicle_class is null or verified_vehicle_class in
      ('motorbike','sa_van','bakkie','closed_truck_4t','freight_truck_8t')),
  add column if not exists verified_vehicle_capacity_tons numeric(5,2)
    check (verified_vehicle_capacity_tons is null or verified_vehicle_capacity_tons between 0 and 80),
  add column if not exists vehicle_verification_status text not null default 'pending'
    check (vehicle_verification_status in ('pending','verified','rejected'));

create index if not exists driver_vehicle_supply_idx
  on public.driver_profiles (verified_vehicle_class, vehicle_verification_status, is_online, verification_status);

comment on column public.driver_profiles.verified_vehicle_class is
  'Company Admin verified operational vehicle class. Not set from driver self-registration.';
comment on column public.driver_profiles.verified_vehicle_capacity_tons is
  'Verified maximum payload capacity in metric tonnes, not gross vehicle mass.';
comment on column public.driver_profiles.vehicle_verification_status is
  'Company Admin vehicle-document and capacity verification state.';
