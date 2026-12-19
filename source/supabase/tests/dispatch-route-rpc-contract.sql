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
insert into public.customer_bookings(waybill,status,payment_method,paid_at,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude)
values ('OFFER-ACCEPT','pending','card',now(),-26.20,28.04,-26.19,28.03);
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
insert into public.customer_bookings(waybill,status,payment_method,paid_at,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude)
values ('ADMIN-ASSIGN','pending','card',now(),-26.21,28.05,-26.22,28.06),
       ('ADMIN-UNPAID','pending','card',null,-26.23,28.07,-26.24,28.08);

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

-- Stacked acceptance requires a fresh, single-use Google Routes proof and an unchanged snapshot.
update public.vehicle_classes set max_concurrent_orders=2 where vehicle_type='motorbike';
insert into public.customer_bookings(waybill,status,payment_method,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude)
values ('STACK-ACCEPT','pending','cash',-26.18,28.02,-26.17,28.01);
insert into public.driver_delivery_offers(id,waybill,driver_user_id,status,expires_at)
values ('10000000-0000-0000-0000-000000000003','STACK-ACCEPT','00000000-0000-0000-0000-000000000002','offered',now()+interval '10 minutes');
insert into public.driver_online_locations(driver_user_id,latitude,longitude,accuracy_m,updated_at)
values ('00000000-0000-0000-0000-000000000002',-26.20,28.04,10,now());

insert into public.driver_vehicle_capacity_profiles(
  driver_user_id,vehicle_registration,vehicle_make,vehicle_model,vehicle_year,
  gvm_kg,tare_kg,payload_capacity_kg,usable_cargo_length_cm,usable_cargo_width_cm,usable_cargo_height_cm,
  measurement_method,evidence_storage_path,verification_status,reviewed_by,reviewed_at
) values (
  '00000000-0000-0000-0000-000000000002','TEST-123','Toyota','Hilux',2022,
  3500,2000,1200,180,150,90,'manual_tape',
  '00000000-0000-0000-0000-000000000002/vehicle/plate.jpg','approved',
  '00000000-0000-0000-0000-000000000001',now()
);
insert into public.driver_cargo_measurements(
  driver_user_id,waybill,measured_weight_kg,length_cm,width_cm,height_cm,
  measurement_method,confidence,evidence_storage_paths,driver_confirmed,review_status,reviewed_by,reviewed_at
) values
 ('00000000-0000-0000-0000-000000000002','OFFER-ACCEPT',400,80,60,40,'manual_tape','high',
  array['00000000-0000-0000-0000-000000000002/parcels/OFFER-ACCEPT/parcel.jpg'],true,'approved',
  '00000000-0000-0000-0000-000000000001',now()),
 ('00000000-0000-0000-0000-000000000002','STACK-ACCEPT',500,90,70,50,'camera_reference','medium',
  array['00000000-0000-0000-0000-000000000002/parcels/STACK-ACCEPT/parcel.jpg'],true,'approved',
  '00000000-0000-0000-0000-000000000001',now());
insert into public.driver_cargo_load_verifications(
  driver_user_id,candidate_waybill,included_waybills,vehicle_payload_capacity_kg,
  combined_measured_weight_kg,physical_space_confirmed,loaded_cargo_photo_path,
  verification_status,reviewed_by,reviewed_at
) values (
  '00000000-0000-0000-0000-000000000002','STACK-ACCEPT',
  array['OFFER-ACCEPT','STACK-ACCEPT'],1200,900,true,
  '00000000-0000-0000-0000-000000000002/loads/combined.jpg',
  'approved','00000000-0000-0000-0000-000000000001',now()
);

do $
declare
  v jsonb;
  v_snapshot jsonb;
  v_proof uuid;
  v_cargo_verification uuid;
  v_rejected boolean := false;
  v_location public.driver_online_locations%rowtype;
begin
  begin
    perform public.accept_driver_delivery_offer_with_route_proof(
      '00000000-0000-0000-0000-000000000002','STACK-ACCEPT',
      '10000000-0000-0000-0000-000000000003',null
    );
  exception when others then
    if sqlerrm='route_verification_required' then v_rejected:=true; else raise; end if;
  end;
  if not v_rejected then raise exception 'stacked delivery was accepted without route proof'; end if;

  select * into v_location from public.driver_online_locations
  where driver_user_id='00000000-0000-0000-0000-000000000002';
  select jsonb_build_object(
    'locationUpdatedAt',v_location.updated_at::text,
    'locationUpdatedAtEpochMs',floor(extract(epoch from v_location.updated_at)*1000)::bigint,
    'locationAccuracyMeters',v_location.accuracy_m,
    'driverLocation',jsonb_build_object('latitude',v_location.latitude,'longitude',v_location.longitude),
    'orderedStops',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',s.id,'order_id',s.order_id,'stop_type',s.stop_type,
        'sequence_order',s.sequence_order,'status',s.status,'lat',s.lat,'lng',s.lng
      ) order by s.sequence_order),'[]'::jsonb)
      from public.driver_route_stops s
      where s.driver_id='00000000-0000-0000-0000-000000000002' and s.status<>'completed'
    ),
    'newBooking',jsonb_build_object(
      'waybill','STACK-ACCEPT','pickup_latitude',-26.18,'pickup_longitude',28.02,
      'dropoff_latitude',-26.17,'dropoff_longitude',28.01
    )
  ) into v_snapshot;

  select id into v_cargo_verification from public.driver_cargo_load_verifications
  where driver_user_id='00000000-0000-0000-0000-000000000002' and candidate_waybill='STACK-ACCEPT';

  insert into public.driver_route_verifications(
    driver_user_id,offer_id,waybill,provider,decision,cargo_capacity_verified,cargo_verification_id,reason,route_snapshot,
    baseline_distance_meters,baseline_duration_seconds,candidate_distance_meters,candidate_duration_seconds,
    extra_route_meters,extra_route_seconds,max_extra_route_meters,max_extra_route_seconds,checked_at,expires_at
  ) values (
    '00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003',
    'STACK-ACCEPT','google_routes','approved',true,v_cargo_verification,'detour_within_limits',v_snapshot,
    10000,600,11000,700,1000,100,5000,300,now(),now()+interval '45 seconds'
  ) returning id into v_proof;

  v_rejected := false;
  begin
    perform public.accept_driver_delivery_offer_with_route_proof(
      '00000000-0000-0000-0000-000000000002','STACK-ACCEPT',
      '10000000-0000-0000-0000-000000000003',v_proof
    );
  exception when others then
    if sqlerrm='stacked_delivery_temporarily_disabled_until_combined_cargo_validation' then
      v_rejected:=true;
    else
      raise;
    end if;
  end;
  if not v_rejected then raise exception 'route-only proof bypassed combined cargo validation'; end if;
  v := public.accept_driver_delivery_offer_with_route_proof(
    '00000000-0000-0000-0000-000000000002','STACK-ACCEPT',
    '10000000-0000-0000-0000-000000000003',v_proof,v_cargo_verification
  );
  if v->>'accepted'<>'true' or v->>'route_verification_consumed'<>'true' then
    raise exception 'valid route proof did not authorize stacked acceptance: %',v;
  end if;
  if (select consumed_at from public.driver_route_verifications where id=v_proof) is null then
    raise exception 'route proof was not consumed atomically';
  end if;
  if (select consumed_at from public.driver_cargo_load_verifications where id=v_cargo_verification) is null then
    raise exception 'approved cargo verification was not consumed atomically';
  end if;
  if (select status from public.customer_bookings where waybill='STACK-ACCEPT')<>'assigned' then
    raise exception 'stacked booking was not assigned';
  end if;
end $$;

-- A GPS update after verification invalidates the proof before assignment.
insert into public.customer_bookings(waybill,status,payment_method,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude)
values ('STACK-STALE','pending','cash',-26.15,28.03,-26.14,28.02);
insert into public.driver_delivery_offers(id,waybill,driver_user_id,status,expires_at)
values ('10000000-0000-0000-0000-000000000004','STACK-STALE','00000000-0000-0000-0000-000000000003','offered',now()+interval '10 minutes');
insert into public.driver_online_locations(driver_user_id,latitude,longitude,accuracy_m,updated_at)
values ('00000000-0000-0000-0000-000000000003',-26.21,28.05,8,now())
on conflict(driver_user_id) do update set latitude=excluded.latitude,longitude=excluded.longitude,accuracy_m=excluded.accuracy_m,updated_at=excluded.updated_at;

do $$
declare
  v_snapshot jsonb;
  v_proof uuid;
  v_location public.driver_online_locations%rowtype;
  v_rejected boolean := false;
begin
  select * into v_location from public.driver_online_locations
  where driver_user_id='00000000-0000-0000-0000-000000000003';
  select jsonb_build_object(
    'locationUpdatedAt',v_location.updated_at::text,
    'locationUpdatedAtEpochMs',floor(extract(epoch from v_location.updated_at)*1000)::bigint,
    'locationAccuracyMeters',v_location.accuracy_m,
    'driverLocation',jsonb_build_object('latitude',v_location.latitude,'longitude',v_location.longitude),
    'orderedStops',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',s.id,'order_id',s.order_id,'stop_type',s.stop_type,
        'sequence_order',s.sequence_order,'status',s.status,'lat',s.lat,'lng',s.lng
      ) order by s.sequence_order),'[]'::jsonb)
      from public.driver_route_stops s
      where s.driver_id='00000000-0000-0000-0000-000000000003' and s.status<>'completed'
    ),
    'newBooking',jsonb_build_object(
      'waybill','STACK-STALE','pickup_latitude',-26.15,'pickup_longitude',28.03,
      'dropoff_latitude',-26.14,'dropoff_longitude',28.02
    )
  ) into v_snapshot;
  insert into public.driver_route_verifications(
    driver_user_id,offer_id,waybill,provider,decision,cargo_capacity_verified,reason,route_snapshot,
    baseline_distance_meters,baseline_duration_seconds,candidate_distance_meters,candidate_duration_seconds,
    extra_route_meters,extra_route_seconds,max_extra_route_meters,max_extra_route_seconds,checked_at,expires_at
  ) values (
    '00000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004',
    'STACK-STALE','google_routes','approved',true,'detour_within_limits',v_snapshot,
    10000,600,11000,700,1000,100,5000,300,now(),now()+interval '45 seconds'
  ) returning id into v_proof;
  update public.driver_online_locations set latitude=latitude+0.0001
  where driver_user_id='00000000-0000-0000-0000-000000000003';
  begin
    perform public.accept_driver_delivery_offer_with_route_proof(
      '00000000-0000-0000-0000-000000000003','STACK-STALE',
      '10000000-0000-0000-0000-000000000004',v_proof
    );
  exception when others then
    if sqlerrm='driver_location_changed_since_route_check' then v_rejected:=true; else raise; end if;
  end;
  if not v_rejected then raise exception 'stale route proof was not rejected'; end if;
  if (select status from public.customer_bookings where waybill='STACK-STALE')<>'pending' then
    raise exception 'stale route proof changed the booking';
  end if;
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
    'public.accept_driver_delivery_offer_with_route_proof(uuid,text,uuid,uuid)'::regprocedure,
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
  if has_table_privilege('anon','public.driver_route_verifications','SELECT')
     or has_table_privilege('authenticated','public.driver_route_verifications','SELECT') then
    raise exception 'client role can read private route-verification proofs';
  end if;
  if not has_table_privilege('service_role','public.driver_route_verifications','INSERT')
     or not has_table_privilege('service_role','public.driver_route_verifications','SELECT')
     or not has_table_privilege('service_role','public.driver_route_verifications','UPDATE') then
    raise exception 'service_role cannot manage route-verification proofs';
  end if;
end $$;


-- Driver cargo capacity and measurement schema: enforce physical payload bounds and private records.
insert into public.driver_vehicle_capacity_profiles(
  driver_user_id,vehicle_registration,vehicle_make,vehicle_model,vehicle_year,
  gvm_kg,tare_kg,payload_capacity_kg,usable_cargo_length_cm,usable_cargo_width_cm,usable_cargo_height_cm,
  measurement_method,evidence_storage_path
) values (
  '00000000-0000-0000-0000-000000000002','TEST-123','Toyota','Hilux',2022,
  3500,2000,1200,180,150,90,'manual_tape','00000000-0000-0000-0000-000000000002/vehicle/plate.jpg'
);

do $$
begin
  begin
    insert into public.driver_vehicle_capacity_profiles(
      driver_user_id,vehicle_registration,vehicle_make,vehicle_model,vehicle_year,
      gvm_kg,tare_kg,payload_capacity_kg,usable_cargo_length_cm,usable_cargo_width_cm,usable_cargo_height_cm,
      measurement_method,evidence_storage_path
    ) values (
      '00000000-0000-0000-0000-000000000003','TEST-456','Ford','Ranger',2021,
      3500,2000,1600,180,150,90,'manual_tape','00000000-0000-0000-0000-000000000003/vehicle/plate.jpg'
    );
    raise exception 'payload above GVM minus tare was accepted';
  exception when check_violation then
    if sqlerrm not like '%driver_vehicle_payload_limit%' then raise; end if;
  end;
end $$;

insert into public.driver_cargo_measurements(
  driver_user_id,waybill,measured_weight_kg,length_cm,width_cm,height_cm,
  measurement_method,confidence,evidence_storage_paths,driver_confirmed
) values
 ('00000000-0000-0000-0000-000000000002','OFFER-ACCEPT',400,80,60,40,'manual_tape','high',
  array['00000000-0000-0000-0000-000000000002/parcels/OFFER-ACCEPT/parcel.jpg'],true),
 ('00000000-0000-0000-0000-000000000002','STACK-ACCEPT',500,90,70,50,'camera_reference','medium',
  array['00000000-0000-0000-0000-000000000002/parcels/STACK-ACCEPT/parcel.jpg'],true);

insert into public.driver_cargo_load_verifications(
  driver_user_id,candidate_waybill,included_waybills,vehicle_payload_capacity_kg,
  combined_measured_weight_kg,physical_space_confirmed,loaded_cargo_photo_path
) values (
  '00000000-0000-0000-0000-000000000002','STACK-ACCEPT',
  array['OFFER-ACCEPT','STACK-ACCEPT'],1200,900,true,
  '00000000-0000-0000-0000-000000000002/loads/combined.jpg'
);

do $$
begin
  if not (select verification_status='pending' from public.driver_vehicle_capacity_profiles
          where driver_user_id='00000000-0000-0000-0000-000000000002') then
    raise exception 'vehicle capacity did not default to pending review';
  end if;
  if (select count(*) from public.driver_cargo_measurements
      where driver_user_id='00000000-0000-0000-0000-000000000002' and driver_confirmed) <> 2 then
    raise exception 'Driver parcel confirmations were not stored';
  end if;
  if not (select physical_space_confirmed from public.driver_cargo_load_verifications
          where candidate_waybill='STACK-ACCEPT') then
    raise exception 'combined-load physical-space confirmation was not stored';
  end if;
  if (select count(*) from public.admin_operations_events where category='cargo'
      and source='driver-vehicle-capacity') <> 1 then
    raise exception 'vehicle capacity submission did not create an Admin event';
  end if;
  if (select count(*) from public.admin_operations_events where category='cargo'
      and source='driver-cargo-measurement') <> 2 then
    raise exception 'parcel measurement submissions did not create Admin events';
  end if;
  if (select count(*) from public.admin_operations_events where category='cargo'
      and source='driver-combined-load') <> 1 then
    raise exception 'combined load submission did not create an Admin event';
  end if;
  if has_table_privilege('anon','public.driver_vehicle_capacity_profiles','SELECT')
     or has_table_privilege('authenticated','public.driver_vehicle_capacity_profiles','SELECT')
     or has_table_privilege('anon','public.driver_cargo_measurements','SELECT')
     or has_table_privilege('authenticated','public.driver_cargo_measurements','SELECT')
     or has_table_privilege('anon','public.driver_cargo_load_verifications','SELECT')
     or has_table_privilege('authenticated','public.driver_cargo_load_verifications','SELECT') then
    raise exception 'client role can directly read private cargo verification records';
  end if;
  if not has_table_privilege('service_role','public.driver_vehicle_capacity_profiles','INSERT')
     or not has_table_privilege('service_role','public.driver_cargo_measurements','UPDATE')
     or not has_table_privilege('service_role','public.driver_cargo_load_verifications','SELECT') then
    raise exception 'service_role lacks cargo verification access';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.driver_vehicle_capacity_profiles'::regclass)
     or not (select relrowsecurity from pg_class where oid='public.driver_cargo_measurements'::regclass)
     or not (select relrowsecurity from pg_class where oid='public.driver_cargo_load_verifications'::regclass)
     or not (select relrowsecurity from pg_class where oid='storage.objects'::regclass) then
    raise exception 'cargo records or evidence storage do not have RLS enabled';
  end if;
end $$;
