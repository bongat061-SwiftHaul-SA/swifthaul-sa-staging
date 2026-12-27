const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const entry = fs.readFileSync(path.join(root, "public/native-fcm-entry.js"), "utf8");
const workflow = fs.readFileSync(path.join(root, "../.github/workflows/build-staging-android-apks.yml"), "utf8");
const setup = fs.readFileSync(path.join(root, "public/first-use-setup.js"), "utf8");
const authFiles = ["public/auth.js", "apps/driver/public/auth.js", "apps/company/public/auth.js"].map(file => fs.readFileSync(path.join(root, file), "utf8"));

for (const required of [
  "Capacitor.isNativePlatform()",
  'PushNotifications.addListener("registration"',
  'PushNotifications.addListener("pushNotificationReceived"',
  'PushNotifications.addListener("pushNotificationActionPerformed"',
  'PushNotifications.checkPermissions()',
  'PushNotifications.requestPermissions()',
  'client.functions.invoke("native-push-tokens"',
  "window.swiftHaulNativePush",
  "target.origin !== window.location.origin",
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
if (!entry.includes("removeCurrentToken")) throw new Error("Native token removal API missing.");
if (!entry.includes("function enqueueTokenOperation(operation)") || !entry.includes("return enqueueTokenOperation(async () => {") || !entry.includes("if (!accountReady) {")) throw new Error("FCM token registration and sign-out removal must be serialized and re-check account state before registering.");
if (!entry.includes("swifthaul.native-fcm-token.") || !entry.includes("localStorage.setItem(tokenStorageKey, token)") || !entry.includes("localStorage.removeItem(tokenStorageKey)")) throw new Error("FCM token must survive app restarts and be cleared after server-side removal.");
if (!entry.includes("Native notification permission is granted; FCM registration is pending.") || !entry.includes("registration is still being configured")) throw new Error("A granted permission must remain saved when Firebase registration is temporarily unavailable.");
if (!entry.includes('document.body.dataset.authState === "authenticated"')) throw new Error("Late-loaded bridge must recover an already-authenticated session.");
if (!setup.includes('makeButton("Continue to app")')) throw new Error("Native notification permission step must preserve the app continuation action.");
for (const auth of authFiles) {
  if (!auth.includes("removeCurrentToken") || !auth.includes("tokenRemoved === false")) throw new Error("Every Android app must remove its FCM token before sign-out.");
}
console.log("Native FCM APK bridge static checks passed.");
