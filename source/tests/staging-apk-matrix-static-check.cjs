const fs = require("node:fs");
const assert = require("node:assert/strict");

const workflow = fs.readFileSync("../.github/workflows/build-staging-android-apks.yml", "utf8");
const companyPackage = JSON.parse(fs.readFileSync("apps/company/package.json", "utf8"));
const capacitor = JSON.parse(fs.readFileSync("apps/company/capacitor.config.json", "utf8"));
const companyHtml = fs.readFileSync("apps/company/public/index.html", "utf8");
const locationEntry = fs.readFileSync("apps/company/public/location-permissions-entry.js", "utf8");

assert.match(workflow, /source\/apps\/company\/\*\*/);
assert.match(workflow, /label: Customer[\s\S]*?path: source[\s\S]*?artifact: swifthaul-customer-staging-apk/);
assert.match(workflow, /label: Driver[\s\S]*?path: source\/apps\/driver[\s\S]*?artifact: swifthaul-driver-staging-apk/);
assert.match(workflow, /label: Company-Admin[\s\S]*?path: source\/apps\/company[\s\S]*?artifact: swifthaul-company-admin-staging-apk[\s\S]*?apk_path: source\/apps\/company\/android\/app\/build\/outputs\/apk\/debug\/app-debug\.apk/);
assert.match(workflow, /Package shared shell and AI assets for Company Admin APK[\s\S]*?mkdir -p source\/apps\/company\/public\/public[\s\S]*?cp -a source\/public\/\. source\/apps\/company\/public\/public\//);
assert.match(workflow, /Configure isolated staging backend for Company Admin APK[\s\S]*?tagkbropgzthsbjlhyvz\.supabase\.co[\s\S]*?sb_publishable_QWOeGbSVs2nXECI-KsAmWQ_K_Rav892/);
assert.match(workflow, /Generate Android project and sync app assets[\s\S]*?npx cap add android[\s\S]*?npx cap sync android/);
assert.match(workflow, /Build debug APK[\s\S]*?assembleDebug/);
assert.match(workflow, /Publish staging APK artifact[\s\S]*?upload-artifact@v4/);
assert.equal(companyPackage.dependencies["@capacitor/android"], "7.6.10");
assert.equal(companyPackage.dependencies["@capacitor/geolocation"], "7.1.8");
assert.ok(companyPackage.devDependencies.esbuild, "Company Admin must bundle its native location bridge.");
assert.ok(workflow.includes("Bundle native location permission bridge"));
assert.ok(workflow.includes("Load native location bridge in Android app entry page"));
assert.ok(locationEntry.includes("../../../public/location-permissions.js"));
assert.equal(capacitor.appId, "za.co.swifthaul.company");
assert.equal(capacitor.webDir, "public");
assert.match(companyHtml, /\.\.\/\.\.\/\.\.\/public\/first-use-setup\.js/);
assert.match(companyHtml, /\.\.\/\.\.\/\.\.\/public\/workspace-courier-nav\.js/);
console.log("Three-app staging Android APK matrix checks passed.");
