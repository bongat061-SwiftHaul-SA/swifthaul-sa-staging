const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const entry = fs.readFileSync(path.join(root, "public/native-fcm-entry.js"), "utf8");
const workflow = fs.readFileSync(path.join(root, "../../.github/workflows/build-staging-android-apks.yml"), "utf8");
const setup = fs.readFileSync(path.join(root, "public/first-use-setup.js"), "utf8");

for (const required of [
  "Capacitor.isNativePlatform()",
  'PushNotifications.addListener("registration"',
  'PushNotifications.addListener("pushNotificationReceived"',
  'PushNotifications.addListener("pushNotificationActionPerformed"',
  'PushNotifications.checkPermissions()',
  'PushNotifications.requestPermissions()',
  'client.functions.invoke("native-push-tokens"',
  "window.swiftHaulNativePush",
  "target.origin === window.location.origin",
]) {
  if (!entry.includes(required)) throw new Error(`Missing native FCM bridge behavior: ${required}`);
}
if (!setup.includes("nativePush.enableFromUserGesture()")) {
  throw new Error("First-use notification action must call the native permission flow.");
}
for (const appId of ["customer", "driver", "company"]) {
  if (!workflow.includes(`app_id: ${appId}`)) throw new Error(`Missing app-specific FCM bundle identifier: ${appId}`);
}
if (!workflow.includes("npx esbuild public/native-fcm-entry.js")) throw new Error("Native FCM bridge bundle step missing.");
if (!workflow.includes("npx cap sync android")) throw new Error("Android sync step missing.");
console.log("Native FCM APK bridge static checks passed.");
