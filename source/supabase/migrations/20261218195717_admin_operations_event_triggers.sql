create or replace function public.emit_admin_driver_payout_event()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_severity text; v_title text; v_message text;
begin
  if new.status not in ('queued','held','failed','reversed','paid') then return new; end if;
  if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
  v_severity := case when new.status in ('failed','reversed') then 'critical' when new.status in ('held','queued') then 'attention' else 'info' end;
  v_title := case new.status when 'failed' then 'Driver delivery payout failed' when 'reversed' then 'Driver delivery payout reversed' when 'held' then 'Driver delivery payout on hold' when 'queued' then 'Driver delivery payout queued' else 'Driver delivery payout confirmed' end;
  v_message := 'Delivery payout for waybill '||new.waybill||' is now '||new.status||'. Review the payout record and transfer confirmation before taking further action.';
  insert into public.admin_operations_events(event_key,category,severity,source,title,message,related_waybill,payload)
  values('driver-payout:'||new.id::text||':'||new.status,'payments',v_severity,'driver-delivery-payout',v_title,v_message,new.waybill,
    jsonb_build_object('queue_id',new.id,'driver_user_id',new.driver_user_id,'amount_cents',new.amount_cents,'currency',new.currency,'status',new.status,'payout_request_id',new.payout_request_id))
  on conflict(event_key) do nothing;
  return new;
end $$;
revoke all on function public.emit_admin_driver_payout_event() from public,anon,authenticated;
drop trigger if exists admin_driver_payout_event on public.driver_delivery_payout_queue;
create trigger admin_driver_payout_event after insert or update of status on public.driver_delivery_payout_queue for each row execute function public.emit_admin_driver_payout_event();

create or replace function public.emit_admin_cash_deposit_event()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_severity text; v_title text; v_message text;
begin
  if new.status not in ('proof_submitted','reconciled','rejected','expired') then return new; end if;
  if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
  v_severity := case when new.status in ('proof_submitted','rejected','expired') then 'attention' else 'info' end;
  v_title := case new.status when 'proof_submitted' then 'Driver cash deposit proof submitted' when 'rejected' then 'Driver cash deposit rejected' when 'expired' then 'Driver cash deposit expired' else 'Driver cash deposit reconciled' end;
  v_message := case new.status
    when 'proof_submitted' then 'A Driver submitted cash deposit proof. Match the exact amount and reference against the company bank statement before reconciling.'
    when 'rejected' then 'A Driver cash deposit was rejected. Review the reason and outstanding cash liability.'
    when 'expired' then 'A Driver cash deposit instruction expired without reconciliation. Review the outstanding cash liability.'
    else 'A Driver cash deposit was reconciled against the company bank record. The cash-clearing ledger remains the source of truth.' end;
  insert into public.admin_operations_events(event_key,category,severity,source,title,message,payload)
  values('driver-cash-deposit:'||new.id::text||':'||new.status,'payments',v_severity,'driver-cash-reconciliation',v_title,v_message,
    jsonb_build_object('deposit_id',new.id,'driver_user_id',new.driver_user_id,'amount_cents',new.amount_cents,'reference',new.reference,'status',new.status))
  on conflict(event_key) do nothing;
  return new;
end $$;
revoke all on function public.emit_admin_cash_deposit_event() from public,anon,authenticated;
drop trigger if exists admin_cash_deposit_event on public.driver_cash_deposits;
create trigger admin_cash_deposit_event after insert or update of status on public.driver_cash_deposits for each row execute function public.emit_admin_cash_deposit_event();

create or replace function public.emit_admin_dispatch_offer_event()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_severity text; v_title text; v_message text;
begin
  if new.status not in ('accepted','declined','expired','cancelled') then return new; end if;
  if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
  v_severity := case when new.status='accepted' then 'info' else 'attention' end;
  v_title := case new.status when 'accepted' then 'Driver accepted delivery offer' when 'declined' then 'Driver declined delivery offer' when 'expired' then 'Driver delivery offer expired' else 'Driver delivery offer cancelled' end;
  v_message := 'Dispatch offer for waybill '||new.waybill||' is now '||new.status||'.';
  insert into public.admin_operations_events(event_key,category,severity,source,title,message,related_waybill,payload)
  values('dispatch-offer:'||new.id::text||':'||new.status,'dispatch',v_severity,'multi-delivery-dispatch',v_title,v_message,new.waybill,
    jsonb_build_object('offer_id',new.id,'driver_user_id',new.driver_user_id,'priority_tier',new.priority_tier,'status',new.status,'expires_at',new.expires_at,'responded_at',new.responded_at))
  on conflict(event_key) do nothing;
  return new;
end $$;
revoke all on function public.emit_admin_dispatch_offer_event() from public,anon,authenticated;
drop trigger if exists admin_dispatch_offer_event on public.driver_delivery_offers;
create trigger admin_dispatch_offer_event after insert or update of status on public.driver_delivery_offers for each row execute function public.emit_admin_dispatch_offer_event();

create or replace function public.emit_admin_support_escalation_event()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.status<>'human' then return new; end if;
  if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
  insert into public.admin_operations_events(event_key,category,severity,source,title,message,payload)
  values('support-escalation:'||new.id::text,'support','attention','support-inbox','Support conversation needs a human agent',
    'A SwiftHaul support conversation has been escalated from AI to the human support queue.',
    jsonb_build_object('conversation_id',new.id,'assigned_agent',new.assigned_agent,'status',new.status))
  on conflict(event_key) do nothing;
  return new;
end $$;
revoke all on function public.emit_admin_support_escalation_event() from public,anon,authenticated;
drop trigger if exists admin_support_escalation_event on public.support_conversations;
create trigger admin_support_escalation_event after insert or update of status on public.support_conversations for each row execute function public.emit_admin_support_escalation_event();
