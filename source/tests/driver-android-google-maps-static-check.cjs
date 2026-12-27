const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const html = fs.readFileSync("apps/driver/public/map.html", "utf8");
const docs = fs.readFileSync("docs/google-maps-setup.md", "utf8");
const apkWorkflow = fs.readFileSync("../.github/workflows/build-staging-android-apks.yml", "utf8");
const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];

assert.ok(script, "Driver standalone map inline script must exist");
new vm.Script(script, { filename: "driver-map-inline.js" });
assert.match(script, /let map=null,maps=null,geocoder=null/);
assert.match(script, /maps=await window\.SwiftHaulGoogleMaps\.load\(\)/);
assert.doesNotMatch(script, /const maps=await window\.SwiftHaulGoogleMaps\.load\(\)/);
assert.match(script, /window\.gm_authFailure\s*=\s*\(\)\s*=>/);
assert.match(script, /https:\/\/localhost\/\*/);
assert.match(docs, /https:\/\/localhost\/\*/);
assert.match(docs, /Maps JavaScript API/);
assert.match(apkWorkflow, /Declare Driver Android location permissions/);
assert.match(apkWorkflow, /ACCESS_COARSE_LOCATION/);
assert.match(apkWorkflow, /ACCESS_FINE_LOCATION/);
assert.match(apkWorkflow, /Load native location bridge in Driver standalone map page/);
assert.match(script, /window\\.SwiftHaulLocation/);
assert.match(apkWorkflow, /if: matrix\.label == 'Driver'/);
console.log("Driver Android Google Maps scope, syntax and origin diagnostics passed.");
