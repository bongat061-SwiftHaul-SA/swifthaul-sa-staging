import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";

if (Capacitor.isNativePlatform()) {
  const appId = __SWIFTHAUL_APP_ID__;
  let accountReady = false;
  let pendingToken = "";
  let lastToken = "";
  let registering = false;
  let listenersReady = false;

  const api = () => window.swiftHaulSupabase;

  async function saveToken(token) {
    lastToken = token;
    const client = api();
    if (!client || !accountReady) {
      pendingToken = token;
      return;
    }
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    const session = sessionData?.session;
    if (sessionError || !session?.access_token) {
      pendingToken = token;
      return;
    }
    const { data, error } = await client.functions.invoke("native-push-tokens", {
      body: { action: "register", app_id: appId, token },
      headers: { Authorization: "Bearer " + session.access_token },
    });
    if (error || data?.error) {
      console.warn("SwiftHaul native notification registration is pending.");
      pendingToken = token;
      return;
    }
    pendingToken = "";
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
      const data = action.notification?.data || {};
      document.dispatchEvent(new CustomEvent("swifthaul:native-push-opened", {
        detail: { notification: action.notification, appId },
      }));
      const raw = data.deep_link || data.url || data.link;
      if (typeof raw !== "string" || !raw.trim()) return;
      try {
        const target = new URL(raw, window.location.origin);
        if (target.origin === window.location.origin) {
          window.location.assign(target.pathname + target.search + target.hash);
        }
      } catch {
        // Ignore malformed notification links.
      }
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
    return { granted: true, message: "Native notifications are enabled on this device." };
  }

  async function removeCurrentToken() {
    const token = lastToken;
    const client = api();
    if (!token || !client) return;
    try {
      const { data: sessionData } = await client.auth.getSession();
      const session = sessionData?.session;
      if (!session?.access_token) return;
      const { error } = await client.functions.invoke("native-push-tokens", {
        body: { action: "remove", app_id: appId, token },
        headers: { Authorization: "Bearer " + session.access_token },
      });
      if (!error) lastToken = "";
    } catch {
      console.warn("SwiftHaul could not remove this device notification registration before sign-out.");
    }
  }

  window.swiftHaulNativePush = { isNative: true, enableFromUserGesture, removeCurrentToken };
  document.addEventListener("account-ready", () => {
    accountReady = true;
    void registerIfAllowed();
  });
  document.addEventListener("account-cleared", () => { accountReady = false; });
}
