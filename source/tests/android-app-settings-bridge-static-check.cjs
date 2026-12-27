const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const pluginScript = read("public/permissions-settings-entry.js");
const uiScript = read("public/permissions-settings.js");
const installer = read("scripts/install-android-app-settings-plugin.py");
const workflow = fs.readFileSync(path.resolve(root, "../.github/workflows/build-staging-android-apks.yml"), "utf8");
const customerPage = read("public/customer.html");
const driverPage = read("apps/driver/public/index.html");
const companyPage = read("apps/company/public/index.html");

const assert = (condition, message) => { if (!condition) throw new Error(message); };

assert(pluginScript.includes('registerPlugin("AndroidAppSettings")'), "Native bridge must register AndroidAppSettings.");
assert(pluginScript.includes("PushNotifications.checkPermissions()"), "Native bridge must read notification permission status.");
assert(pluginScript.includes("Geolocation.checkPermissions()"), "Native bridge must read location permission status.");
assert(uiScript.includes("Permissions & Notifications"), "Account settings must expose the permissions section.");
assert(customerPage.includes('src="permissions-settings.js'), "Customer account page must load the permissions UI.");
assert(driverPage.includes('src="../../../public/permissions-settings.js'), "Driver account page must load the permissions UI.");
assert(companyPage.includes('src="../../../public/permissions-settings.js'), "Company Admin account page must load the permissions UI.");

assert(uiScript.includes("visibilitychange"), "Permission status must refresh when returning from Android Settings.");
assert(uiScript.includes("openAppSettings"), "Account settings must offer the Android app settings shortcut.");
assert(uiScript.includes("SwiftHaulFirstUseSetup") && uiScript.includes("reopenDeferred"), "Account settings must let users deliberately reopen deferred first-use choices.");
assert(uiScript.includes('item?.choice === "deferred"'), "Deferred-choice review action must appear only when a choice was deferred.");
assert(installer.includes("Settings.ACTION_APPLICATION_DETAILS_SETTINGS"), "Native plugin must open the app-specific Android settings screen.");
assert(installer.includes("registerPlugin(AndroidAppSettingsPlugin.class)"), "Native plugin must be registered with Capacitor.");
assert(workflow.includes("install-android-app-settings-plugin.py"), "APK workflow must install the native plugin.");
assert(workflow.includes("permissions-settings.bundle.js"), "APK workflow must bundle the native permission bridge.");
console.log("Android app-settings bridge and three-app permissions UI checks passed.");
