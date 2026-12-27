const fs = require("node:fs");
const migration = fs.readFileSync("source/supabase/migrations/20261227010000_native_fcm_notification_event_producers.sql", "utf8");
const tokens = fs.readFileSync("source/supabase/functions/native-push-tokens/index.ts", "utf8");
const dispatch = fs.readFileSync("source/supabase/functions/native-fcm-dispatch/index.ts", "utf8");

for (const required of [
  "customer_booking_created_inbox",
  "customer_booking_paid_inbox",
  "delivery_status_event_inbox",
  "driver_profile_status_inbox",
  "driver_payout_success_inbox",
  "'za.co.swifthaul.customer'",
  "'za.co.swifthaul.driver'",
  "'za.co.swifthaul.company'",
  "v_category := 'booking'",
  "new.paid_at is not null",
  "new.new_status = 'assigned'",
  "new.new_status = 'accepted'",
  "new.new_status = 'picked_up'",
  "new.new_status = 'in_transit'",
  "new.new_status = 'delivered'",
  "new.new_status = 'failed'",
  "new.new_status = 'cancelled'",
  "new.status <> 'success'",
  "company-booking:",
  "p.role in ('admin', 'dispatcher', 'company_admin')",
  "p.account_status = 'active'",
]) {
  if (!migration.includes(required)) throw new Error("Missing native FCM event producer coverage: " + required);
}
if (!tokens.includes('roles: ["admin", "dispatcher", "company_admin"]')) {
  throw new Error("Company app token registration must include active dispatchers.");
}
if (!dispatch.includes('roles: ["admin", "dispatcher", "company_admin"]')) {
  throw new Error("Company app FCM delivery must include active dispatchers.");
}
console.log("Native FCM event coverage static checks passed.");
