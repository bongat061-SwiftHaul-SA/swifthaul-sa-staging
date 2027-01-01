const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const customer = read("public/customer.js");
const wizard = read("public/booking-wizard.js");
const cargo = read("public/cargo-estimator.js");
const portal = read("supabase/functions/customer-portal/index.ts");
const migration = read("supabase/migrations/20270101090000_customer_booking_drafts.sql");
const html = read("public/customer.html");

for (const action of ["draft_get", "draft_save", "draft_delete"]) {
  if (!portal.includes('body.action === "' + action + '"')) throw new Error("Missing authenticated " + action + " action");
}
if (!portal.includes('.eq("owner_id", owner)')) throw new Error("Draft access must be scoped to the authenticated customer");
if (!portal.includes('expires_at: new Date(Date.now() + 30 * 86400000).toISOString()')) throw new Error("Draft expiry must be refreshed for 30 days");
if (!migration.includes("enable row level security") || !migration.includes("auth.uid() = owner_id")) throw new Error("Draft table must enforce owner-only RLS");
if (!customer.includes("swifthaul:restore-booking-draft") || !customer.includes("await restoreBookingDraft()")) throw new Error("Customer sign-in must restore the authenticated draft");
if (!customer.includes("await deleteBookingDraft()")) throw new Error("Successful booking submission must clear its draft");
if (!customer.includes("recalculate your route and fare before booking")) throw new Error("Restored drafts must require a fresh route quote");
if (!wizard.includes("swifthaul:booking-step-change") || !wizard.includes("swifthaul:restore-booking-draft")) throw new Error("Wizard step must be saved and restored");
if (!cargo.includes("restorePresetItems") || !cargo.includes("cargo-category-art")) throw new Error("Parcel preset selections and category illustrations must restore/render");
if (!html.includes("customer-booking-draft-recovery-20270101-v1") || !html.includes("parcel-3d-navy-illustrations-20270101-v1")) throw new Error("Customer draft and illustration assets must be cache-busted");
console.log("Customer booking draft recovery and parcel illustration checks passed.");
