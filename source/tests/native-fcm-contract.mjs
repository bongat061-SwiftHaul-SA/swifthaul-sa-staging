import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const rootPackage = JSON.parse(read("../package.json"));
const driverPackage = JSON.parse(read("../apps/driver/package.json"));
const companyPackage = JSON.parse(read("../apps/company/package.json"));
const customerCap = JSON.parse(read("../capacitor.config.json"));
const driverCap = JSON.parse(read("../apps/driver/capacitor.config.json"));
const companyCap = JSON.parse(read("../apps/company/capacitor.config.json"));
const customerHtml = read("../public/customer.html");
const driverHtml = read("../apps/driver/public/index.html");
const companyHtml = read("../apps/company/public/index.html");
const customerAuth = read("../public/auth.js");
const driverAuth = read("../apps/driver/public/auth.js");
const companyAuth = read("../apps/company/public/auth.js");
const nativeEntry = read("../public/native-fcm-entry.js");
const firstUse = read("../public/first-use-setup.js");
const pushFunction = read("../supabase/functions/push-notifications/index.ts");
const migration = read("../supabase/migrations/20261231010000_create_fcm_device_tokens.sql");
const workflow = read("../../.github/workflows/build-staging-android-apks.yml");

for (const [label, manifest] of [["Customer", rootPackage], ["Driver", driverPackage], ["Company Admin", companyPackage]]) {
  assert.equal(manifest.dependencies["@capacitor/push-notifications"], "7.0.1", label + " Capacitor push dependency");
}
for (const [label, config, expected] of [
  ["Customer", customerCap, "za.co.swifthaul.customer"],
  ["Driver", driverCap, "za.co.swifthaul.driver"],
  ["Company Admin", companyCap, "za.co.swifthaul.company"],
]) assert.equal(config.appId, expected, label + " Capacitor app ID");
for (const [label, html] of [["Customer", customerHtml], ["Driver", driverHtml], ["Company Admin", companyHtml]]) {
  assert.match(html, /native-fcm-entry\.bundle\.js/, label + " loads native FCM bundle");
}
for (const appId of ["za.co.swifthaul.customer", "za.co.swifthaul.driver", "za.co.swifthaul.company"]) {
  assert.match(workflow, new RegExp(appId.replaceAll(".", "\\.")), appId + " build app ID");
}
assert.match(nativeEntry, /functions\.invoke\("push-notifications"/);
assert.doesNotMatch(nativeEntry, /native-push-tokens/);
assert.match(nativeEntry, /action: "unregister"/);
assert.match(nativeEntry, /account-cleared/);
for (const [label, auth] of [["Customer", customerAuth], ["Driver", driverAuth], ["Company Admin", companyAuth]]) {
  assert.match(auth, /unregisterBeforeSignOut/, label + " unregisters before Supabase sign-out");
  assert.match(auth, /if \(!cleanup\?\.unregistered\)/, label + " fails closed if token cleanup fails");
}
assert.match(firstUse, /swiftHaulNativePush\.enableFromUserGesture/);
assert.match(pushFunction, /action==="register"/);
assert.match(pushFunction, /action==="unregister"/);
assert.match(pushFunction, /app_role_mismatch/);
assert.match(pushFunction, /"admin","company_admin","dispatcher"/);
assert.match(migration, /unique \(token\)/);
assert.match(migration, /enable row level security/);
assert.match(migration, /grant all on table public\.fcm_device_tokens to service_role/);
assert.match(workflow, /project_id.*swifthaul-sa/);
assert.match(workflow, /215054333250/);
assert.match(workflow, /41f959e8fad720150084db/);
assert.match(workflow, /8ad0dc6f152a5eed0084db/);
assert.match(workflow, /9b615421e4f1a59f0084db/);
assert.match(workflow, /google-services\.json/);
assert.doesNotMatch(workflow, /SWIFTHAUL_(?:CUSTOMER|DRIVER|COMPANY)_GOOGLE_SERVICES_JSON/);
assert.match(workflow, /com\.google\.gms:google-services/);

console.log("Native FCM contract checks passed for Customer, Driver, and Company Admin.");
