import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";

declareNativePush();

function declareNativePush() {
  if (!Capacitor.isNativePlatform()) return;

  const appId = __SWIFTHAUL_APP_ID__;
  let accountReady = false;
  let pendingToken = "";
  let lastToken = "";
  const tokenStorageKey = `swifthaul.native-fcm-token.${appId}.v1`;
  try { lastToken = localStorage.getItem(tokenStorageKey) || ""; } catch {}
  let registering = false;
  let listenersReady = false;
  // Serialize token registration and removal so a delayed FCM registration
  // cannot complete after sign-out has already removed the device token.
  let tokenOperations = Promise.resolve();
  function enqueueTokenOperation(operation) {
    const next = tokenOperations.then(operation, operation);
    tokenOperations = next.catch(() => {});
    return next;
  }

  const api = () => window.swiftHaulSupabase;

  async function saveToken(token) {
    lastToken = token;
    try { localStorage.setItem(tokenStorageKey, token); } catch { /* Keep the in-memory token for this session. */ }
    const client = api();
    if (!client || !accountReady) {
      pendingToken = token;
      return;
    }
    return enqueueTokenOperation(async () => {
      // Sign-out may have started while this operation was waiting in the queue.
      if (!accountReady) {
        pendingToken = lastToken || token;
        return;
      }
      const currentToken = lastToken || token;
      const activeClient = api();
      if (!activeClient) {
        pendingToken = currentToken;
        return;
      }
      const { data: sessionData, error: sessionError } = await activeClient.auth.getSession();
      const session = sessionData?.session;
      if (sessionError || !session?.access_token || !accountReady) {
        pendingToken = currentToken;
        return;
      }
      const { data, error } = await activeClient.functions.invoke("native-push-tokens", {
        body: { action: "register", app_id: appId, token: currentToken },
        headers: { Authorization: "Bearer " + session.access_token },
      });
      if (error || data?.error) {
        console.warn("SwiftHaul native notification registration is pending.");
        pendingToken = currentToken;
        return;
      }
      if (lastToken === currentToken) pendingToken = "";
    });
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
      if (permission.receive === "granted") {
        await PushNotifications.register();
      }
      if (pendingToken) await saveToken(pendingToken);
    } catch {
      console.warn("SwiftHaul could not refresh native notification registration.");
    } finally {
      registering = false;
    }
  }

  async function enableFromUserGesture() {
    if (document.body.dataset.authState === "authenticated") accountReady = true;
    await installListeners();
    let permission = await PushNotifications.checkPermissions();
    if (permission.receive !== "granted") {
      permission = await PushNotifications.requestPermissions();
    }
    if (permission.receive !== "granted") {
      return { granted: false, message: "Notification permission was not granted. You can enable it later in Android settings." };
    }
    try {
      await PushNotifications.register();
      if (pendingToken) await saveToken(pendingToken);
      return { granted: true, message: "Native notifications are enabled on this device." };
    } catch {
      // Permission is already granted. Keep the user's first-use choice saved;
      // registration can retry after Firebase app configuration is completed.
      console.warn("Native notification permission is granted; FCM registration is pending.");
      return { granted: true, message: "Notification permission is enabled. Device registration is still being configured, so some updates may not arrive yet." };
    }
  }

  async function removeCurrentToken() {
    return enqueueTokenOperation(async () => {
      let token = lastToken;
      if (!token) {
        try { token = localStorage.getItem(tokenStorageKey) || ""; } catch {}
      }
      const client = api();
      if (!token) return true;
      if (!client) return false;
      try {
        const { data: sessionData, error: sessionError } = await client.auth.getSession();
        const session = sessionData?.session;
        if (sessionError || !session?.access_token) return false;
        const { error } = await client.functions.invoke("native-push-tokens", {
          body: { action: "remove", app_id: appId, token },
          headers: { Authorization: "Bearer " + session.access_token },
        });
        if (error) return false;
        lastToken = "";
        pendingToken = "";
        try { localStorage.removeItem(tokenStorageKey); } catch {}
        return true;
      } catch {
        console.warn("SwiftHaul could not remove this device notification registration before sign-out.");
        return false;
      }
    });
  }

  window.swiftHaulNativePush = {
    isNative: true,
    enableFromUserGesture,
    removeCurrentToken,
  };

  document.addEventListener("account-ready", () => {
    accountReady = true;
    void registerIfAllowed();
  });
  document.addEventListener("account-cleared", () => {
    accountReady = false;
    pendingToken = "";
  });
  if (document.body.dataset.authState === "authenticated") {
    accountReady = true;
    void registerIfAllowed();
  }
}
