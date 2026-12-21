create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  app_id text not null check (app_id in ('za.co.swifthaul.customer','za.co.swifthaul.driver','za.co.swifthaul.company')),
  category text not null check (category in ('booking','dispatch','delivery','payments','account','verification','operations','system')),
  title text not null check (char_length(title) between 2 and 120),
  message text not null check (char_length(message) between 1 and 500),
  deep_link text not null default './',
  is_read boolean not null default false,
  read_at timestamptz,
  dedupe_key text unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists user_notifications_user_app_created_idx
  on public.user_notifications(user_id, app_id, created_at desc);
create index if not exists user_notifications_unread_idx
  on public.user_notifications(user_id, app_id, created_at desc)
  where is_read = false;

alter table public.user_notifications enable row level security;
revoke all on public.user_notifications from anon, authenticated;
grant select on public.user_notifications to authenticated;
grant update (is_read, read_at) on public.user_notifications to authenticated;

drop policy if exists user_notifications_read_own on public.user_notifications;
create policy user_notifications_read_own
  on public.user_notifications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists user_notifications_update_own on public.user_notifications;
create policy user_notifications_update_own
  on public.user_notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.swifthaul_notify_driver_booking_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_message text;
  v_category text := 'delivery';
  v_key text;
begin
  if new.driver_user_id is null then
    return new;
  end if;

  if new.driver_user_id is distinct from old.driver_user_id then
    v_title := 'New delivery assigned';
    v_message := 'Delivery ' || new.waybill || ' has been assigned to you. Open Dispatches to review the details.';
    v_category := 'dispatch';
    v_key := 'booking-assigned:' || new.waybill || ':' || new.driver_user_id::text;
  elsif new.status is distinct from old.status then
    v_title := case new.status
      when 'accepted' then 'Delivery accepted'
      when 'picked_up' then 'Pickup confirmed'
      when 'in_transit' then 'Delivery in transit'
      when 'delivered' then 'Delivery completed'
      when 'failed' then 'Delivery needs attention'
      when 'cancelled' then 'Delivery cancelled'
      else 'Delivery status updated'
    end;
    v_message := 'Delivery ' || new.waybill || ' is now ' || replace(new.status, '_', ' ') || '.';
    v_key := 'booking-status:' || new.waybill || ':' || new.status || ':' || coalesce(new.updated_at::text, now()::text);
  else
    return new;
  end if;

  insert into public.user_notifications(user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
  values (new.driver_user_id, 'za.co.swifthaul.driver', v_category, v_title, v_message,
          '?page=deliveries&waybill=' || new.waybill, v_key,
          jsonb_build_object('waybill', new.waybill, 'status', new.status))
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;

drop trigger if exists swifthaul_driver_booking_change_notification on public.customer_bookings;
create trigger swifthaul_driver_booking_change_notification
after update of driver_user_id, status on public.customer_bookings
for each row
when (new.driver_user_id is distinct from old.driver_user_id or new.status is distinct from old.status)
execute function public.swifthaul_notify_driver_booking_change();

create or replace function public.swifthaul_notify_driver_offer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_notifications(user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
  values (new.driver_user_id, 'za.co.swifthaul.driver', 'dispatch', 'New dispatch request',
          'A delivery offer is waiting for your response. Open Dispatches to review it.',
          '?page=deliveries', 'driver-offer:' || new.id::text,
          jsonb_build_object('offer_id', new.id, 'waybill', new.waybill, 'expires_at', new.expires_at))
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;

drop trigger if exists swifthaul_driver_offer_notification on public.driver_delivery_offers;
create trigger swifthaul_driver_offer_notification
after insert on public.driver_delivery_offers
for each row execute function public.swifthaul_notify_driver_offer();

create or replace function public.swifthaul_notify_company_admin_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_notifications(user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
  select up.id, 'za.co.swifthaul.company',
         case new.category when 'payments' then 'payments' when 'driver' then 'verification' when 'dispatch' then 'dispatch' else 'operations' end,
         new.title, new.message,
         case when new.related_waybill is not null then '?page=dispatch&waybill=' || new.related_waybill
              when new.category = 'driver' then '?page=drivers'
              when new.category = 'payments' then '?page=finance'
              else '?page=overview' end,
         'admin-event:' || new.id::text,
         jsonb_build_object('event_id', new.id, 'severity', new.severity, 'source', new.source, 'category', new.category)
  from public.user_profiles up
  where up.role in ('admin','company_admin') and up.account_status = 'active'
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;

drop trigger if exists swifthaul_company_admin_event_notification on public.admin_operations_events;
create trigger swifthaul_company_admin_event_notification
after insert on public.admin_operations_events
for each row execute function public.swifthaul_notify_company_admin_event();
