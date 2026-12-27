'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const json = (file) => JSON.parse(read(file));

const apps = [
  {
    label: 'Customer',
    dir: 'source',
    packageName: 'za.co.swifthaul.customer',
    html: 'source/public/customer.html',
    config: 'source/capacitor.config.json',
  },
  {
    label: 'Driver',
    dir: 'source/apps/driver',
    packageName: 'za.co.swifthaul.driver',
    html: 'source/apps/driver/public/index.html',
    config: 'source/apps/driver/capacitor.config.json',
  },
  {
    label: 'Company Admin',
    dir: 'source/apps/company',
    packageName: 'za.co.swifthaul.company',
    html: 'source/apps/company/public/index.html',
    config: 'source/apps/company/capacitor.config.json',
  },
];

for (const app of apps) {
  const config = json(app.config);
  const manifest = json(path.join(app.dir, 'package.json'));
  assert.equal(config.appId, app.packageName, `${app.label}: Capacitor appId mismatch`);
  assert.equal(config.webDir, 'public', `${app.label}: Capacitor webDir must remain public`);
  assert.ok(fs.existsSync(path.join(root, app.dir, 'package-lock.json')), `${app.label}: reproducible package lockfile missing`);
  assert.equal(manifest.dependencies?.['@capacitor/core'], '7.6.10', `${app.label}: Capacitor core version drift`);
  assert.equal(manifest.dependencies?.['@capacitor/android'], '7.6.10', `${app.label}: Capacitor Android version drift`);
  assert.equal(manifest.dependencies?.['@capacitor/push-notifications'], '7.0.7', `${app.label}: push plugin missing or version drift`);
  assert.equal(manifest.dependencies?.['@capacitor/geolocation'], '7.1.8', `${app.label}: geolocation plugin missing or version drift`);
  assert.equal(manifest.devDependencies?.['@capacitor/cli'], '7.6.10', `${app.label}: Capacitor CLI version drift`);

  const html = read(app.html);
  assert.match(html, /push-notifications\.js/, `${app.label}: existing push permission UI missing`);
  assert.match(html, /first-use-setup\.js/, `${app.label}: first-use setup script missing`);
  assert.match(html, /bootstrap\.js/, `${app.label}: app bootstrap missing`);
}

const build = read('.github/workflows/build-staging-android-apks.yml');
for (const app of apps) {
  assert.ok(build.includes(app.packageName), `Android build matrix/Firebase validation missing ${app.packageName}`);
}
assert.match(build, /FIREBASE_ANDROID_CONFIG_JSON/, 'Protected Firebase Android config secret is not wired into the build');
assert.match(build, /npm ci --no-audit --no-fund/, 'Android builds must use reproducible npm ci installs');
assert.match(build, /Native FCM configuration skipped; add FIREBASE_ANDROID_CONFIG_JSON to enable Firebase in this APK\./, 'Missing Firebase config must not break staging APK generation.');
assert.match(build, /project_id.*swifthaul-sa/, 'Firebase project identity check is missing');
assert.match(build, /len\(matches\) != 1/, 'Firebase package matching must require exactly one client');
assert.match(build, /com\.google\.gms:google-services:4\.6\.0/, 'Google Services Gradle plugin version missing');
assert.match(build, /com\.google\.gms\.google-services/, 'Google Services app Gradle plugin application missing');
assert.match(build, /native-fcm-entry\.js/, 'Native FCM bridge is not included');
assert.match(build, /assembleDebug/, 'Staging workflow must build debug APKs');
assert.match(build, /upload-artifact@v4/, 'Staging APK artifact upload step missing');
assert.doesNotMatch(build, /publish.*play|upload.*play|releaseBundle|bundleRelease/i, 'Unexpected store/release publishing command found');

console.log('Android build-readiness static checks passed for Customer, Driver and Company Admin.');
