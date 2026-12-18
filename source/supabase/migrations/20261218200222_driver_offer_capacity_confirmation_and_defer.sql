alter table public.driver_delivery_offers
  add column if not exists capacity_confirmed_at timestamptz,
  add column if not exists deferred_until_waybill text references public.customer_bookings(waybill) on delete set null,
  add column if not exists deferred_at timestamptz;
alter table public.driver_delivery_offers drop constraint if exists driver_delivery_offers_status_check;
alter table public.driver_delivery_offers add constraint driver_delivery_offers_status_check
  check (status = any (array['offered','accepted','declined','expired','cancelled','deferred']));
create index if not exists driver_delivery_offers_deferred_driver_idx
  on public.driver_delivery_offers(driver_user_id,deferred_until_waybill) where status='deferred';
