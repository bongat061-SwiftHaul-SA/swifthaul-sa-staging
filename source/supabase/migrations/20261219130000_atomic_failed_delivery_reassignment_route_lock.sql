-- Serialize failed-delivery reassignment with every other Driver route writer.
-- The old and replacement Driver locks are acquired in UUID order to avoid
-- lock inversion when two reassignment requests cross.
create or replace function public.reassign_failed_delivery_atomic(
  p_waybill text,
  p_expected_driver uuid,
  p_replacement_driver uuid,
  p_actor_user_id uuid,
  p_resolution_note text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_actor public.user_profiles%rowtype;
  v_driver public.driver_profiles%rowtype;
  v_order public.customer_bookings%rowtype;
  v_active_count integer := 0;
  v_capacity integer := 1;
  v_sequence integer := 1;
begin
  if p_waybill is null or length(p_waybill) > 100
     or p_replacement_driver is null
     or p_actor_user_id is null
     or p_resolution_note is null
     or length(btrim(p_resolution_note)) < 3
     or length(p_resolution_note) > 300 then
    raise exception 'invalid_reassignment_input' using errcode = '22023';
  end if;

  select * into v_actor
  from public.user_profiles
  where id = p_actor_user_id
    and role in ('admin','dispatcher')
    and account_status = 'active';
  if not found then
    raise exception 'dispatch_actor_not_authorized' using errcode = '42501';
  end if;

  if p_expected_driver is not null and p_expected_driver <> p_replacement_driver then
    if p_expected_driver < p_replacement_driver then
      perform public.lock_driver_dispatch_route(p_expected_driver);
      perform public.lock_driver_dispatch_route(p_replacement_driver);
    else
      perform public.lock_driver_dispatch_route(p_replacement_driver);
      perform public.lock_driver_dispatch_route(p_expected_driver);
    end if;
  else
    perform public.lock_driver_dispatch_route(p_replacement_driver);
  end if;

  select * into v_driver
  from public.driver_profiles
  where user_id = p_replacement_driver
  for update;
  if not found or v_driver.verification_status is distinct from 'approved'
     or v_driver.can_go_online is distinct from true then
    raise exception 'replacement_driver_not_available_or_approved' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.user_profiles
    where id = p_replacement_driver
      and role = 'driver'
      and account_status = 'active'
  ) then
    raise exception 'replacement_driver_account_not_active' using errcode = '23514';
  end if;

  if public.driver_can_accept_work(p_replacement_driver) is distinct from true then
    raise exception 'replacement_driver_not_cleared_to_accept_work' using errcode = '23514';
  end if;

  select * into v_order
  from public.customer_bookings
  where waybill = p_waybill
  for update;
  if not found then
    raise exception 'delivery_not_found' using errcode = 'P0002';
  end if;
  if v_order.status <> 'failed'
     or v_order.driver_user_id is distinct from p_expected_driver then
    raise exception 'failed_delivery_changed_refresh_and_retry' using errcode = '40001';
  end if;
  if v_order.refunded_at is not null
     or (v_order.payment_method is distinct from 'cash' and v_order.paid_at is null) then
    raise exception 'failed_delivery_not_eligible_for_reassignment' using errcode = '23514';
  end if;
  if p_replacement_driver = v_order.driver_user_id then
    raise exception 'choose_a_different_driver' using errcode = '22023';
  end if;

  select count(*)::integer into v_active_count
  from public.customer_bookings
  where driver_user_id = p_replacement_driver
    and status in ('assigned','accepted','picked_up','in_transit')
    and completed_at is null;

  select max_concurrent_orders into v_capacity
  from public.vehicle_classes
  where vehicle_type = case
    when lower(coalesce(v_driver.vehicle_type,'')) like '%motor%' then 'motorbike'
    when lower(coalesce(v_driver.vehicle_type,'')) like '%bakkie%'
      or lower(coalesce(v_driver.vehicle_type,'')) like '%van%'
      or lower(coalesce(v_driver.vehicle_type,'')) like '%panel%' then 'bakkie/panel van'
    when lower(coalesce(v_driver.vehicle_type,'')) like '%truck%'
      or lower(coalesce(v_driver.vehicle_type,'')) like '%ton%' then 'truck'
    else 'hatchback/sedan'
  end;

  if v_active_count >= coalesce(v_capacity,1) then
    raise exception 'replacement_driver_capacity_reached' using errcode = '23514';
  end if;
  if v_active_count > 0 then
    raise exception 'stacked_delivery_temporarily_disabled_until_road_route_verification' using errcode = '23514';
  end if;

  select coalesce(max(sequence_order), 0) + 1 into v_sequence
  from public.driver_route_stops
  where driver_id = p_replacement_driver
    and status <> 'completed';

  update public.customer_bookings
  set driver_user_id = p_replacement_driver,
      assigned_driver = p_replacement_driver::text,
      status = 'assigned'
  where waybill = p_waybill;

  insert into public.driver_route_stops
    (driver_id, order_id, stop_type, sequence_order, address, lat, lng, status, completed_at)
  values
    (p_replacement_driver, p_waybill, 'pickup', v_sequence,
     coalesce(v_order.pickup, ''), v_order.pickup_latitude, v_order.pickup_longitude, 'pending', null),
    (p_replacement_driver, p_waybill, 'dropoff', v_sequence + 1,
     coalesce(v_order.dropoff, ''), v_order.dropoff_latitude, v_order.dropoff_longitude, 'pending', null)
  on conflict (order_id, stop_type) do update
    set driver_id = excluded.driver_id,
        sequence_order = excluded.sequence_order,
        address = excluded.address,
        lat = excluded.lat,
        lng = excluded.lng,
        status = 'pending',
        completed_at = null;

  insert into public.delivery_status_events
    (waybill, actor_user_id, previous_status, new_status, notes, metadata)
  values
    (p_waybill, p_actor_user_id, 'failed', 'assigned',
     'Dispatch reassigned failed delivery to another approved driver. Resolution: ' || btrim(p_resolution_note),
     jsonb_build_object('event_type', 'failed_delivery_reassigned',
                        'previous_driver_user_id', p_expected_driver,
                        'replacement_driver_user_id', p_replacement_driver));

  return jsonb_build_object(
    'reassigned', true,
    'waybill', p_waybill,
    'status', 'assigned',
    'driver_user_id', p_replacement_driver
  );
end;
$function$;

revoke all on function public.reassign_failed_delivery_atomic(text, uuid, uuid, uuid, text) from public;
revoke all on function public.reassign_failed_delivery_atomic(text, uuid, uuid, uuid, text) from anon, authenticated;
grant execute on function public.reassign_failed_delivery_atomic(text, uuid, uuid, uuid, text) to service_role;
