-- Executes only in the disposable PostgreSQL service started by CI.
insert into public.user_profiles(id,role,account_status) values
 ('00000000-0000-0000-0000-000000000001','admin','active'),
 ('00000000-0000-0000-0000-000000000002','driver','active'),
 ('00000000-0000-0000-0000-000000000003','driver','active'),
 ('00000000-0000-0000-0000-000000000004','driver','active'),
 ('00000000-0000-0000-0000-000000000005','driver','active');

insert into public.driver_profiles(user_id,is_online,verification_status,can_go_online,vehicle_type)
select id, id <> '00000000-0000-0000-0000-000000000005',
       case when id='00000000-0000-0000-0000-000000000005' then 'pending_review' else 'approved' end,
       id <> '00000000-0000-0000-0000-000000000005',
       'motorbike'
from public.user_profiles where role='driver';

insert into public.vehicle_classes(vehicle_type,max_concurrent_orders)
values ('motorbike',1),('bakkie/panel van',1),('truck',1),('hatchback/sedan',1);

-- Driver offer acceptance: atomic booking + two route stops + sibling offer cancellation.
insert into public.customer_bookings(waybill,status,payment_method,paid_at)
values ('OFFER-ACCEPT','pending','card',now());
insert into public.driver_delivery_offers(id,waybill,driver_user_id,status,expires_at)
values
 ('10000000-0000-0000-0000-000000000001','OFFER-ACCEPT','00000000-0000-0000-0000-000000000002','offered',now()+interval '10 minutes'),
 ('10000000-0000-0000-0000-000000000002','OFFER-ACCEPT','00000000-0000-0000-0000-000000000002','offered',now()+interval '10 minutes');

do $$
declare v jsonb;
begin
  v := public.accept_driver_delivery_offer(
    '00000000-0000-0000-0000-000000000002',
    'OFFER-ACCEPT',
    '10000000-0000-0000-0000-000000000001'
  );
  if v->>'accepted' <> 'true' then raise exception 'offer acceptance contract failed: %',v; end if;
  if (select count(*) from public.driver_route_stops where order_id='OFFER-ACCEPT') <> 2 then
    raise exception 'offer acceptance did not create exactly two route stops';
  end if;
  if (select status from public.driver_delivery_offers where id='10000000-0000-0000-0000-000000000002') <> 'cancelled' then
    raise exception 'sibling offer was not cancelled';
  end if;
end $$;

-- Admin assignment: payment is rechecked in the transaction.
insert into public.customer_bookings(waybill,status,payment_method,paid_at)
values ('ADMIN-ASSIGN','pending','card',now()),('ADMIN-UNPAID','pending','card',null);

do $$
declare v jsonb;
begin
  v := public.dispatch_assign_booking_atomic(
    'ADMIN-ASSIGN','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001'
  );
  if v->>'assigned' <> 'true' then raise exception 'Admin assignment contract failed: %',v; end if;
  if (select count(*) from public.driver_route_stops where order_id='ADMIN-ASSIGN') <> 2 then
    raise exception 'Admin assignment did not create exactly two route stops';
  end if;
  begin
    perform public.dispatch_assign_booking_atomic(
      'ADMIN-UNPAID','00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001'
    );
    raise exception 'unpaid card booking was incorrectly assigned';
  exception when check_violation then
    if sqlerrm <> 'payment_confirmation_required_before_assignment' then raise; end if;
  end;
end $$;

-- Failed-delivery reassignment: booking and route stops move together.
insert into public.customer_bookings(waybill,status,driver_user_id,payment_method,paid_at)
values ('FAILED-REASSIGN','failed','00000000-0000-0000-0000-000000000003','card',now());
insert into public.driver_route_stops(driver_id,order_id,stop_type,sequence_order)
values
 ('00000000-0000-0000-0000-000000000003','FAILED-REASSIGN','pickup',1),
 ('00000000-0000-0000-0000-000000000003','FAILED-REASSIGN','dropoff',2);

do $$
declare v jsonb;
begin
  v := public.reassign_failed_delivery_atomic(
    'FAILED-REASSIGN','00000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000001','Customer confirmed new delivery window'
  );
  if v->>'reassigned' <> 'true' then raise exception 'reassignment contract failed: %',v; end if;
  if (select driver_user_id from public.customer_bookings where waybill='FAILED-REASSIGN')
      <> '00000000-0000-0000-0000-000000000004'::uuid then
    raise exception 'booking driver was not reassigned';
  end if;
  if (select count(*) from public.driver_route_stops where order_id='FAILED-REASSIGN' and driver_id='00000000-0000-0000-0000-000000000004') <> 2 then
    raise exception 'route stops were not moved to replacement Driver';
  end if;
end $$;

-- Driver progress: booking, route stop, proof and PIN state commit together.
insert into public.customer_bookings(waybill,status,driver_user_id,payment_method,paid_at,pin)
values ('DRIVER-PROGRESS','assigned','00000000-0000-0000-0000-000000000002','card',now(),'2468');
insert into public.driver_route_stops(driver_id,order_id,stop_type,sequence_order)
values
 ('00000000-0000-0000-0000-000000000002','DRIVER-PROGRESS','pickup',1),
 ('00000000-0000-0000-0000-000000000002','DRIVER-PROGRESS','dropoff',2);
insert into public.proof_of_delivery(waybill,driver_user_id)
values ('DRIVER-PROGRESS','00000000-0000-0000-0000-000000000004');

do $$
declare v jsonb;
begin
  perform public.driver_dispatch_progress_atomic('accept','DRIVER-PROGRESS','00000000-0000-0000-0000-000000000002');
  perform public.driver_dispatch_progress_atomic('arrive_pickup','DRIVER-PROGRESS','00000000-0000-0000-0000-000000000002');
  perform public.driver_dispatch_progress_atomic('pickup','DRIVER-PROGRESS','00000000-0000-0000-0000-000000000002');
  perform public.driver_dispatch_progress_atomic('in_transit','DRIVER-PROGRESS','00000000-0000-0000-0000-000000000002');
  perform public.driver_dispatch_progress_atomic('arrive_dropoff','DRIVER-PROGRESS','00000000-0000-0000-0000-000000000002');

  v := public.driver_dispatch_progress_atomic('complete','DRIVER-PROGRESS','00000000-0000-0000-0000-000000000002','2468');
  if v->>'error' <> 'upload_proof_of_delivery_first' then
    raise exception 'proof from another Driver was incorrectly accepted: %',v;
  end if;
  if (select status from public.customer_bookings where waybill='DRIVER-PROGRESS') <> 'in_transit' then
    raise exception 'booking completed without Driver-owned proof';
  end if;

  insert into public.proof_of_delivery(waybill,driver_user_id)
  values ('DRIVER-PROGRESS','00000000-0000-0000-0000-000000000002');

  v := public.driver_dispatch_progress_atomic('complete','DRIVER-PROGRESS','00000000-0000-0000-0000-000000000002','0000');
  if v->>'error' <> 'incorrect_recipient_pin' then
    raise exception 'incorrect PIN was not rejected: %',v;
  end if;
  if (select pin_attempts from public.customer_bookings where waybill='DRIVER-PROGRESS') <> 1 then
    raise exception 'incorrect PIN attempt was not recorded';
  end if;

  v := public.driver_dispatch_progress_atomic('complete','DRIVER-PROGRESS','00000000-0000-0000-0000-000000000002','2468');
  if v->>'completed' <> 'true' then raise exception 'verified completion failed: %',v; end if;
  if (select status from public.customer_bookings where waybill='DRIVER-PROGRESS') <> 'delivered' then
    raise exception 'booking did not reach delivered status';
  end if;
  if (select status from public.driver_route_stops where order_id='DRIVER-PROGRESS' and stop_type='dropoff') <> 'completed' then
    raise exception 'drop-off route stop was not completed';
  end if;
  if (select count(*) from public.proof_of_delivery where waybill='DRIVER-PROGRESS' and driver_user_id='00000000-0000-0000-0000-000000000002' and recipient_pin_verified_at is not null) <> 1 then
    raise exception 'Driver-owned proof was not PIN verified';
  end if;
end $$;

-- The staging exception must remain tied to the exact customer allowlist helper.
insert into public.customer_bookings(waybill,status,driver_user_id,payment_method,paid_at,owner_hash)
values ('STAGING-SCOPE','assigned','00000000-0000-0000-0000-000000000005','cash',null,'not-allowlisted');

do $$
begin
  begin
    perform public.driver_dispatch_progress_atomic('accept','STAGING-SCOPE','00000000-0000-0000-0000-000000000005');
    raise exception 'staging test Driver accepted a non-allowlisted customer booking';
  exception when check_violation then
    if sqlerrm <> 'staging_test_driver_customer_restricted' then raise; end if;
  end;
end $$;

-- Security contract: RPCs are invoker-security and not executable by client roles.
do $$
declare fn regprocedure;
begin
  foreach fn in array array[
    'public.lock_driver_dispatch_route(uuid)'::regprocedure,
    'public.accept_driver_delivery_offer(uuid,text,uuid)'::regprocedure,
    'public.dispatch_assign_booking_atomic(text,uuid,uuid)'::regprocedure,
    'public.reassign_failed_delivery_atomic(text,uuid,uuid,uuid,text)'::regprocedure,
    'public.driver_dispatch_progress_atomic(text,text,uuid,text,text)'::regprocedure
  ] loop
    if has_function_privilege('anon',fn,'EXECUTE') or has_function_privilege('authenticated',fn,'EXECUTE') then
      raise exception 'client role can execute protected dispatch RPC: %',fn;
    end if;
    if not has_function_privilege('service_role',fn,'EXECUTE') then
      raise exception 'service_role cannot execute dispatch RPC: %',fn;
    end if;
  end loop;
end $$;
