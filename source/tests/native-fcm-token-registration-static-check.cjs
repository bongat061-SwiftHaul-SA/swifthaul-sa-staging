const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/20261226220000_native_fcm_tokens.sql"), "utf8");
const fn = fs.readFileSync(path.join(root, "supabase/functions/native-push-tokens/index.ts"), "utf8");

for (const packageName of ["za.co.swifthaul.customer", "za.co.swifthaul.driver", "za.co.swifthaul.company"]) {
  if (!migration.includes(packageName) || !fn.includes(packageName)) throw new Error(`Missing Android package mapping: ${packageName}`);
}
for (const role of ['customer', 'driver', 'admin', 'dispatcher', 'company_admin']) {
  if (!fn.includes(role)) throw new Error(`Missing role mapping: ${role}`);
}
for (const required of [
  "auth.getUser(bearer)",
  "Object.hasOwn(apps, appId)",
  'profile.account_status !== "active"',
  'onConflict: "app_id,token"',
  '.eq("user_id", userId)',
  '.eq("app_id", appId)',
  '.eq("token", token)',
  "invalid_or_expired_session",
  "app_role_mismatch",
]) {
  if (!fn.includes(required)) throw new Error(`Missing security guard: ${required}`);
}
if (!/enable row level security/i.test(migration)) throw new Error("RLS must be enabled.");
if (!/revoke all on table public\.native_push_tokens from anon, authenticated/i.test(migration)) {
  throw new Error("Client roles must not access raw FCM tokens.");
}
if (!/grant all on table public\.native_push_tokens to service_role/i.test(migration)) {
  throw new Error("service_role must manage FCM tokens.");
}
console.log("Native FCM token registration static checks passed.");
