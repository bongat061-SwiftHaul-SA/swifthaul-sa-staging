create or replace function public.refresh_driver_online_eligibility(p_driver_user_id uuid)
returns boolean language plpgsql security definer set search_path=public
as $$
declare v public.driver_profiles%rowtype; today date:=timezone('Africa/Johannesburg',now())::date; ok boolean;
begin
 select * into v from public.driver_profiles where user_id=p_driver_user_id;
 if not found then return false; end if;
 if public.is_swifthaul_staging_test_driver(p_driver_user_id)
    and v.onboarding_status='pending_review' and v.verification_status in ('pending','pending_review') then
   update public.driver_profiles set can_go_online=false,is_online=false,availability_status='offline',updated_at=now()
   where user_id=p_driver_user_id;
   return false;
 end if;
 select v.onboarding_status='approved' and v.verification_status='approved'
   and v.criminal_background_clearance is true and v.license_expiry>=today
   and exists(select 1 from public.driver_documents d where d.driver_user_id=p_driver_user_id
     and d.document_type in ('drivers_licence','licence_front','licence_back')
     and d.verification_status='approved' and (d.expiry_date is null or d.expiry_date>=today))
   and exists(select 1 from public.driver_documents d where d.driver_user_id=p_driver_user_id
     and d.document_type in ('vehicle_document','enatis_certificate')
     and d.verification_status='approved' and (d.expiry_date is null or d.expiry_date>=today))
   and exists(select 1 from public.driver_documents d where d.driver_user_id=p_driver_user_id
     and d.document_type='vehicle_licence_disc'
     and d.verification_status='approved' and d.expiry_date is not null and d.expiry_date>=today)
   and (not coalesce(v.prdp_holder,false) or exists(select 1 from public.driver_documents d
     where d.driver_user_id=p_driver_user_id and d.document_type='prdp'
     and d.verification_status='approved' and d.expiry_date is not null and d.expiry_date>=today))
 into ok;
 update public.driver_profiles set can_go_online=coalesce(ok,false),
   is_online=case when coalesce(ok,false) then is_online else false end,
   availability_status=case when coalesce(ok,false) then availability_status else 'offline' end,updated_at=now()
 where user_id=p_driver_user_id;
 return coalesce(ok,false);
end; $$;

create or replace function public.staging_driver_test_job_eligible(p_driver_user_id uuid,p_customer_owner_hash text)
returns boolean language plpgsql security definer set search_path=public
as $$
declare v public.driver_profiles%rowtype; today date:=timezone('Africa/Johannesburg',now())::date;
begin
 if p_customer_owner_hash not in ('b83c79d6-bed3-4af3-bced-5357f3e66667','8ee9bb78-36f7-4fcd-939c-94948ec18a15')
   or not public.is_swifthaul_staging_test_driver(p_driver_user_id) then return false; end if;
 select * into v from public.driver_profiles where user_id=p_driver_user_id;
 if not found or v.onboarding_status<>'pending_review' or v.verification_status not in ('pending','pending_review')
   or v.license_expiry<today or v.criminal_background_clearance is not true
   or v.criminal_background_reviewed_by is null or v.criminal_background_reviewed_at is null then return false; end if;
 if not exists(select 1 from public.driver_documents d where d.driver_user_id=p_driver_user_id
   and d.document_type in ('drivers_licence','licence_front','licence_back')
   and d.verification_status in ('pending','approved') and d.storage_path is not null
   and (d.expiry_date is null or d.expiry_date>=today)) then return false; end if;
 if not exists(select 1 from public.driver_documents d where d.driver_user_id=p_driver_user_id
   and d.document_type in ('vehicle_document','enatis_certificate')
   and d.verification_status in ('pending','approved') and d.storage_path is not null
   and (d.expiry_date is null or d.expiry_date>=today)) then return false; end if;
 if not exists(select 1 from public.driver_documents d where d.driver_user_id=p_driver_user_id
   and d.document_type='vehicle_licence_disc' and d.verification_status in ('pending','approved')
   and d.storage_path is not null and d.expiry_date is not null and d.expiry_date>=today) then return false; end if;
 if coalesce(v.prdp_holder,false) and not exists(select 1 from public.driver_documents d
   where d.driver_user_id=p_driver_user_id and d.document_type='prdp'
   and d.verification_status in ('pending','approved') and d.storage_path is not null
   and d.expiry_date is not null and d.expiry_date>=today) then return false; end if;
 return true;
end; $$;
-- A staging test driver can accept only a booking owned by the dedicated test customer.
create or replace function public.accept_driver_delivery_offer(p_driver_user_id uuid,p_waybill text,p_offer_id uuid)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare
 v public.driver_profiles%rowtype;
 b public.customer_bookings%rowtype;
 o public.driver_delivery_offers%rowtype;
 active_count integer;
 capacity integer;
 seq integer;
begin
 select * into v from public.driver_profiles where user_id=p_driver_user_id for update;
 if not found or not v.is_online then raise exception 'driver_not_eligible'; end if;
 if not exists(select 1 from public.user_profiles where id=p_driver_user_id and role='driver' and account_status='active') then
  raise exception 'driver_account_not_active';
 end if;
 select * into o from public.driver_delivery_offers where id=p_offer_id and driver_user_id=p_driver_user_id for update;
 if not found or o.waybill<>p_waybill or o.status<>'offered' or o.expires_at<=now() then
  raise exception 'offer_expired_or_closed';
 end if;
 select * into b from public.customer_bookings where waybill=p_waybill for update;
 if not found or b.status<>'pending' or b.driver_user_id is not null or b.refunded_at is not null then
  raise exception 'delivery_no_longer_available';
 end if;
 if b.counter_offer_status='pending' then raise exception 'counter_offer_decision_required_before_acceptance'; end if;
 if b.payment_method<>'cash' and b.paid_at is null then raise exception 'payment_confirmation_required_before_acceptance'; end if;
 if public.is_swifthaul_staging_test_driver(p_driver_user_id)
    and not public.staging_driver_test_job_eligible(p_driver_user_id,b.owner_hash) then
  raise exception 'staging_test_driver_customer_restricted';
 end if;
 if not public.driver_can_accept_work(p_driver_user_id) then raise exception 'driver_not_eligible'; end if;
 select count(*)::integer into active_count from public.customer_bookings
  where driver_user_id=p_driver_user_id and status in ('assigned','accepted','picked_up','in_transit') and completed_at is null;
 select max_concurrent_orders into capacity from public.vehicle_classes where vehicle_type=case
  when lower(coalesce(v.vehicle_type,'')) like '%motor%' then 'motorbike'
  when lower(coalesce(v.vehicle_type,'')) like '%bakkie%' or lower(coalesce(v.vehicle_type,'')) like '%van%' or lower(coalesce(v.vehicle_type,'')) like '%panel%' then 'bakkie/panel van'
  when lower(coalesce(v.vehicle_type,'')) like '%truck%' or lower(coalesce(v.vehicle_type,'')) like '%ton%' then 'truck'
  else 'hatchback/sedan' end;
 if active_count>=coalesce(capacity,1) then raise exception 'driver_capacity_reached'; end if;
 if active_count>0 and not v.allow_stacked_orders then raise exception 'stacked_orders_disabled'; end if;
 update public.customer_bookings set driver_user_id=p_driver_user_id,assigned_driver=p_driver_user_id::text,status='assigned' where waybill=p_waybill;
 select coalesce(max(sequence_order),0)+1 into seq from public.driver_route_stops where driver_id=p_driver_user_id and status<>'completed';
 insert into public.driver_route_stops(driver_id,order_id,stop_type,sequence_order,address,lat,lng)
 values(p_driver_user_id,p_waybill,'pickup',seq,coalesce(b.pickup,''),b.pickup_latitude,b.pickup_longitude),
       (p_driver_user_id,p_waybill,'dropoff',seq+1,coalesce(b.dropoff,''),b.dropoff_latitude,b.dropoff_longitude)
 on conflict(order_id,stop_type) do nothing;
 update public.driver_delivery_offers set status='accepted',responded_at=now() where id=p_offer_id;
 update public.driver_delivery_offers set status='cancelled',responded_at=now()
  where waybill=p_waybill and status='offered' and id<>p_offer_id;
 return jsonb_build_object('accepted',true,'waybill',p_waybill,'active_order_count',active_count+1,'capacity',coalesce(capacity,1));
end; $$;
