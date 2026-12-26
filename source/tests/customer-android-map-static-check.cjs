const fs = require("node:fs");
const assert = require("node:assert/strict");

const html = fs.readFileSync("public/customer.html", "utf8");
const picker = fs.readFileSync("public/location-picker.js", "utf8");
const loader = fs.readFileSync("public/google-tracking-map.js", "utf8");
const workflow = fs.readFileSync("../.github/workflows/build-staging-android-apks.yml", "utf8");

// The APK workflow copies this exact Customer page to public/index.html.
assert.match(workflow, /cp public\/customer\.html public\/index\.html/);
assert.ok(html.indexOf('src="google-maps-config.js') < html.indexOf('src="google-tracking-map.js'));
assert.ok(html.indexOf('src="google-tracking-map.js') < html.indexOf('src="location-picker.js'));
assert.match(picker, /window\.SwiftHaulGoogleMaps\?\.load/);
assert.match(picker, /navigator\.geolocation\.getCurrentPosition/);
assert.match(loader, /https:\/\/maps\.googleapis\.com\/maps\/api\/js/);
assert.match(workflow, /Declare Customer Android location permissions/);
assert.match(workflow, /if: matrix\.label == 'Customer'/);
assert.match(workflow, /ACCESS_COARSE_LOCATION/);
assert.match(workflow, /ACCESS_FINE_LOCATION/);
assert.ok(workflow.includes(String.raw`source.replace(marker, '\\n'.join(missing) + '\\n    '` ) === false);
assert.ok(workflow.includes(String.raw`source.replace(marker, '\n'.join(missing) + '\n    '`));
// Keep the already-added Driver permissions isolated to the Driver matrix entry.
assert.match(workflow, /if: matrix\.label == 'Driver'/);
console.log("Customer APK map loader order, WebView geolocation permissions and Driver isolation passed.");
