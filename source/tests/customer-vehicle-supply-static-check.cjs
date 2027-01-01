const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const migration = read("supabase/migrations/20270101120000_verified_vehicle_supply.sql");
const endpoint = read("supabase/functions/customer-vehicle-availability/index.ts");
const ui = read("public/customer-vehicle-supply.js");
const html = read("public/customer.html");
const wizard = read("public/booking-wizard.js");
for (const value of ["motorbike","sa_van","bakkie","closed_truck_4t","freight_truck_8t"]) {
  if (!migration.includes("'" + value + "'") || !endpoint.includes('id: "' + value + '"')) throw new Error("Missing verified vehicle class " + value);
}
if (!migration.includes("vehicle_verification_status text not null default 'pending'")) throw new Error("Vehicles must default to pending verification");
if (!endpoint.includes('.eq("verification_status", "approved")') ||
    !endpoint.includes('.eq("vehicle_verification_status", "verified")') ||
    !endpoint.includes('.eq("is_online", true)') ||
    !endpoint.includes('.eq("customer_availability_map_opt_in", true)') ||
    !endpoint.includes("driver_active_order_count")) throw new Error("Availability must enforce driver, consent and workload eligibility");
if (!endpoint.includes("Date.now() - 120_000") || !endpoint.includes("distanceKm")) throw new Error("Availability must use fresh GPS and pickup proximity");
if (!endpoint.includes('Number(driver.verified_vehicle_capacity_tons || 0) < 8')) throw new Error("8-ton supply must require verified 8-ton capacity");
if (!ui.includes("swift-haul:locations-confirmed") || !ui.includes("customer-vehicle-availability")) throw new Error("Customer UI must check supply after map pin confirmation");
if (!ui.includes("radio.disabled = true")) throw new Error("8-ton booking must remain disabled until quote and dispatch integration is complete");
if (!html.includes("customer-vehicle-supply.js?v=verified-location-supply-20270101-v1")) throw new Error("Customer vehicle supply script must be loaded");
if (!html.includes("<legend>Choose your vehicle</legend>")) throw new Error("Vehicle selection UI missing");
console.log("Location-aware verified vehicle supply regression checks passed.");
