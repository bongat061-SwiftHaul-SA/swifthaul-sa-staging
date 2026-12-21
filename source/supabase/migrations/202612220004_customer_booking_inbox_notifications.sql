create or replace function public.swifthaul_notify_customer_booking_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid;
  v_title text;
  v_message text;
  v_key text;
begin
  begin
    v_customer_id := new.owner_hash::uuid;
  exception when invalid_text_representation then
    return new;
  end;
  if v_customer_id is null then return new; end if;

  if tg_op = 'INSERT' then
    v_title := 'Booking received';
    v_message := 'Your booking ' || new.waybill || ' has been received by SwiftHaul. You can follow its progress in Activity.';
    v_key := 'customer-booking-created:' || new.waybill;
  elsif new.status is distinct from old.status then
    v_title := case new.status
      when 'assigned' then 'Driver assigned'
      when 'accepted' then 'Driver accepted your delivery'
      when 'picked_up' then 'Parcel picked up'
      when 'in_transit' then 'Delivery in progress'
      when 'delivered' then 'Delivery completed'
      when 'failed' then 'Delivery needs attention'
      when 'cancelled' then 'Booking cancelled'
      else 'Booking status updated'
    end;
    v_message := 'Booking ' || new.waybill || ' is now ' || replace(new.status, '_', ' ') || '.';
    v_key := 'customer-booking-status:' || new.waybill || ':' || new.status;
  else
    return new;
  end if;

  insert into public.user_notifications(user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
  values (v_customer_id, 'za.co.swifthaul.customer', 'booking', v_title, v_message,
          '?page=activity&waybill=' || new.waybill, v_key,
          jsonb_build_object('waybill', new.waybill, 'status', new.status))
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;

drop trigger if exists swifthaul_customer_booking_inbox_notification on public.customer_bookings;
create trigger swifthaul_customer_booking_inbox_notification
after insert or update of status on public.customer_bookings
for each row
execute function public.swifthaul_notify_customer_booking_change();