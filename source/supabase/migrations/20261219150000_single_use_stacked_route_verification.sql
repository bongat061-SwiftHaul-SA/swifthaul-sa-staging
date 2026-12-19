-- Server-only, short-lived proof that a stacked delivery passed Google road-route checks.
create table if not exists public.driver_route_verifications (
  id uuid primary key default gen_random_uuid(),
  driver_user_id uuid not null references public.driver_profiles(user_id) on delete cascade,
  offer_id uuid not null references public.driver_delivery_offers(id) on delete cascade,
  waybill text not null references public.customer_bookings(waybill) on delete cascade,
  provider text not null check (provider = 'google_routes'),
  decision text not null check (decision in ('approved','rejected')),
  cargo_capacity_verified boolean not null default false,
  reason text not null,
  route_snapshot jsonb not null check (jsonb_typeof(route_snapshot) = 'object'),
  baseline_distance_meters bigint not null check (baseline_distance_meters > 0),
  baseline_duration_seconds numeric(12,3) not null check (baseline_duration_seconds > 0),
  candidate_distance_meters bigint not null check (candidate_distance_meters > 0),
  candidate_duration_seconds numeric(12,3) not null check (candidate_duration_seconds > 0),
  extra_route_meters bigint not null check (extra_route_meters >= 0),
  extra_route_seconds numeric(12,3) not null check (extra_route_seconds >= 0),
  max_extra_route_meters bigint not null check (max_extra_route_meters > 0),
  max_extra_route_seconds numeric(12,3) not null check (max_extra_route_seconds > 0),
  checked_at timestamptz not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint driver_route_verifications_expiry_window
    check (expires_at > checked_at and expires_at <= checked_at + interval '45 seconds'),
  constraint driver_route_verifications_metrics_consistent
    check (
      extra_route_meters = greatest(0, candidate_distance_meters - baseline_distance_meters)
      and abs(extra_route_seconds - greatest(0, candidate_duration_seconds - baseline_duration_seconds)) <= 0.001
    )
);

create index if not exists driver_route_verifications_driver_offer_idx
  on public.driver_route_verifications(driver_user_id, offer_id, waybill, expires_at desc)
  where consumed_at is null and decision = 'approved';

alter table public.driver_route_verifications enable row level security;
revoke all on table public.driver_route_verifications from public, anon, authenticated;
grant all on table public.driver_route_verifications to service_role;

-- Four-argument acceptance is the only path that can add a second active delivery.
-- The third-party route API is called by the Edge Function, never by PostgreSQL.
create or replace function public.accept_driver_delivery_offer_with_route_proof(
  p_driver_user_id uuid,
  p_waybill text,
  p_offer_id uuid,
  p_route_verification_id uuid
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
  v_location public.driver_online_locations%rowtype;
  v_verification public.driver_route_verifications%rowtype;
  active_count integer;
  capacity integer;
  seq integer;
  v_current_stops jsonb;
  v_expected_booking jsonb;
  v_location_epoch_ms bigint;
begin
  if p_driver_user_id is null or p_waybill is null or length(p_waybill) > 100 or p_offer_id is null then
    raise exception 'invalid_offer_acceptance_request' using errcode = '22023';
  end if;

  perform public.lock_driver_dispatch_route(p_driver_user_id);

  select * into v
  from public.driver_profiles
  where user_id = p_driver_user_id
  for update;
  if not found or not v.is_online then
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

  if active_count >= coalesce(capacity,1) then
    raise exception 'driver_capacity_reached';
  end if;

  if active_count > 0 then
    if v.allow_stacked_orders is distinct from true then
      raise exception 'stacked_orders_disabled';
    end if;
    if p_route_verification_id is null then
      raise exception 'route_verification_required';
    end if;

    select * into v_verification
    from public.driver_route_verifications
    where id = p_route_verification_id
      and driver_user_id = p_driver_user_id
      and offer_id = p_offer_id
      and waybill = p_waybill
    for update;
    if not found
       or v_verification.provider <> 'google_routes'
       or v_verification.decision <> 'approved'
       or v_verification.cargo_capacity_verified is distinct from true
       or v_verification.consumed_at is not null
       or v_verification.checked_at > now()
       or v_verification.expires_at <= now()
       or v_verification.extra_route_meters > v_verification.max_extra_route_meters
       or v_verification.extra_route_seconds > v_verification.max_extra_route_seconds then
      if found and v_verification.cargo_capacity_verified is distinct from true then
        raise exception 'stacked_delivery_temporarily_disabled_until_combined_cargo_validation';
      end if;
      raise exception 'route_verification_invalid_expired_or_consumed';
    end if;

    select * into v_location
    from public.driver_online_locations
    where driver_user_id = p_driver_user_id
    for update;
    if not found
       or v_location.updated_at > now()
       or v_location.updated_at < now() - interval '90 seconds'
       or v_location.accuracy_m is null
       or v_location.accuracy_m < 0
       or v_location.accuracy_m > 50 then
      raise exception 'driver_location_changed_or_stale';
    end if;

    v_location_epoch_ms := floor(extract(epoch from v_location.updated_at) * 1000)::bigint;
    if (v_verification.route_snapshot->>'locationUpdatedAtEpochMs')::bigint is distinct from v_location_epoch_ms
       or (v_verification.route_snapshot->>'locationAccuracyMeters')::double precision is distinct from v_location.accuracy_m
       or v_verification.route_snapshot->'driverLocation' is distinct from
          jsonb_build_object('latitude',v_location.latitude,'longitude',v_location.longitude) then
      raise exception 'driver_location_changed_since_route_check';
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id',s.id,
          'order_id',s.order_id,
          'stop_type',s.stop_type,
          'sequence_order',s.sequence_order,
          'status',s.status,
          'lat',s.lat,
          'lng',s.lng
        ) order by s.sequence_order
      ),
      '[]'::jsonb
    ) into v_current_stops
    from public.driver_route_stops s
    where s.driver_id = p_driver_user_id and s.status <> 'completed';

    if v_verification.route_snapshot->'orderedStops' is distinct from v_current_stops then
      raise exception 'driver_route_changed_since_route_check';
    end if;

    v_expected_booking := jsonb_build_object(
      'waybill',b.waybill,
      'pickup_latitude',b.pickup_latitude,
      'pickup_longitude',b.pickup_longitude,
      'dropoff_latitude',b.dropoff_latitude,
      'dropoff_longitude',b.dropoff_longitude
    );
    if v_verification.route_snapshot->'newBooking' is distinct from v_expected_booking then
      raise exception 'booking_coordinates_changed_since_route_check';
    end if;

    update public.driver_route_verifications
    set consumed_at = now()
    where id = p_route_verification_id and consumed_at is null;
    if not found then
      raise exception 'route_verification_already_consumed';
    end if;
  elsif p_route_verification_id is not null then
    raise exception 'route_verification_not_required_for_single_delivery';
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
  set status = 'accepted',
      responded_at = now(),
      capacity_confirmed_at = coalesce(capacity_confirmed_at,now())
  where id = p_offer_id;

  update public.driver_delivery_offers
  set status = 'cancelled', responded_at = now()
  where waybill = p_waybill and status = 'offered' and id <> p_offer_id;

  insert into public.delivery_status_events
    (waybill,actor_user_id,previous_status,new_status,notes,metadata)
  values
    (p_waybill,p_driver_user_id,'pending','assigned',
     'Driver accepted dispatch offer after confirming physical cargo space',
     jsonb_build_object('route_verification_id',p_route_verification_id,
                        'stacked_delivery',active_count > 0));

  return jsonb_build_object(
    'accepted',true,
    'waybill',p_waybill,
    'active_order_count',active_count+1,
    'capacity',coalesce(capacity,1),
    'capacity_confirmed_at',now(),
    'route_verification_consumed',active_count>0
  );
end;
$function$;

revoke all on function public.accept_driver_delivery_offer_with_route_proof(uuid,text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.accept_driver_delivery_offer_with_route_proof(uuid,text,uuid,uuid) to service_role;

-- Preserve compatibility for existing callers: three-argument acceptance remains
-- valid for single deliveries only, because it supplies no route-verification proof.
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
begin
  return public.accept_driver_delivery_offer_with_route_proof(
    p_driver_user_id,p_waybill,p_offer_id,null
  );
end;
$function$;

revoke all on function public.accept_driver_delivery_offer(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.accept_driver_delivery_offer(uuid,text,uuid) to service_role;
