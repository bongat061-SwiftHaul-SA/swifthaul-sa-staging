'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const customerPackage = JSON.parse(read('package.json'));
const driverPackage = JSON.parse(read('apps/driver/package.json'));
const companyPackage = JSON.parse(read('apps/company/package.json'));
const fcmBridge = read('public/native-fcm-entry.js');
const bridge = read('public/location-permissions.js');
const customerEntry = read('public/location-permissions-entry.js');
const driverEntry = read('apps/driver/public/location-permissions-entry.js');
const firstUse = read('public/first-use-setup.js');
const picker = read('public/location-picker.js');
const driverLive = read('apps/driver/public/live-location.js');
const workflow = fs.readFileSync(path.join(root, '..', '.github/workflows/build-staging-android-apks.yml'), 'utf8');

assert.equal(customerPackage.dependencies['@capacitor/geolocation'], '8.2.7', 'Customer must pin Capacitor Geolocation 8');
assert.equal(driverPackage.dependencies['@capacitor/geolocation'], '8.2.7', 'Driver must pin Capacitor Geolocation 8');
assert.equal(companyPackage.dependencies['@capacitor/geolocation'], '8.2.7', 'Company must pin Capacitor Geolocation 8');
for (const [name, pkg] of [['Customer', customerPackage], ['Driver', driverPackage], ['Company', companyPackage]]) {
  assert.equal(pkg.dependencies['@capacitor/push-notifications'], '8.1.4', name + ' must pin the Capacitor 8 Push Notifications plugin');
}
assert.ok(driverPackage.devDependencies.esbuild, 'Driver must include esbuild for the native bridge bundle');
assert.ok(customerPackage.devDependencies.esbuild, 'Customer must include esbuild for the native bridge bundle');
assert.ok(bridge.includes('Capacitor.isNativePlatform()'), 'Bridge must distinguish native apps from browsers');
assert.ok(bridge.includes('Geolocation.checkPermissions()') && bridge.includes('Geolocation.requestPermissions()'), 'Bridge must check and request Android permissions');
assert.ok(bridge.includes('enableHighAccuracy: false') && bridge.includes('enableHighAccuracy: true'), 'Bridge must try network-assisted location before GPS precision');
assert.ok(customerEntry.includes('./location-permissions.js'), 'Customer entry must load the shared location bridge');
assert.ok(driverEntry.includes('../../../public/location-permissions.js'), 'Driver entry must load the shared location bridge');
assert.ok(firstUse.includes('window.SwiftHaulLocation') && firstUse.includes('navigator.geolocation'), 'First-use setup must support native and browser location');
assert.ok(firstUse.includes('makeButton("Continue to app")'), 'First-use setup must not imply a native cookie settings popup remains');
assert.ok(firstUse.includes('localStorage.getItem(storageKey)'), 'Device setup choices must persist across app launches');
assert.ok(firstUse.includes('saveChoice("notifications", "deferred")') && firstUse.includes('saveChoice("location", "deferred")'), 'Notification and location deferrals must be stored independently');
assert.ok(firstUse.includes('window.swiftHaulOpenDeviceSetup') && firstUse.includes('swifthaul:open-device-setup'), 'Users must be able to reopen device setup deliberately');
assert.ok(firstUse.includes('window.Capacitor?.isNativePlatform?.()') && firstUse.includes('Native notifications are not connected'), 'Native apps must not silently fall back to browser push when the FCM bridge is absent');
assert.ok(firstUse.includes('disableFromUserGesture') && firstUse.includes('saveChoice("notifications", "disabled")'), 'Native users must be able to withdraw notification consent');
assert.ok(fcmBridge.includes('functions.invoke("push-notifications"'), 'Native FCM must use the deployed authenticated token endpoint');
assert.ok(!fcmBridge.includes('native-push-tokens'), 'Native FCM must not call the absent native-push-tokens function');
assert.ok(fcmBridge.includes('hasConsent()') && fcmBridge.includes('writeConsent("granted")'), 'Native FCM must persist and check explicit app consent');
assert.ok(fcmBridge.includes('writeConsent("disabled")') && fcmBridge.includes('action, app_id: appId, token'), 'Native FCM must withdraw consent and unregister tokens');
assert.ok(fcmBridge.includes('pendingUnregister') && fcmBridge.includes('account-cleared') && fcmBridge.includes('window.addEventListener("online"'), 'Native FCM must retry token cleanup across account lifecycle changes');
assert.ok(fcmBridge.includes('!pendingUnregister') && fcmBridge.includes('getInstallationId() === installationId'), 'Native FCM must block reassignment during cleanup and reject stale installation callbacks');
assert.ok(fcmBridge.includes('route_key') && fcmBridge.includes('allowedDestination'), 'Native FCM notification navigation must use an app route allowlist');
assert.ok(firstUse.includes('querySelector("#settings, #account-details")'), 'A device setup control must be available from each app account area');
assert.ok(firstUse.includes('error?.code === 1') && firstUse.includes('Position-unavailable and timeout errors are transient'), 'Denied location permission must be recorded while temporary location failures remain retryable');

assert.ok(picker.includes('window.SwiftHaulLocation') && picker.includes('navigator.geolocation'), 'Booking map must support native and browser location');
assert.ok(!picker.includes('.swift-sheet-tools,.swift-geocoder-credit,#loc-status,#loc-continue-booking,#loc-current,#loc-open{display:none!important}'), 'Current-location controls and status must remain visible');
assert.ok(driverLive.includes('window.SwiftHaulLocation') && driverLive.includes('navigator.geolocation'), 'Driver live sharing must support native and browser location');
assert.ok(driverLive.includes('getPosition(gpsOptions).then(position => {'), 'Driver live sharing startup must use the native/browser fallback helper');
assert.ok(workflow.includes('integration/january-2027-beta-20261226'), 'Staging APK workflow must build on beta integration updates');
assert.ok(workflow.includes('Bundle native location permission bridge'), 'Staging APK workflow must bundle the Capacitor bridge');
assert.ok(workflow.includes('Load native location bridge in Android app entry page'), 'Staging APK workflow must load the bridge before location-dependent scripts');
assert.ok(companyPackage.devDependencies.esbuild, 'Company Admin must include esbuild for the native bridge bundle');
for (const appId of ['za.co.swifthaul.customer', 'za.co.swifthaul.driver', 'za.co.swifthaul.company']) {
  assert.ok(workflow.includes(appId), 'Staging APK matrix must map Firebase configuration to ' + appId);
}
assert.ok(workflow.includes('secrets.FIREBASE_GOOGLE_SERVICES_JSON'), 'Staging APK workflow must read the approved combined Firebase client configuration secret');
assert.ok(workflow.includes('android/app/google-services.json'), 'Firebase configuration must be written only into the generated Android app module');
assert.ok(workflow.includes('com.google.gms:google-services:4.4.4') && workflow.includes('com.google.gms.google-services'), 'Generated Android project must apply the Google Services Gradle plugin');
assert.ok(workflow.includes('project.get(\'project_id\') != \'swifthaul-sa\'') && workflow.includes('project.get(\'project_number\') != \'215054333250\''), 'Firebase configuration must be restricted to the approved SwiftHaul project');
assert.ok(workflow.includes('len(matches) != 1') && workflow.includes('package_name') && workflow.includes('mobilesdk_app_id'), 'Firebase configuration must uniquely match each app package and validate its SDK app ID');
assert.ok(workflow.includes('Bundle native FCM bridge for the selected Android app') && workflow.includes('native-fcm.bundle.js'), 'Staging APK workflow must bundle the app-specific native FCM bridge');
assert.ok(workflow.includes('Load native FCM bridge in Driver and Company Admin APK entry pages') && workflow.includes('native-fcm.bundle.js'), 'Driver and Company Admin APK entry pages must load the copied FCM bridge');
assert.ok(workflow.includes('fcm_tag =') && workflow.includes('native-fcm.bundle.js'), 'Customer APK entry page must load the native FCM bridge');
assert.ok(!workflow.includes('FIREBASE_GOOGLE_SERVICES_JSON_B64'), 'Workflow must not expect a base64 variant of the confirmed raw JSON secret');

console.log('Native location and FCM consent static checks passed for all three app packages.');
