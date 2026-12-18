CREATE INDEX IF NOT EXISTS driver_upload_tickets_driver_user_id_idx
  ON public.driver_upload_tickets (driver_user_id);

CREATE INDEX IF NOT EXISTS paystack_driver_payout_records_driver_user_id_idx
  ON public.paystack_driver_payout_records (driver_user_id);

CREATE INDEX IF NOT EXISTS document_access_logs_document_id_idx
  ON public.document_access_logs (document_id);

CREATE INDEX IF NOT EXISTS driver_verification_audit_document_id_idx
  ON public.driver_verification_audit (document_id);
