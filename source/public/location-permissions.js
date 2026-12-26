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

    // Ask Android's fused location provider for a recent/network-assisted fix first.
    // A GPS-only high-accuracy request can time out indoors or before satellites lock.
    const timeout = Math.max(Number(options.timeout) || 0, 30000);
    const maximumAge = Math.max(Number(options.maximumAge) || 0, 120000);
    try {
      return await Geolocation.getCurrentPosition({
        ...options,
        enableHighAccuracy: false,
        timeout,
        maximumAge
      });
    } catch (firstCause) {
      // Retry with GPS precision if the quicker fused/network-assisted fix is unavailable.
      try {
        return await Geolocation.getCurrentPosition({
          ...options,
          enableHighAccuracy: true,
          timeout: Math.max(timeout, 20000),
          maximumAge: 0
        });
      } catch (cause) {
        const detail = cause?.message || firstCause?.message || "Could not get a location fix.";
        const timedOut = cause?.code === "OS-PLUG-GLOC-0003" || firstCause?.code === "OS-PLUG-GLOC-0003";
        throw error(
          timedOut
            ? "Android could not obtain a location fix. Turn on Location, enable Google Location Accuracy, and try again outdoors or near a window."
            : detail,
          timedOut ? 3 : 2
        );
      }
    }
  }

  window.SwiftHaulLocation = Object.freeze({ getCurrentPosition, isNative: native });
})();
