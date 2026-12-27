import { Capacitor, registerPlugin } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { Geolocation } from "@capacitor/geolocation";

const native = Capacitor.isNativePlatform();
if (native) {
  const AndroidAppSettings = registerPlugin("AndroidAppSettings");
  window.SwiftHaulPermissionBridge = Object.freeze({
    isNative: true,
    async checkPermissions() {
      const [notifications, location] = await Promise.all([
        PushNotifications.checkPermissions(),
        Geolocation.checkPermissions(),
      ]);
      return {
        notifications: notifications.receive || "prompt",
        location: location.location || "prompt",
        coarseLocation: location.coarseLocation || location.location || "prompt",
      };
    },
    async openAppSettings() {
      return AndroidAppSettings.openAppSettings();
    },
  });
}
