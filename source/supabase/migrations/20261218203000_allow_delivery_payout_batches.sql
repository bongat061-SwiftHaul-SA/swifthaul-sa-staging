-- A single driver payout request may settle multiple completed deliveries.
-- Keep each delivery row separate for auditability while linking the rows to
-- one aggregated payout request / Paystack transfer.
alter table public.driver_delivery_payout_queue
  drop constraint if exists driver_delivery_payout_queue_request_unique;

create index if not exists driver_delivery_payout_queue_request_idx
  on public.driver_delivery_payout_queue (payout_request_id)
  where payout_request_id is not null;

comment on column public.driver_delivery_payout_queue.payout_request_id is
  'Shared payout batch request ID; multiple completed delivery rows may belong to one driver transfer.';
