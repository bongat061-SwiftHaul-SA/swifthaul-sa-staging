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
const mapPicker = read("public/location-picker.js");
if (!mapPicker.includes("draggable:true") || !mapPicker.includes("marker.on('dragend'") || !mapPicker.includes("swift-haul:locations-confirmed")) throw new Error("Customer must be able to adjust visible map pins and automatically confirm both locations");
if (mapPicker.includes("◎ Adjust ") || !mapPicker.includes(".swift-pin-meta{display:none!important}")) throw new Error("Customer map must not require button-based pin selection or expose technical pin metadata");
if (!mapPicker.includes("lastConfirmedLocations") || !mapPicker.includes("latitude','longitude','plus_code")) throw new Error("Map confirmation must trigger once per confirmed pickup/drop-off pair and clear stale coordinates");
if (!ui.includes("radio.disabled = true")) throw new Error("8-ton booking must remain disabled until quote and dispatch integration is complete");
if (!html.includes("customer-vehicle-supply.js?v=verified-location-supply-20270101-v1")) throw new Error("Customer vehicle supply script must be loaded");
if (!html.includes("<legend>Choose your vehicle</legend>")) throw new Error("Vehicle selection UI missing");
console.log("Location-aware verified vehicle supply and map-first confirmation regression checks passed.");

if (!endpoint.includes('match(/^Bearer\\\\s+(.+)$/i)')) throw new Error("Availability endpoint must parse standard Bearer authorization headers");
if (!endpoint.includes('label: "4-Ton Closed Truck"') || endpoint.includes("4-Ton H1 / Closed Truck")) throw new Error("The 4-ton vehicle must use the canonical closed-truck label");
