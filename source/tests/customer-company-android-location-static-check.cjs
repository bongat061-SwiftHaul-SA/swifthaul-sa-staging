'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');

const workflow = fs.readFileSync('../.github/workflows/build-staging-android-apks.yml', 'utf8');
const customer = fs.readFileSync('public/customer.html', 'utf8');
const company = fs.readFileSync('apps/company/public/index.html', 'utf8');
const picker = fs.readFileSync('public/location-picker.js', 'utf8');

for (const [label, file] of [
  ['Customer', 'source/android/app/src/main/AndroidManifest.xml'],
  ['Company Admin', 'source/apps/company/android/app/src/main/AndroidManifest.xml'],
  ['Driver', 'source/apps/driver/android/app/src/main/AndroidManifest.xml']
]) {
  assert.ok(workflow.includes(`Declare ${label} Android location permissions`), `${label} build must declare location permissions.`);
  assert.ok(workflow.includes('ACCESS_COARSE_LOCATION') && workflow.includes('ACCESS_FINE_LOCATION'), `${label} must receive coarse and fine location permissions.`);
}
assert.match(workflow, /label: Customer[\s\S]*?path: source[\s\S]*?apk_path: source\/android\/app\/build\/outputs\/apk\/debug\/app-debug\.apk/);
assert.match(workflow, /label: Company-Admin[\s\S]*?path: source\/apps\/company[\s\S]*?apk_path: source\/apps\/company\/android\/app\/build\/outputs\/apk\/debug\/app-debug\.apk/);
assert.match(workflow, /label: Driver[\s\S]*?path: source\/apps\/driver[\s\S]*?apk_path: source\/apps\/driver\/android\/app\/build\/outputs\/apk\/debug\/app-debug\.apk/);
assert.match(workflow, /Load native location bridge in Android app entry page/);
assert.match(workflow, /Load native location bridge in Driver standalone map page/);
assert.ok(company.includes('location-permissions.bundle.js'), 'Company Admin must load the native location bridge.');
assert.ok(picker.includes('window.SwiftHaulLocation') && picker.includes('navigator.geolocation'), 'Location picker must support native and browser location.');
assert.ok(customer.includes('src="location-picker.js'), 'Customer booking page must load the location picker.');
console.log('Customer, Driver and Company Admin Android location permission checks passed.');
