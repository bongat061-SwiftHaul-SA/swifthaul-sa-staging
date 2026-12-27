-- Permit support-category push notifications to be persisted in the
-- Company Admin in-app inbox.
ALTER TABLE public.user_notifications
  DROP CONSTRAINT IF EXISTS user_notifications_category_check;

ALTER TABLE public.user_notifications
  ADD CONSTRAINT user_notifications_category_check
  CHECK (category = ANY (ARRAY[
    'booking'::text,
    'dispatch'::text,
    'delivery'::text,
    'payments'::text,
    'account'::text,
    'verification'::text,
    'operations'::text,
    'support'::text,
    'system'::text
  ]));
