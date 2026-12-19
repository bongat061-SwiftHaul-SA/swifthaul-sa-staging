-- Make every Driver delivery milestone a single serialized route transaction.
-- The existing Edge Function action names and response contract are retained.
create or replace function public.driver_dispatch_progress_atomic(
  p_action text,
  p_waybill text,
  p_actor_user_id uuid,
  p_pin text default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_driver public.driver_profiles%rowtype;
  v_order public.customer_bookings%rowtype;
  v_proof_id uuid;
  v_at timestamptz := now();
  v_attempts integer;
  v_first boolean := false;
begin
  if p_action is null or p_action not in ('accept','arrive_pickup','pickup','in_transit','arrive_dropoff','fail','complete')
     or p_waybill is null or length(p_waybill) > 100
     or p_actor_user_id is null then
    raise exception 'invalid_driver_progress_request' using errcode = '22023';
  end if;

  perform public.lock_driver_dispatch_route(p_actor_user_id);

  select * into v_driver
  from public.driver_profiles
  where user_id = p_actor_user_id
  for update;
  if not found then
    raise exception 'driver_profile_not_found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from public.user_profiles
    where id = p_actor_user_id and role = 'driver' and account_status = 'active'
  ) then
    raise exception 'driver_account_not_active' using errcode = '42501';
  end if;

  select * into v_order
  from public.customer_bookings
  where waybill = p_waybill
  for update;
  if not found or v_order.driver_user_id is distinct from p_actor_user_id then
    raise exception 'delivery_not_found' using errcode = 'P0002';
  end if;
  if v_order.refunded_at is not null
     or v_order.status in ('delivered','failed','cancelled') then
    raise exception 'delivery_is_closed' using errcode = '23514';
  end if;

  -- Lock this booking's stops in stable order before any mutation.
  perform id
  from public.driver_route_stops
  where driver_id = p_actor_user_id and order_id = p_waybill
  order by id
  for update;

  if p_action = 'accept' then
    if v_order.status <> 'assigned' then
      raise exception 'invalid_status_transition' using errcode = '23514';
    end if;
    if public.is_swifthaul_staging_test_driver(p_actor_user_id) then
      if public.staging_driver_test_job_eligible(p_actor_user_id, coalesce(v_order.owner_hash::text,'')) is distinct from true then
        raise exception 'staging_test_driver_customer_restricted' using errcode = '23514';
      end if;
    elsif public.driver_can_accept_work(p_actor_user_id) is distinct from true then
      raise exception 'driver_not_cleared_to_accept_trips' using errcode = '23514';
    end if;
    update public.customer_bookings
    set status = 'accepted', accepted_at = v_at
    where waybill = p_waybill;
    insert into public.delivery_status_events
      (waybill,actor_user_id,previous_status,new_status,notes)
    values (p_waybill,p_actor_user_id,'assigned','accepted','Driver accepted delivery');
    return jsonb_build_object('updated',true,'status','accepted');
  end if;

  if p_action = 'arrive_pickup' then
    if v_order.status <> 'accepted' then
      raise exception 'driver_must_accept_delivery_before_pickup_arrival' using errcode = '23514';
    end if;
    v_first := v_order.arrived_pickup_at is null;
    if v_first then
      update public.customer_bookings set arrived_pickup_at = v_at where waybill = p_waybill;
      insert into public.delivery_status_events
        (waybill,actor_user_id,previous_status,new_status,notes)
      values (p_waybill,p_actor_user_id,v_order.status,v_order.status,'Driver arrived at pickup');
    end if;
    update public.driver_route_stops
    set status = 'arrived'
    where driver_id = p_actor_user_id and order_id = p_waybill
      and stop_type = 'pickup' and status = 'pending';
    return jsonb_build_object('updated',true,'checkpoint','arrived_pickup','first_arrival',v_first);
  end if;

  if p_action = 'pickup' then
    if v_order.status <> 'accepted' then
      raise exception 'invalid_status_transition' using errcode = '23514';
    end if;
    if v_order.arrived_pickup_at is null then
      raise exception 'confirm_arrived_at_pickup_first' using errcode = '23514';
    end if;
    if v_order.payment_method is distinct from 'cash' and v_order.paid_at is null then
      raise exception 'customer_payment_required_before_pickup' using errcode = '23514';
    end if;
    update public.customer_bookings
    set status = 'picked_up', picked_up_at = v_at
    where waybill = p_waybill;
    update public.driver_route_stops
    set status = 'completed', completed_at = v_at
    where driver_id = p_actor_user_id and order_id = p_waybill and stop_type = 'pickup';
    insert into public.delivery_status_events
      (waybill,actor_user_id,previous_status,new_status,notes)
    values (p_waybill,p_actor_user_id,'accepted','picked_up','Driver collected delivery');
    return jsonb_build_object('updated',true,'status','picked_up');
  end if;

  if p_action = 'in_transit' then
    if v_order.status <> 'picked_up' then
      raise exception 'invalid_status_transition' using errcode = '23514';
    end if;
    update public.customer_bookings
    set status = 'in_transit', in_transit_at = v_at
    where waybill = p_waybill;
    insert into public.delivery_status_events
      (waybill,actor_user_id,previous_status,new_status,notes)
    values (p_waybill,p_actor_user_id,'picked_up','in_transit','Delivery is in transit');
    return jsonb_build_object('updated',true,'status','in_transit');
  end if;

  if p_action = 'arrive_dropoff' then
    if v_order.status <> 'in_transit' then
      raise exception 'delivery_must_be_in_transit_before_dropoff_arrival' using errcode = '23514';
    end if;
    v_first := v_order.arrived_dropoff_at is null;
    if v_first then
      update public.customer_bookings set arrived_dropoff_at = v_at where waybill = p_waybill;
      insert into public.delivery_status_events
        (waybill,actor_user_id,previous_status,new_status,notes)
      values (p_waybill,p_actor_user_id,v_order.status,v_order.status,'Driver arrived at drop-off');
    end if;
    update public.driver_route_stops
    set status = 'arrived'
    where driver_id = p_actor_user_id and order_id = p_waybill
      and stop_type = 'dropoff' and status = 'pending';
    return jsonb_build_object('updated',true,'checkpoint','arrived_dropoff','first_arrival',v_first);
  end if;

  if p_action = 'fail' then
    if v_order.status not in ('accepted','picked_up','in_transit') then
      raise exception 'invalid_status_transition' using errcode = '23514';
    end if;
    if p_reason is null or length(btrim(p_reason)) < 3 or length(p_reason) > 300 then
      raise exception 'provide_delivery_failure_reason' using errcode = '22023';
    end if;
    update public.customer_bookings
    set status = 'failed', failed_at = v_at, failure_reason = btrim(p_reason)
    where waybill = p_waybill;
    delete from public.driver_route_stops
    where driver_id = p_actor_user_id and order_id = p_waybill;
    insert into public.delivery_status_events
      (waybill,actor_user_id,previous_status,new_status,notes)
    values (p_waybill,p_actor_user_id,v_order.status,'failed',btrim(p_reason));
    return jsonb_build_object('updated',true,'status','failed');
  end if;

  if p_action = 'complete' then
    if v_order.status <> 'in_transit' then
      raise exception 'delivery_must_be_in_transit' using errcode = '23514';
    end if;
    if v_order.arrived_dropoff_at is null then
      raise exception 'confirm_arrived_at_dropoff_first' using errcode = '23514';
    end if;
    if p_pin is null or p_pin !~ '^[0-9]{4}$' then
      raise exception 'enter_recipient_four_digit_pin' using errcode = '22023';
    end if;
    if v_order.pin_locked_until is not null and v_order.pin_locked_until > v_at then
      return jsonb_build_object('error','pin_entry_locked_retry_later');
    end if;
    select id into v_proof_id
    from public.proof_of_delivery
    where waybill = p_waybill
      and driver_user_id = p_actor_user_id
    for update;
    if not found then
      return jsonb_build_object('error','upload_proof_of_delivery_first');
    end if;
    if v_order.pin::text is distinct from p_pin then
      v_attempts := coalesce(v_order.pin_attempts,0) + 1;
      update public.customer_bookings
      set pin_attempts = v_attempts,
          pin_locked_until = case when v_attempts >= 5 then v_at + interval '15 minutes' else null end
      where waybill = p_waybill;
      return jsonb_build_object('error','incorrect_recipient_pin');
    end if;

    update public.proof_of_delivery
    set recipient_pin_verified_at = v_at
    where id = v_proof_id;
    update public.customer_bookings
    set status = 'delivered', completed_at = v_at,
        pin_attempts = 0, pin_locked_until = null
    where waybill = p_waybill;
    update public.driver_route_stops
    set status = 'completed', completed_at = v_at
    where driver_id = p_actor_user_id and order_id = p_waybill and stop_type = 'dropoff';
    insert into public.delivery_status_events
      (waybill,actor_user_id,previous_status,new_status,notes)
    values (p_waybill,p_actor_user_id,'in_transit','delivered','Recipient PIN verified');
    return jsonb_build_object('completed',true,'status','delivered');
  end if;

  raise exception 'unknown_driver_progress_action' using errcode = '22023';
end;
$function$;

revoke all on function public.driver_dispatch_progress_atomic(text,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.driver_dispatch_progress_atomic(text,text,uuid,text,text) to service_role;
