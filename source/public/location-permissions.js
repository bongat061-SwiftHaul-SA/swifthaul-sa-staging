import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";

(() => {
  const native = Capacitor.isNativePlatform();
  const error = (message, code = 2) => Object.assign(new Error(message), { code });

  async function getCurrentPosition(options = {}) {
    if (!native) {
      if (!navigator.geolocation) throw error("Location is not supported by this browser.", 2);
      return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
        resolve,
        cause => reject(error(cause.message || "Could not get your location.", cause.code || 2)),
        options
      ));
    }

    let permission;
    try {
      permission = await Geolocation.checkPermissions();
      if (permission.location !== "granted") permission = await Geolocation.requestPermissions();
    } catch (cause) {
      throw error(cause?.message || "Could not request Android location permission. Check that device location services are enabled.", 2);
    }
    if (permission.location !== "granted") throw error("Location permission was not granted. You can enable it in Android app settings.", 1);
    try {
      return await Geolocation.getCurrentPosition(options);
    } catch (cause) {
      throw error(cause?.message || "Could not get a GPS fix. Check device location settings and try again.", cause?.code === "OS-PLUG-GLOC-0003" ? 3 : 2);
    }
  }

  window.SwiftHaulLocation = Object.freeze({ getCurrentPosition, isNative: native });
})();
