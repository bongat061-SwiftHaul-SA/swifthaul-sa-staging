drop trigger if exists admin_delivery_payout_queue_event on public.driver_delivery_payout_queue;
drop function if exists public.emit_admin_delivery_payout_queue_event();
