alter table public.driver_delivery_offers
  add column if not exists capacity_confirmed_at timestamptz,
  add column if not exists deferred_until_waybill text references public.customer_bookings(waybill) on delete set null,
  add column if not exists deferred_at timestamptz;
alter table public.driver_delivery_offers drop constraint if exists driver_delivery_offers_status_check;
alter table public.driver_delivery_offers add constraint driver_delivery_offers_status_check
  check (status = any (array['offered','accepted','declined','expired','cancelled','deferred']));
create index if not exists driver_delivery_offers_deferred_driver_idx
  on public.driver_delivery_offers(driver_user_id,deferred_until_waybill) where status='deferred';

create or replace function public.emit_admin_dispatch_offer_event()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_severity text; v_title text; v_message text;
begin
  if new.status not in ('accepted','declined','expired','cancelled','deferred') then return new; end if;
  if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
  v_severity := case when new.status='accepted' then 'info' when new.status='deferred' then 'info' else 'attention' end;
  v_title := case new.status
    when 'accepted' then 'Driver accepted delivery offer'
    when 'declined' then 'Driver declined delivery offer'
    when 'expired' then 'Driver delivery offer expired'
    when 'deferred' then 'Driver deferred delivery offer'
    else 'Driver delivery offer cancelled' end;
  v_message := case when new.status='deferred'
    then 'Driver asked to be offered waybill '||new.waybill||' after completing active delivery '||coalesce(new.deferred_until_waybill,'')||'.'
    else 'Dispatch offer for waybill '||new.waybill||' is now '||new.status||'.' end;
  insert into public.admin_operations_events(event_key,category,severity,source,title,message,related_waybill,payload)
  values('dispatch-offer:'||new.id::text||':'||new.status,'dispatch',v_severity,'multi-delivery-dispatch',v_title,v_message,new.waybill,
    jsonb_build_object('offer_id',new.id,'driver_user_id',new.driver_user_id,'priority_tier',new.priority_tier,'status',new.status,'expires_at',new.expires_at,'responded_at',new.responded_at,'deferred_until_waybill',new.deferred_until_waybill,'capacity_confirmed_at',new.capacity_confirmed_at))
  on conflict(event_key) do nothing;
  return new;
end $$;
