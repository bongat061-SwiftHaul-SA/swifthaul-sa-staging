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
  if new.driver_user_id is null then return new; end if;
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
    v_key := 'booking-status:' || new.waybill || ':' || new.status;
  else return new;
  end if;
  insert into public.user_notifications(user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
  values (new.driver_user_id, 'za.co.swifthaul.driver', v_category, v_title, v_message,
          '?page=deliveries&waybill=' || new.waybill, v_key,
          jsonb_build_object('waybill', new.waybill, 'status', new.status))
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;