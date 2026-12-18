-- Keep stacked dispatch disabled at the database acceptance boundary until
-- server-side road-route verification is implemented and enabled.
-- This is defence in depth: Edge Function checks alone are not atomic.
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
  select * into v
  from public.driver_profiles
  where user_id = p_driver_user_id
  for update;

  if not found or not v.is_online or v.verification_status <> 'approved' then
    raise exception 'driver_not_eligible';
  end if;

  if not exists (
    select 1 from public.user_profiles
    where id = p_driver_user_id and role = 'driver' and account_status = 'active'
  ) then
    raise exception 'driver_account_not_active';
  end if;

  select * into o
  from public.driver_delivery_offers
  where id = p_offer_id and driver_user_id = p_driver_user_id
  for update;

  if not found or o.waybill <> p_waybill or o.status <> 'offered' or o.expires_at <= now() then
    raise exception 'offer_expired_or_closed';
  end if;

  select * into b
  from public.customer_bookings
  where waybill = p_waybill
  for update;

  if not found or b.status <> 'pending' or b.driver_user_id is not null or b.refunded_at is not null then
    raise exception 'delivery_no_longer_available';
  end if;

  if b.counter_offer_status = 'pending' then
    raise exception 'counter_offer_decision_required_before_acceptance';
  end if;

  if b.payment_method <> 'cash' and b.paid_at is null then
    raise exception 'payment_confirmation_required_before_acceptance';
  end if;

  if not public.driver_can_accept_work(p_driver_user_id) then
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

  if active_count >= coalesce(capacity,1) then
    raise exception 'driver_capacity_reached';
  end if;

  -- Do not rely on allow_stacked_orders as a safety check. Road-route
  -- verification is not yet connected, so the DB must reject every add-on.
  if active_count > 0 then
    raise exception 'stacked_delivery_temporarily_disabled_until_road_route_verification';
  end if;

  update public.customer_bookings
  set driver_user_id = p_driver_user_id,
      assigned_driver = p_driver_user_id::text,
      status = 'assigned'
  where waybill = p_waybill;

  select coalesce(max(sequence_order),0)+1 into seq
  from public.driver_route_stops
  where driver_id = p_driver_user_id and status <> 'completed';

  insert into public.driver_route_stops(
    driver_id,order_id,stop_type,sequence_order,address,lat,lng
  )
  values
    (p_driver_user_id,p_waybill,'pickup',seq,coalesce(b.pickup,''),b.pickup_latitude,b.pickup_longitude),
    (p_driver_user_id,p_waybill,'dropoff',seq+1,coalesce(b.dropoff,''),b.dropoff_latitude,b.dropoff_longitude)
  on conflict(order_id,stop_type) do nothing;

  update public.driver_delivery_offers
  set status = 'accepted', responded_at = now()
  where id = p_offer_id;

  update public.driver_delivery_offers
  set status = 'cancelled', responded_at = now()
  where waybill = p_waybill and status = 'offered' and id <> p_offer_id;

  return jsonb_build_object(
    'accepted',true,
    'waybill',p_waybill,
    'active_order_count',active_count+1,
    'capacity',coalesce(capacity,1)
  );
end;
$function$;

revoke all on function public.accept_driver_delivery_offer(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.accept_driver_delivery_offer(uuid,text,uuid) to service_role;
