-- Persist the validated Paystack checkout URL so drivers can safely resume
-- the same pending Premium attempt after an interrupted app/browser session.
alter table public.driver_memberships
  add column if not exists provider_checkout_url text;

-- Existing rows remain untouched; URLs are populated only by the checkout
-- function after validating HTTPS and checkout.paystack.com.
