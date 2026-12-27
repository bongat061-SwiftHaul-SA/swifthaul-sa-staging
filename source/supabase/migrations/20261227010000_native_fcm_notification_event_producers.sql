-- Trusted producers for the Customer and Driver persistent notification inbox.
-- Booking/payment notifications are emitted from authoritative database state changes;
-- delivery milestones are emitted from the existing append-only delivery_status_events log.

create or replace function public.enqueue_customer_booking_inbox_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_customer_id uuid;
  v_category text;
  v_title text;
  v_message text;
  v_dedupe text;
begin
  if new.owner_hash !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return new;
  end if;
  v_customer_id := new.owner_hash::uuid;

  if tg_op = 'INSERT' then
    v_category := 'booking';
    v_title := 'Booking received';
    v_message := 'Your delivery booking has been received. We will update you when a driver accepts the delivery.';
    v_dedupe := 'booking:' || new.waybill || ':created';
  elsif tg_op = 'UPDATE' and old.paid_at is null and new.paid_at is not null then
    v_category := 'payment';
    if new.payment_source = 'cash' then
      v_title := 'Cash payment recorded';
      v_message := 'Your driver has recorded the cash payment for this delivery. Keep your receipt until the delivery is complete.';
    elsif new.payment_source = 'wallet' then
      v_title := 'Wallet payment confirmed';
      v_message := 'Your SwiftHaul wallet payment has been confirmed for this delivery.';
    elsif new.payment_source = 'paystack' then
      v_title := 'Payment confirmed';
      v_message := 'Your Paystack payment has been verified. Your delivery can proceed.';
    elsif new.payment_source = 'pay_later' then
      v_title := 'Payment status updated';
      v_message := 'Your booking payment status has been updated. Open the Customer app to review the current payment details.';
    else
      v_title := 'Payment recorded';
      v_message := 'A payment has been recorded for this delivery. Open the Customer app to review the details.';
    end if;
    v_dedupe := 'booking:' || new.waybill || ':paid';
  else
    return new;
  end if;

  insert into public.user_notifications
    (user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
  select v_customer_id, 'za.co.swifthaul.customer', v_category, v_title, v_message,
    './?page=activity&waybill=' || new.waybill, v_dedupe,
    jsonb_build_object('waybill', new.waybill, 'source', 'booking_lifecycle')
  where exists (select 1 from auth.users where id = v_customer_id)
  on conflict do nothing;

  if tg_op = 'INSERT' then
    insert into public.user_notifications
      (user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
    select p.id, 'za.co.swifthaul.company', 'booking', 'New dispatch booking',
      'New booking ' || new.waybill || ' · ' || new.pickup || ' → ' || new.dropoff,
      './index.html?page=dispatch',
      'company-booking:' || new.waybill || ':' || p.id::text,
      jsonb_build_object('waybill', new.waybill, 'source', 'booking_lifecycle')
    from public.user_profiles p
    where p.role in ('admin', 'dispatcher', 'company_admin')
      and p.account_status = 'active'
    on conflict do nothing;
  end if;

  return new;
end;
$function$;

revoke all on function public.enqueue_customer_booking_inbox_notification() from public, anon, authenticated;

drop trigger if exists customer_booking_created_inbox on public.customer_bookings;
create trigger customer_booking_created_inbox
after insert on public.customer_bookings
for each row execute function public.enqueue_customer_booking_inbox_notification();

drop trigger if exists customer_booking_paid_inbox on public.customer_bookings;
create trigger customer_booking_paid_inbox
after update of paid_at on public.customer_bookings
for each row execute function public.enqueue_customer_booking_inbox_notification();


create or replace function public.enqueue_delivery_status_inbox_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner_hash text;
  v_customer_id uuid;
  v_driver_id uuid;
  v_category text;
  v_title text;
  v_message text;
  v_driver_title text;
  v_driver_message text;
  v_dedupe text := 'delivery-event:' || new.id::text;
begin
  select b.owner_hash, b.driver_user_id
    into v_owner_hash, v_driver_id
  from public.customer_bookings b
  where b.waybill = new.waybill;

  if not found then return new; end if;

  if lower(coalesce(new.notes, '')) = 'driver arrived at pickup' then
    v_category := 'delivery';
    v_title := 'Driver arrived at pickup';
    v_message := 'Your driver has arrived at the pickup address. Please complete the payment and handover steps in the app.';
  elsif lower(coalesce(new.notes, '')) = 'driver arrived at drop-off' then
    v_category := 'delivery';
    v_title := 'Driver arrived at delivery';
    v_message := 'Your driver has arrived at the delivery address. Please make sure the authorised recipient is ready.';
  elsif new.new_status is not distinct from new.previous_status then
    return new;
  end if;

  if v_owner_hash ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_customer_id := v_owner_hash::uuid;
  end if;

  if v_title is not null then
    -- Arrival checkpoints retain the booking status but are explicit delivery events.
    null;
  elsif new.new_status = 'assigned' then
    v_category := 'delivery';
    v_title := 'Driver assigned';
    v_message := 'A driver has been assigned to your delivery. You can follow its progress in the Customer app.';
    v_driver_title := 'Delivery assigned';
    v_driver_message := 'A delivery has been assigned to you. Open Dispatch to review the booking details.';
  elsif new.new_status = 'accepted' then
    v_category := 'delivery';
    v_title := 'Driver accepted your delivery';
    v_message := 'Your driver has accepted the delivery. Please complete the payment choice before pickup.';
  elsif new.new_status = 'picked_up' then
    v_category := 'delivery';
    v_title := 'Parcel collected';
    v_message := 'Your parcel has been collected by the driver.';
  elsif new.new_status = 'in_transit' then
    v_category := 'delivery';
    v_title := 'Your parcel is on the way';
    v_message := 'Your parcel has been collected and is on its way to the delivery address.';
  elsif new.new_status = 'delivered' then
    v_category := 'delivery';
    v_title := 'Delivery completed';
    v_message := 'Your parcel has been delivered and the recipient PIN has been verified.';
    v_driver_title := 'Delivery completed';
    v_driver_message := 'This delivery is complete. Recipient PIN verification has been recorded.';
  elsif new.new_status = 'failed' then
    v_category := 'delivery';
    v_title := 'Delivery needs attention';
    v_message := 'Your delivery could not be completed. Please open the Customer app or contact SwiftHaul Support for an update.';
    v_driver_title := 'Delivery marked as failed';
    v_driver_message := 'This delivery was marked as failed. Review the job and follow the dispatch instructions.';
  elsif new.new_status = 'cancelled' then
    v_category := 'delivery';
    v_title := 'Delivery cancelled';
    v_message := 'Your delivery has been cancelled. Open the Customer app for the latest booking information.';
    v_driver_title := 'Delivery cancelled';
    v_driver_message := 'This delivery has been cancelled. Check Dispatch for the current status.';
  else
    return new;
  end if;

  if v_customer_id is not null then
    insert into public.user_notifications
      (user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
    select v_customer_id, 'za.co.swifthaul.customer', v_category, v_title, v_message,
      './?page=activity&waybill=' || new.waybill, v_dedupe || ':customer',
      jsonb_build_object('waybill', new.waybill, 'event_id', new.id, 'source', 'delivery_status_events')
    where exists (select 1 from auth.users where id = v_customer_id)
    on conflict do nothing;
  end if;

  if v_driver_id is not null and v_driver_title is not null then
    insert into public.user_notifications
      (user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
    select v_driver_id, 'za.co.swifthaul.driver', 'delivery', v_driver_title, v_driver_message,
      './?page=deliveries&waybill=' || new.waybill, v_dedupe || ':driver',
      jsonb_build_object('waybill', new.waybill, 'event_id', new.id, 'source', 'delivery_status_events')
    where exists (select 1 from auth.users where id = v_driver_id)
    on conflict do nothing;
  end if;

  return new;
end;
$function$;

revoke all on function public.enqueue_delivery_status_inbox_notifications() from public, anon, authenticated;

drop trigger if exists delivery_status_event_inbox on public.delivery_status_events;
create trigger delivery_status_event_inbox
after insert on public.delivery_status_events
for each row execute function public.enqueue_delivery_status_inbox_notifications();


-- Driver account review and payout lifecycle notifications.
create or replace function public.enqueue_driver_profile_inbox_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_title text;
  v_message text;
begin
  if old.verification_status is not distinct from new.verification_status then
    return new;
  end if;

  if new.verification_status = 'approved' then
    v_title := 'Driver application approved';
    v_message := 'Your driver application has been approved. Review your Driver Account for any remaining requirements before going online.';
  elsif new.verification_status = 'rejected' then
    v_title := 'Driver application needs attention';
    v_message := 'Your driver application was not approved. Review your Driver Account for the next steps or contact SwiftHaul Support.';
  elsif new.verification_status = 'suspended' then
    v_title := 'Driver account restricted';
    v_message := 'Your driver account is currently suspended. Contact SwiftHaul Support before attempting to accept deliveries.';
  else
    return new;
  end if;

  insert into public.user_notifications
    (user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
  values
    (new.user_id, 'za.co.swifthaul.driver', 'account', v_title, v_message,
     './?page=account',
     'driver-profile:' || new.user_id::text || ':' || new.verification_status,
     jsonb_build_object('source', 'driver_profile', 'verification_status', new.verification_status))
  on conflict do nothing;

  return new;
end;
$function$;

revoke all on function public.enqueue_driver_profile_inbox_notification() from public, anon, authenticated;

drop trigger if exists driver_profile_status_inbox on public.driver_profiles;
create trigger driver_profile_status_inbox
after update of verification_status on public.driver_profiles
for each row execute function public.enqueue_driver_profile_inbox_notification();


create or replace function public.enqueue_driver_payout_inbox_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status is not distinct from new.status or new.status <> 'success' then
    return new;
  end if;

  insert into public.user_notifications
    (user_id, app_id, category, title, message, deep_link, dedupe_key, metadata)
  values
    (new.driver_user_id, 'za.co.swifthaul.driver', 'payment',
     'Payout completed',
     'Paystack has confirmed your SwiftHaul payout. Check Earnings for the transfer details.',
     './?page=earnings',
     'driver-payout:' || new.id::text || ':success',
     jsonb_build_object('source', 'paystack_driver_payout', 'payout_record_id', new.id,
       'reference', new.reference, 'amount_cents', new.amount_cents, 'currency', new.currency))
  on conflict do nothing;

  return new;
end;
$function$;

revoke all on function public.enqueue_driver_payout_inbox_notification() from public, anon, authenticated;

drop trigger if exists driver_payout_success_inbox on public.paystack_driver_payout_records;
create trigger driver_payout_success_inbox
after update of status on public.paystack_driver_payout_records
for each row execute function public.enqueue_driver_payout_inbox_notification();
