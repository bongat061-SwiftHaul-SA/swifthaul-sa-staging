CREATE INDEX IF NOT EXISTS customer_bookings_pickup_approach_driver_user_id_idx
  ON public.customer_bookings (pickup_approach_driver_user_id)
  WHERE pickup_approach_driver_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS delivery_quotes_pickup_approach_driver_user_id_idx
  ON public.delivery_quotes (pickup_approach_driver_user_id)
  WHERE pickup_approach_driver_user_id IS NOT NULL;
