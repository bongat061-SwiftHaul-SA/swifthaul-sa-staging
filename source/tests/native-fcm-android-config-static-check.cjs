const fs = require("node:fs");
const assert = require("node:assert/strict");

const root = process.cwd();
const workflow = fs.readFileSync("../.github/workflows/build-staging-android-apks.yml", "utf8");
const apps = [
  { path: "package.json", id: "za.co.swifthaul.customer" },
  { path: "apps/driver/package.json", id: "za.co.swifthaul.driver" },
  { path: "apps/company/package.json", id: "za.co.swifthaul.company" }
];
const configs = [
  { path: "capacitor.config.json", id: "za.co.swifthaul.customer" },
  { path: "apps/driver/capacitor.config.json", id: "za.co.swifthaul.driver" },
  { path: "apps/company/capacitor.config.json", id: "za.co.swifthaul.company" }
];

for (let i = 0; i < apps.length; i++) {
  const pkg = JSON.parse(fs.readFileSync(apps[i].path, "utf8"));
  const capacitor = JSON.parse(fs.readFileSync(configs[i].path, "utf8"));
  assert.equal(pkg.dependencies["@capacitor/push-notifications"], "7.2.0");
  assert.equal(capacitor.appId, apps[i].id);
  assert.match(workflow, new RegExp("package_name: " + apps[i].id.replaceAll(".", "\\.")));
}

assert.match(workflow, /FIREBASE_ANDROID_CONFIG_JSON: \\$\\{\\{ secrets\\.FIREBASE_ANDROID_CONFIG_JSON \\}\\}/);
assert.match(workflow, /project_id.*swifthaul-sa/);
assert.match(workflow, /EXPECTED_ANDROID_PACKAGE/);
assert.match(workflow, /exactly one Firebase Android client/);
assert.match(workflow, /google-services\\.json/);
assert.match(workflow, /com\\.google\\.gms:google-services:4\\.6\\.0/);
assert.match(workflow, /apply plugin: 'com\\.google\\.gms\\.google-services'/);
assert.equal(fs.existsSync("google-services.json"), false);
assert.equal(fs.existsSync("apps/driver/google-services.json"), false);
assert.equal(fs.existsSync("apps/company/google-services.json"), false);

console.log("Three-app Firebase Android configuration checks passed.");
