-- These RLS-enabled tables have no policies. Remove broad client grants,
-- including TRUNCATE (which is not constrained by row-level security).
revoke all privileges on table public.customer_booking_terms_acceptances from anon, authenticated;
revoke all privileges on table public.driver_document_upload_batches from anon, authenticated;
