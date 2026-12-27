const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const fn = fs.readFileSync(path.join(root, "supabase/functions/native-fcm-dispatch/index.ts"), "utf8");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/20261226230000_native_fcm_dispatch.sql"), "utf8");
const config = fs.readFileSync(path.join(root, "supabase/config.toml"), "utf8");

for (const required of [
  "verify_swifthaul_user_notification_signature",
  "Object.hasOwn(apps, notice.app_id)",
  "FIREBASE_SERVICE_ACCOUNT_JSON",
  "https://www.googleapis.com/auth/firebase.messaging",
  "https://fcm.googleapis.com/v1/projects/swifthaul-sa/messages:send",
  'errorCode === "UNREGISTERED"',
]) {
  if (!fn.includes(required)) throw new Error(`Missing native FCM dispatch behavior: ${required}`);
}
for (const packageName of ["za.co.swifthaul.customer", "za.co.swifthaul.driver", "za.co.swifthaul.company"]) {
  if (!fn.includes(packageName)) throw new Error(`Missing FCM app mapping: ${packageName}`);
}
for (const required of [
  "swifthaul_user_notification_hmac",
  "verify_swifthaul_user_notification_signature",
  "dispatch_native_fcm_for_user_notification",
  "after insert on public.user_notifications",
  "x-swifthaul-signature",
]) {
  if (!migration.includes(required)) throw new Error(`Missing trusted dispatch guard: ${required}`);
}
if (migration.includes("swifthaul_ops_publishable_key") || migration.includes("v_apikey")) throw new Error("Signed FCM webhook must not depend on an unrelated publishable-key Vault secret.");
if (!/\[functions\.native-fcm-dispatch\]\s*\nverify_jwt = false/.test(config)) {
  throw new Error("The webhook endpoint must disable gateway JWT verification and enforce its HMAC itself.");
}
if (/-----BEGIN PRIVATE KEY-----\\s+MII[A-Za-z0-9+/=]{20}/.test(fn)) throw new Error("Never commit Firebase private key material.");
console.log("Native FCM server dispatch static checks passed.");
