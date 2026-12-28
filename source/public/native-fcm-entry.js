import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";

declareNativePush();

function declareNativePush() {
  if (!Capacitor.isNativePlatform()) return;
  const appId = __SWIFTHAUL_APP_ID__;
  const appKey = ({
    "za.co.swifthaul.customer": "customer",
    "za.co.swifthaul.driver": "driver",
    "za.co.swifthaul.company": "company"
  })[appId];
  if (!appKey) {
    console.warn("SwiftHaul native notifications: unknown app registration.");
    return;
  }

  const consentKey = "swifthaul-device-setup-v2-" + appKey;
  const tokenKey = "swifthaul-native-fcm-token-v1-" + appKey;
  const installationKey = "swifthaul-installation-id-v1-" + appKey;
  let accountReady = false;
  let currentSession = null;
  let pendingToken = "";
  let pendingUnregister = null;
  let registering = false;
  let listenersReady = false;
  let lifecycle = 0;

  const api = () => window.swiftHaulSupabase;

  function readSetup() {
    try {
      const value = JSON.parse(localStorage.getItem(consentKey) || "null");
      return value && typeof value === "object" ? value : {};
    } catch { return {}; }
  }
  function hasConsent() { return readSetup().notifications === "granted"; }
  function writeConsent(value) {
    const setup = readSetup();
    setup.notifications = value;
    try { localStorage.setItem(consentKey, JSON.stringify(setup)); return true; }
    catch { return false; }
  }
  function readToken() {
    try { return localStorage.getItem(tokenKey) || ""; } catch { return ""; }
  }
  function writeToken(token) {
    try { localStorage.setItem(tokenKey, token); } catch {}
  }
  function clearToken() {
    try { localStorage.removeItem(tokenKey); } catch {}
  }
  function getInstallationId() {
    try {
      let value = localStorage.getItem(installationKey);
      if (!value) {
        value = globalThis.crypto?.randomUUID?.() ||
          "sh-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
        localStorage.setItem(installationKey, value);
      }
      return value;
    } catch { return ""; }
  }
  async function getSession() {
    const client = api();
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session?.access_token || !data?.session?.user?.id) return null;
    return data.session;
  }
  async function invokeTokenAction(action, token, session) {
    if (!token || !session?.access_token) return false;
    const client = api();
    if (!client) return false;
    const { data, error } = await client.functions.invoke("push-notifications", {
      body: { action, app_id: appId, token },
      headers: { Authorization: "Bearer " + session.access_token }
    });
    return !error && !data?.error && data?.success === true;
  }
  async function unregisterToken(token, session) {
    if (!token) return true;
    if (!session?.access_token) return false;
    try { return await invokeTokenAction("unregister", token, session); }
    catch {
      console.warn("SwiftHaul native notification removal could not be confirmed.");
      return false;
    }
  }
  async function retryPendingUnregister() {
    if (!pendingUnregister) return;
    const pending = pendingUnregister;
    const removed = await unregisterToken(pending.token, pending.session);
    if (removed && pendingUnregister === pending) {
      pendingUnregister = null;
      if (readToken() === pending.token) clearToken();
    }
  }
  function currentAttempt(epoch, userId, installationId) {
    return accountReady && lifecycle === epoch && hasConsent() && !pendingUnregister &&
      currentSession?.user?.id === userId &&
      getInstallationId() === installationId;
  }

  async function saveToken(token) {
    if (typeof token !== "string" || token.length < 20 || !hasConsent()) return;
    if (!accountReady || !currentSession?.access_token) {
      pendingToken = token;
      return;
    }
    const epoch = lifecycle;
    const userId = currentSession.user.id;
    const installationId = getInstallationId();
    const session = await getSession();
    if (!session || session.user.id !== userId || !currentAttempt(epoch, userId, installationId)) return;
    if (!installationId) {
      console.warn("SwiftHaul native notification setup needs device storage.");
      return;
    }
    try {
      const registered = await invokeTokenAction("register", token, session);
      if (!registered) {
        if (currentAttempt(epoch, userId, installationId)) {
          pendingToken = token;
        } else {
          pendingUnregister = { token, session };
          await retryPendingUnregister();
        }
        console.warn("SwiftHaul native notification registration is pending.");
        return;
      }
      if (!currentAttempt(epoch, userId, installationId)) {
        pendingUnregister = { token, session };
        await retryPendingUnregister();
        return;
      }
      writeToken(token);
      pendingToken = "";
    } catch {
      if (currentAttempt(epoch, userId, installationId)) {
        pendingToken = token;
      } else {
        pendingUnregister = { token, session };
        await retryPendingUnregister();
      }
      console.warn("SwiftHaul native notification registration is pending.");
    }
  }

  function allowedDestination(data) {
    const route = String(data?.route_key || "");
    const routes = {
      "za.co.swifthaul.customer": {
        home: "home", booking: "book", orders: "activity", tracking: "tracking"
      },
      "za.co.swifthaul.driver": { home: "home" },
      "za.co.swifthaul.company": { home: "home", automation: "automation" }
    };
    const page = routes[appId]?.[route];
    if (page) return { page };

    const legacy = data?.deep_link || data?.url || data?.link;
    if (appId === "za.co.swifthaul.company" && typeof legacy === "string") {
      try {
        const target = new URL(legacy, window.location.href);
        if (target.origin === window.location.origin &&
            target.pathname.endsWith("/index.html") &&
            target.searchParams.get("page") === "automation" &&
            [...target.searchParams.keys()].every(key => key === "page")) {
          return { page: "automation" };
        }
      } catch {}
    }
    return null;
  }
  function openNotification(data) {
    const destination = allowedDestination(data);
    if (!destination) return;
    const target = new URL("./index.html", window.location.href);
    target.searchParams.set("page", destination.page);
    const waybill = String(data?.waybill || "");
    if (destination.page === "tracking" && /^[A-Za-z0-9-]{1,40}$/.test(waybill)) {
      target.searchParams.set("waybill", waybill);
    }
    window.location.assign(target.pathname + target.search);
  }

  async function installListeners() {
    if (listenersReady) return;
    listenersReady = true;
    await PushNotifications.addListener("registration", ({ value }) => {
      if (typeof value === "string" && value.length >= 20 && hasConsent()) void saveToken(value);
    });
    await PushNotifications.addListener("registrationError", () => {
      console.warn("SwiftHaul native notification registration failed.");
    });
    await PushNotifications.addListener("pushNotificationReceived", notification => {
      document.dispatchEvent(new CustomEvent("swifthaul:native-push-received", {
        detail: { notification, appId }
      }));
    });
    await PushNotifications.addListener("pushNotificationActionPerformed", action => {
      document.dispatchEvent(new CustomEvent("swifthaul:native-push-opened", {
        detail: { notification: action.notification, appId }
      }));
      openNotification(action.notification?.data || {});
    });
  }

  async function registerIfAllowed() {
    if (!accountReady || registering || !hasConsent() || pendingUnregister) return;
    registering = true;
    const epoch = lifecycle;
    const userId = currentSession?.user?.id;
    const installationId = getInstallationId();
    try {
      await installListeners();
      if (!currentAttempt(epoch, userId, installationId)) return;
      const permission = await PushNotifications.checkPermissions();
      if (!currentAttempt(epoch, userId, installationId) || permission.receive !== "granted") return;
      await PushNotifications.register();
      if (pendingToken && currentAttempt(epoch, userId, installationId)) await saveToken(pendingToken);
    } catch {
      console.warn("SwiftHaul could not refresh native notification registration.");
    } finally {
      registering = false;
      if (accountReady && hasConsent() && !pendingUnregister &&
          currentSession?.user?.id && currentSession.user.id !== userId) {
        void registerIfAllowed();
      }
    }
  }

  async function enableFromUserGesture() {
    await installListeners();
    let permission = await PushNotifications.checkPermissions();
    if (permission.receive !== "granted") permission = await PushNotifications.requestPermissions();
    if (permission.receive !== "granted") {
      writeConsent("denied");
      return { granted: false, message: "Notification permission was not granted. You can enable it later in Android settings." };
    }
    // Save SwiftHaul consent before Android can emit the asynchronous token callback.
    if (!writeConsent("granted")) {
      return { granted: false, message: "Your notification choice could not be saved. Please try again." };
    }
    lifecycle += 1;
    await retryPendingUnregister();
    if (pendingUnregister) {
      return { granted: true, message: "Your notification choice is saved. Previous account cleanup is still retrying before this device can register again." };
    }
    try {
      await PushNotifications.register();
      return { granted: true, message: "Native notifications are enabled on this device." };
    } catch {
      writeConsent("deferred");
      lifecycle += 1;
      return { granted: false, message: "Android could not finish notification setup. You can retry from Account." };
    }
  }

  async function disableFromUserGesture() {
    writeConsent("disabled");
    lifecycle += 1;
    pendingToken = "";
    const session = currentSession || await getSession();
    const token = readToken();
    if (token) {
      pendingUnregister = { token, session };
      await retryPendingUnregister();
    }
    return {
      disabled: true,
      cleanupPending: Boolean(pendingUnregister),
      message: pendingUnregister
        ? "Notifications are disabled. Device registration cleanup will retry when the connection is available."
        : "SwiftHaul notifications are turned off on this device."
    };
  }

  window.swiftHaulNativePush = { isNative: true, enableFromUserGesture, disableFromUserGesture };

  document.addEventListener("account-ready", async () => {
    const nextSession = await getSession();
    if (!nextSession) return;
    await retryPendingUnregister();
    if (currentSession?.user?.id && currentSession.user.id !== nextSession.user.id) {
      lifecycle += 1;
      pendingToken = "";
      const token = readToken();
      if (token) {
        pendingUnregister = { token, session: currentSession };
        await retryPendingUnregister();
      }
    }
    currentSession = nextSession;
    accountReady = true;
    if (pendingUnregister && pendingUnregister.session?.user?.id !== nextSession.user.id) return;
    if (!hasConsent() && readToken() && !pendingUnregister) {
      pendingUnregister = { token: readToken(), session: currentSession };
      await retryPendingUnregister();
    }
    if (hasConsent() && !pendingUnregister) void registerIfAllowed();
  });

  document.addEventListener("account-cleared", () => {
    const previousSession = currentSession;
    const token = readToken();
    lifecycle += 1;
    accountReady = false;
    currentSession = null;
    pendingToken = "";
    if (token) {
      pendingUnregister = { token, session: previousSession };
      void retryPendingUnregister();
    }
  });

  window.addEventListener("online", async () => {
    await retryPendingUnregister();
    if (accountReady && hasConsent() && !pendingUnregister) void registerIfAllowed();
  });
}
