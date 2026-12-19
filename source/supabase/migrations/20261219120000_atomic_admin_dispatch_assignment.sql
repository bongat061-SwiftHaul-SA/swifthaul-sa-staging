-- Serialize every transactional route writer on one stable per-Driver key.
-- hashtextextended collisions can only cause extra serialization; UUID checks and
-- row-level eligibility remain the authorization boundary.
create or replace function public.lock_driver_dispatch_route(p_driver_user_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $function$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_driver_user_id::text, 20261219::bigint)
  );
$function$;

revoke all on function public.lock_driver_dispatch_route(uuid) from public, anon, authenticated;
grant execute on function public.lock_driver_dispatch_route(uuid) to service_role;

-- Keep the existing acceptance RPC fail-closed, but join the shared route lock
-- before any row locks so all route writers use one serialization order.
create or replace function public.accept_driver_delivery_offer(
  p_driver_user_id uuid,
  p_waybill text,
  p_offer_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v public.driver_profiles%rowtype;
  b public.customer_bookings%rowtype;
  o public.driver_delivery_offers%rowtype;
  active_count integer;
  capacity integer;
  seq integer;
begin
  perform public.lock_driver_dispatch_route(p_driver_user_id);

  select * into v from public.driver_profiles where user_id = p_driver_user_id for update;
  if not found or not v.is_online then raise exception 'driver_not_eligible'; end if;

  if not exists (
    select 1 from public.user_profiles
    where id = p_driver_user_id and role = 'driver' and account_status = 'active'
  ) then raise exception 'driver_account_not_active'; end if;

  select * into o from public.driver_delivery_offers
  where id = p_offer_id and driver_user_id = p_driver_user_id for update;
  if not found or o.waybill <> p_waybill or o.status <> 'offered' or o.expires_at <= now()
    then raise exception 'offer_expired_or_closed'; end if;

  select * into b from public.customer_bookings where waybill = p_waybill for update;
  if not found or b.status <> 'pending' or b.driver_user_id is not null or b.refunded_at is not null
    then raise exception 'delivery_no_longer_available'; end if;
  if b.counter_offer_status = 'pending' then raise exception 'counter_offer_decision_required_before_acceptance'; end if;
  if b.payment_method <> 'cash' and b.paid_at is null then raise exception 'payment_confirmation_required_before_acceptance'; end if;
  if public.is_swifthaul_staging_test_driver(p_driver_user_id) then
    if public.staging_driver_test_job_eligible(p_driver_user_id, b.owner_hash) is distinct from true then
      raise exception 'staging_test_driver_customer_restricted';
    end if;
  elsif public.driver_can_accept_work(p_driver_user_id) is distinct from true then
    raise exception 'driver_not_eligible';
  end if;

  select count(*)::integer into active_count
  from public.customer_bookings
  where driver_user_id = p_driver_user_id
    and status in ('assigned','accepted','picked_up','in_transit')
    and completed_at is null;

  select max_concurrent_orders into capacity
  from public.vehicle_classes
  where vehicle_type = case
    when lower(coalesce(v.vehicle_type,'')) like '%motor%' then 'motorbike'
    when lower(coalesce(v.vehicle_type,'')) like '%bakkie%'
      or lower(coalesce(v.vehicle_type,'')) like '%van%'
      or lower(coalesce(v.vehicle_type,'')) like '%panel%' then 'bakkie/panel van'
    when lower(coalesce(v.vehicle_type,'')) like '%truck%'
      or lower(coalesce(v.vehicle_type,'')) like '%ton%' then 'truck'
    else 'hatchback/sedan'
  end;
  if active_count >= coalesce(capacity,1) then raise exception 'driver_capacity_reached'; end if;
  if active_count > 0 then
    raise exception 'stacked_delivery_temporarily_disabled_until_road_route_verification';
  end if;

  update public.customer_bookings
  set driver_user_id = p_driver_user_id, assigned_driver = p_driver_user_id::text, status = 'assigned'
  where waybill = p_waybill;

  select coalesce(max(sequence_order),0)+1 into seq
  from public.driver_route_stops
  where driver_id = p_driver_user_id and status <> 'completed';

  insert into public.driver_route_stops(driver_id,order_id,stop_type,sequence_order,address,lat,lng)
  values
    (p_driver_user_id,p_waybill,'pickup',seq,coalesce(b.pickup,''),b.pickup_latitude,b.pickup_longitude),
    (p_driver_user_id,p_waybill,'dropoff',seq+1,coalesce(b.dropoff,''),b.dropoff_latitude,b.dropoff_longitude)
  on conflict(order_id,stop_type) do nothing;

  update public.driver_delivery_offers set status = 'accepted', responded_at = now() where id = p_offer_id;
  update public.driver_delivery_offers set status = 'cancelled', responded_at = now()
  where waybill = p_waybill and status = 'offered' and id <> p_offer_id;

  return jsonb_build_object('accepted',true,'waybill',p_waybill,'active_order_count',active_count+1,'capacity',coalesce(capacity,1));
end;
$function$;

revoke all on function public.accept_driver_delivery_offer(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.accept_driver_delivery_offer(uuid,text,uuid) to service_role;

-- Company Admin assignment now commits the booking, route stops and audit event
-- together. The staging exception remains exactly delegated to the existing
-- allowlist helper; it cannot be invoked for arbitrary customer/Driver pairs.
create or replace function public.dispatch_assign_booking_atomic(
  p_waybill text,
  p_driver_user_id uuid,
  p_actor_user_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_actor public.user_profiles%rowtype;
  v_driver public.driver_profiles%rowtype;
  v_booking public.customer_bookings%rowtype;
  v_staging_eligible boolean := false;
  v_active_count integer := 0;
  v_capacity integer := 1;
  v_next_sequence integer;
begin
  if p_waybill is null or length(p_waybill) > 100 or p_driver_user_id is null or p_actor_user_id is null
    then raise exception 'invalid_assignment_request'; end if;

  select * into v_actor from public.user_profiles
  where id = p_actor_user_id and role in ('admin','dispatcher') and account_status = 'active';
  if not found then raise exception 'dispatch_actor_not_authorized'; end if;

  perform public.lock_driver_dispatch_route(p_driver_user_id);

  select * into v_driver from public.driver_profiles
  where user_id = p_driver_user_id for update;
  if not found then raise exception 'driver_not_found'; end if;

  select * into v_booking from public.customer_bookings
  where waybill = p_waybill for update;
  if not found then raise exception 'delivery_not_found'; end if;
  if v_booking.status <> 'pending' or v_booking.driver_user_id is not null or v_booking.refunded_at is not null
    then raise exception 'delivery_not_open_for_assignment'; end if;
  if v_booking.counter_offer_status = 'pending'
    then raise exception 'counter_offer_decision_required_before_assignment'; end if;

  v_staging_eligible := public.staging_driver_test_job_eligible(p_driver_user_id, v_booking.owner_hash::text);
  if not v_staging_eligible
     and v_booking.payment_method is distinct from 'cash'
     and v_booking.paid_at is null then
    raise exception 'payment_confirmation_required_before_assignment' using errcode = '23514';
  end if;
  if not v_staging_eligible and v_driver.verification_status <> 'approved'
    then raise exception 'driver_not_approved'; end if;

  if not exists (
    select 1 from public.user_profiles
    where id = p_driver_user_id and role = 'driver' and account_status = 'active'
  ) then raise exception 'driver_account_not_active'; end if;

  if not v_staging_eligible and not public.driver_can_accept_work(p_driver_user_id)
    then raise exception 'driver_onboarding_documents_or_background_clearance_incomplete'; end if;

  select count(*)::integer into v_active_count
  from public.customer_bookings
  where driver_user_id = p_driver_user_id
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

  if not v_staging_eligible then
    if v_active_count >= coalesce(v_capacity,1) then raise exception 'driver_capacity_reached'; end if;
    if v_active_count > 0 then
      raise exception 'stacked_delivery_temporarily_disabled_until_road_route_verification';
    end if;
  end if;

  update public.customer_bookings
  set driver_user_id = p_driver_user_id,
      assigned_driver = p_driver_user_id::text,
      status = 'assigned'
  where waybill = p_waybill;

  select coalesce(max(sequence_order),0)+1 into v_next_sequence
  from public.driver_route_stops
  where driver_id = p_driver_user_id and status <> 'completed';

  insert into public.driver_route_stops(driver_id,order_id,stop_type,sequence_order,address,lat,lng)
  values
    (p_driver_user_id,p_waybill,'pickup',v_next_sequence,coalesce(v_booking.pickup,''),v_booking.pickup_latitude,v_booking.pickup_longitude),
    (p_driver_user_id,p_waybill,'dropoff',v_next_sequence+1,coalesce(v_booking.dropoff,''),v_booking.dropoff_latitude,v_booking.dropoff_longitude)
  on conflict(order_id,stop_type) do nothing;

  insert into public.delivery_status_events(waybill,actor_user_id,previous_status,new_status,notes)
  values(p_waybill,p_actor_user_id,'pending','assigned','Assigned by dispatch');

  return jsonb_build_object(
    'assigned',true,
    'waybill',p_waybill,
    'driver_user_id',p_driver_user_id,
    'active_order_count',v_active_count + 1,
    'capacity',coalesce(v_capacity,1),
    'staging_test_assignment',v_staging_eligible
  );
end;
$function$;

revoke all on function public.dispatch_assign_booking_atomic(text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.dispatch_assign_booking_atomic(text,uuid,uuid) to service_role;
