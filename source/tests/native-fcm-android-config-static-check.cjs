const fs = require("node:fs");
const assert = require("node:assert/strict");

const workflow = fs.readFileSync("../.github/workflows/build-staging-android-apks.yml", "utf8");
const apps = [
  { path: "package.json", id: "za.co.swifthaul.customer" },
  { path: "apps/driver/package.json", id: "za.co.swifthaul.driver" },
  { path: "apps/company/package.json", id: "za.co.swifthaul.company" }
];
const configs = [
  "capacitor.config.json",
  "apps/driver/capacitor.config.json",
  "apps/company/capacitor.config.json"
];

for (let i = 0; i < apps.length; i++) {
  const pkg = JSON.parse(fs.readFileSync(apps[i].path, "utf8"));
  const capacitor = JSON.parse(fs.readFileSync(configs[i], "utf8"));
  assert.equal(pkg.dependencies["@capacitor/push-notifications"], "7.0.7");
  assert.equal(pkg.dependencies["@capacitor/geolocation"], "7.1.8");
  assert.equal(capacitor.appId, apps[i].id);
  assert.ok(workflow.includes("package_name: " + apps[i].id));
}

assert.ok(workflow.includes("FIREBASE_ANDROID_CONFIG_JSON: ${{ secrets.FIREBASE_ANDROID_CONFIG_JSON }}"));
assert.ok(workflow.includes("if not raw:"));
assert.ok(workflow.includes("Native FCM configuration skipped; add FIREBASE_ANDROID_CONFIG_JSON to enable Firebase in this APK."));
assert.ok(workflow.includes('config.get("project_info", {}).get("project_id") != "swifthaul-sa"'));
assert.ok(workflow.includes("EXPECTED_ANDROID_PACKAGE"));
assert.ok(workflow.includes("exactly one Firebase Android client"));
assert.ok(workflow.includes('app_dir / "google-services.json"'));
assert.ok(workflow.includes("com.google.gms:google-services:4.6.0"));
assert.ok(workflow.includes("apply plugin: 'com.google.gms.google-services'"));
assert.equal(fs.existsSync("google-services.json"), false);
assert.equal(fs.existsSync("apps/driver/google-services.json"), false);
assert.equal(fs.existsSync("apps/company/google-services.json"), false);

console.log("Three-app Firebase Android configuration checks passed.");
