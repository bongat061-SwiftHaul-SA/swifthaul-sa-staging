import { PushNotifications } from "@capacitor/push-notifications";
import { Geolocation } from "@capacitor/geolocation";
import { Capacitor } from "@capacitor/core";

(() => {
  const native = Capacitor.isNativePlatform();
  const APP_IDS = {
    customer: "za.co.swifthaul.customer",
    driver: "za.co.swifthaul.driver",
    company: "za.co.swifthaul.company"
  };
  const app = document.body?.dataset?.app || "customer";
  const appId = APP_IDS[app];
  let pushReady = false;
  let registrationPromise = null;
  let currentToken = null;
  let listenersReady = false;

  const client = () => window.swiftHaulSupabase;
  const invoke = async body => {
    const api = client();
    if (!api) throw new Error("Your secure account session is not ready. Please try again.");
    const { data, error } = await api.functions.invoke("push-notifications", { body });
    if (error || data?.error || data?.success === false) {
      throw new Error(data?.error || error?.message || "The notification service could not save this device.");
    }
    return data;
  };

  async function installPushListeners() {
    if (listenersReady) return;
    listenersReady = true;
    await PushNotifications.addListener("registration", async token => {
      currentToken = token.value;
      try {
        await invoke({ action: "register", app_id: appId, token: currentToken });
        pushReady = true;
        document.dispatchEvent(new CustomEvent("swifthaul:native-push-ready"));
      } catch (error) {
        pushReady = false;
        document.dispatchEvent(new CustomEvent("swifthaul:native-push-error", { detail: { message: error.message } }));
      }
    });
    await PushNotifications.addListener("registrationError", error => {
      pushReady = false;
      document.dispatchEvent(new CustomEvent("swifthaul:native-push-error", {
        detail: { message: error?.error || "Android could not register this device with Firebase." }
      }));
    });
    await PushNotifications.addListener("pushNotificationReceived", notification => {
      document.dispatchEvent(new CustomEvent("swifthaul:native-push-received", { detail: notification }));
    });
    await PushNotifications.addListener("pushNotificationActionPerformed", action => {
      const data = action?.notification?.data || {};
      const rawTarget = data.url || data.deep_link || data.deepLink || "";
      if (!rawTarget) {
        location.assign(app === "company" ? "./index.html?page=notification-inbox" : "./index.html?page=notifications");
        return;
      }
      try {
        const target = new URL(String(rawTarget), location.href);
        if (target.origin !== location.origin) throw new Error("External notification links are blocked.");
        location.assign(target.href);
      } catch {
        location.assign(app === "company" ? "./index.html?page=notification-inbox" : "./index.html?page=notifications");
      }
    });
  }

  async function enableNotifications() {
    if (!native) throw new Error("Native notification setup is only available in the Android app.");
    if (!appId) throw new Error("This SwiftHaul app could not identify its Android package.");
    if (registrationPromise) return registrationPromise;
    registrationPromise = (async () => {
      const permission = await PushNotifications.checkPermissions();
      const receive = permission.receive === "granted"
        ? "granted"
        : (await PushNotifications.requestPermissions()).receive;
      if (receive !== "granted") throw new Error("Notification permission was not granted. Enable notifications in Android Settings and try again.");
      await installPushListeners();
      await PushNotifications.register();
      // The registration listener confirms that the token was saved by Supabase.
      const started = Date.now();
      while (!pushReady && Date.now() - started < 15000) {
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      if (!pushReady) throw new Error("Android registration started, but SwiftHaul has not confirmed that this device token was saved. Check Firebase configuration and try again.");
      return { success: true, registered: true };
    })().finally(() => { registrationPromise = null; });
    return registrationPromise;
  }

  async function requestLocation(options = {}) {
    if (!native) {
      if (!navigator.geolocation) throw new Error("Location is not supported on this device.");
      return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));
    }
    let permission = await Geolocation.checkPermissions();
    if (permission.location !== "granted" && permission.coarseLocation !== "granted") {
      permission = await Geolocation.requestPermissions();
    }
    if (permission.location !== "granted" && permission.coarseLocation !== "granted") {
      throw new Error("Location permission was not granted. Enable location access in Android Settings and try again.");
    }
    return Geolocation.getCurrentPosition(options);
  }

  async function unregister() {
    if (!native || !currentToken || !appId) return;
    try { await invoke({ action: "unregister", app_id: appId, token: currentToken }); } catch {}
    currentToken = null;
    pushReady = false;
  }

  window.SwiftHaulNative = Object.freeze({
    isNative: native,
    enableNotifications,
    requestLocation,
    unregister,
    get pushReady() { return pushReady; }
  });

  document.addEventListener("account-cleared", unregister);
})();
