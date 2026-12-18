-- Legacy public tracking feed is not used by the current tracking page.
-- Current live GPS is served by the authenticated driver-location Edge Function.
-- Keep the legacy table backend-only; its terminal-status cleanup trigger remains.
drop policy if exists "public active tracking location read" on public.public_tracking_locations;
revoke select on table public.public_tracking_locations from anon, authenticated, public;
grant all privileges on table public.public_tracking_locations to service_role;
