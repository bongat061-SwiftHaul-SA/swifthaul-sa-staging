import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";

declareNativePush();

function declareNativePush() {
  if (!Capacitor.isNativePlatform()) return;

  const appId = __SWIFTHAUL_APP_ID__;
  let accountReady = false;
  let currentToken = "";
  let pendingToken = "";
  let registering = false;
  let listenersReady = false;

  const api = () => window.swiftHaulSupabase;

  async function invokeForCurrentAccount(body) {
    const client = api();
    if (!client) throw new Error("SwiftHaul session is not ready.");
    const { data, error } = await client.functions.invoke("push-notifications", { body });
    if (error || data?.error) throw new Error(data?.error || error?.message || "Native notification request failed.");
    return data;
  }

  async function saveToken(token) {
    currentToken = token;
    const client = api();
    if (!client || !accountReady) {
      pendingToken = token;
      return;
    }
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData?.session?.access_token) {
      pendingToken = token;
      return;
    }
    try {
      await invokeForCurrentAccount({ action: "register", app_id: appId, token });
      pendingToken = "";
    } catch (error) {
      console.warn("SwiftHaul native notification registration is pending.", error?.message || "");
      pendingToken = token;
    }
  }

  async function unregisterCurrentToken() {
    if (!currentToken) return;
    const client = api();
    if (!client) return;
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session?.access_token) {
      console.warn("Native notification token could not be unregistered before sign-out.");
      return;
    }
    try {
      await invokeForCurrentAccount({ action: "unregister", app_id: appId, token: currentToken });
      pendingToken = "";
    } catch (error) {
      console.warn("Native notification token cleanup failed.", error?.message || "");
    }
  }

  function openNotification(data) {
    const raw = data?.deep_link || data?.url || data?.link;
    if (typeof raw !== "string" || !raw.trim()) return;
    try {
      const target = new URL(raw, window.location.origin);
      if (target.origin !== window.location.origin) return;
      window.location.assign(target.pathname + target.search + target.hash);
    } catch {
      // Ignore malformed notification links.
    }
  }

  async function installListeners() {
    if (listenersReady) return;
    listenersReady = true;
    await PushNotifications.addListener("registration", ({ value }) => {
      if (typeof value === "string" && value.length >= 20) void saveToken(value);
    });
    await PushNotifications.addListener("registrationError", () => {
      console.warn("SwiftHaul native notification registration failed.");
    });
    await PushNotifications.addListener("pushNotificationReceived", notification => {
      document.dispatchEvent(new CustomEvent("swifthaul:native-push-received", {
        detail: { notification, appId },
      }));
    });
    await PushNotifications.addListener("pushNotificationActionPerformed", action => {
      document.dispatchEvent(new CustomEvent("swifthaul:native-push-opened", {
        detail: { notification: action.notification, appId },
      }));
      openNotification(action.notification?.data || {});
    });
  }

  async function registerIfAllowed() {
    if (!accountReady || registering) return;
    registering = true;
    try {
      await installListeners();
      const permission = await PushNotifications.checkPermissions();
      if (permission.receive === "granted") await PushNotifications.register();
      if (pendingToken) await saveToken(pendingToken);
    } catch {
      console.warn("SwiftHaul could not refresh native notification registration.");
    } finally {
      registering = false;
    }
  }

  async function enableFromUserGesture() {
    await installListeners();
    let permission = await PushNotifications.checkPermissions();
    if (permission.receive !== "granted") permission = await PushNotifications.requestPermissions();
    if (permission.receive !== "granted") {
      return { granted: false, message: "Notification permission was not granted. You can enable it later in Android settings." };
    }
    await PushNotifications.register();
    return { granted: true, message: "Notification permission granted. SwiftHaul is registering this account on this device." };
  }

  window.swiftHaulNativePush = { isNative: true, enableFromUserGesture };

  document.addEventListener("account-ready", () => {
    accountReady = true;
    void registerIfAllowed();
  });
  document.addEventListener("account-cleared", () => {
    void unregisterCurrentToken();
    accountReady = false;
  });
}
