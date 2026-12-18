-- Add covering indexes for frequently joined cash-clearing and payout audit foreign keys.
CREATE INDEX IF NOT EXISTS driver_cash_clearing_deposit_id_idx
  ON public.driver_cash_clearing_ledger (deposit_id);
CREATE INDEX IF NOT EXISTS driver_cash_clearing_receipt_id_idx
  ON public.driver_cash_clearing_ledger (cash_receipt_id);
CREATE INDEX IF NOT EXISTS driver_cash_receipts_driver_user_id_idx
  ON public.driver_cash_receipts (driver_user_id);
CREATE INDEX IF NOT EXISTS paystack_driver_payout_records_initiated_by_idx
  ON public.paystack_driver_payout_records (initiated_by);
CREATE INDEX IF NOT EXISTS paystack_refund_records_initiated_by_idx
  ON public.paystack_refund_records (initiated_by);
