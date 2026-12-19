insert into public.admin_automation_settings(setting_key,enabled,label,description)
values('automation_weekly_digest',false,'Weekly operations digest','Create a Monday morning summary of bookings, completed and failed deliveries, unresolved exceptions, cash liabilities and payout holds.')
on conflict(setting_key) do nothing;

create or replace function public.generate_weekly_admin_operations_digest()
returns void language plpgsql security definer set search_path=''
as $function$
declare
 v_enabled boolean;
 v_start date:=date_trunc('week',timezone('Africa/Johannesburg',now()))::date-7;
 v_end date:=date_trunc('week',timezone('Africa/Johannesburg',now()))::date;
 v_created bigint:=0;v_completed bigint:=0;v_failed bigint:=0;v_open_critical bigint:=0;v_open_attention bigint:=0;
 v_cash_drivers bigint:=0;v_cash_cents bigint:=0;v_payout_held bigint:=0;v_payout_failed bigint:=0;v_message text;
begin
 select enabled into v_enabled from public.admin_automation_settings where setting_key='automation_weekly_digest';
 if coalesce(v_enabled,false) is not true then return; end if;
 select count(*) into v_created from public.customer_bookings where created_at >= (v_start::timestamp at time zone 'Africa/Johannesburg') and created_at < (v_end::timestamp at time zone 'Africa/Johannesburg');
 select count(*) into v_completed from public.customer_bookings where status='delivered' and completed_at >= (v_start::timestamp at time zone 'Africa/Johannesburg') and completed_at < (v_end::timestamp at time zone 'Africa/Johannesburg') and refunded_at is null;
 select count(*) into v_failed from public.customer_bookings where status='failed' and completed_at >= (v_start::timestamp at time zone 'Africa/Johannesburg') and completed_at < (v_end::timestamp at time zone 'Africa/Johannesburg');
 select count(*) filter(where severity='critical'),count(*) filter(where severity='attention') into v_open_critical,v_open_attention from public.admin_operations_events where status<>'resolved';
 select count(*),coalesce(sum(balance),0)::bigint into v_cash_drivers,v_cash_cents from (select driver_user_id,sum(amount_cents)::bigint as balance from public.driver_cash_clearing_ledger group by driver_user_id having sum(amount_cents)>0) cash;
 select count(*) filter(where status='held'),count(*) filter(where status in ('failed','reversed')) into v_payout_held,v_payout_failed from public.driver_delivery_payout_queue where queued_at >= (v_start::timestamp at time zone 'Africa/Johannesburg') and queued_at < (v_end::timestamp at time zone 'Africa/Johannesburg');
 v_message:=format('Week %s to %s (SAST): %s new bookings; %s verified completed deliveries; %s failed deliveries; %s unresolved critical and %s attention events; %s Drivers have outstanding cash liabilities totalling R%s; %s payout batches held and %s failed or reversed.',v_start,v_end-1,v_created,v_completed,v_failed,v_open_critical,v_open_attention,v_cash_drivers,to_char(v_cash_cents/100.0,'FM999999990.00'),v_payout_held,v_payout_failed);
 insert into public.admin_operations_events(event_key,category,severity,source,title,message,payload)
 values('weekly-operations-digest:'||v_start::text,'system','info','weekly-operations-digest','Weekly SwiftHaul operations digest',v_message,
 jsonb_build_object('week_start',v_start,'week_end_exclusive',v_end,'bookings_created',v_created,'completed_deliveries',v_completed,'failed_deliveries',v_failed,'unresolved_critical',v_open_critical,'unresolved_attention',v_open_attention,'cash_liability_driver_count',v_cash_drivers,'cash_liability_cents',v_cash_cents,'payout_held',v_payout_held,'payout_failed_or_reversed',v_payout_failed))
 on conflict(event_key) do nothing;
end
$function$;
revoke all on function public.generate_weekly_admin_operations_digest() from public,anon,authenticated;
grant execute on function public.generate_weekly_admin_operations_digest() to service_role;
do $block$ declare v_job bigint; begin select jobid into v_job from cron.job where jobname='weekly-operations-digest-monday-0600-sast' limit 1; if v_job is not null then perform cron.unschedule(v_job); end if; perform cron.schedule('weekly-operations-digest-monday-0600-sast','0 4 * * 1','select public.generate_weekly_admin_operations_digest();'); end $block$;
