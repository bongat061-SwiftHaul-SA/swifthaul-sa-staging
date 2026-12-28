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
  const tokenOwnerKey = "swifthaul-native-fcm-token-owner-v1-" + appKey;
  const unregisterKey = "swifthaul-native-fcm-unregister-v1-" + appKey;
  const installationKey = "swifthaul-installation-id-v1-" + appKey;
  let accountReady = false;
  let currentSession = null;
  let pendingToken = "";
  let pendingUnregister = null;
  let registering = false;
  let listenersReady = false;
  let lifecycle = 0;
  let consentWriteBlocked = false;

  const api = () => window.swiftHaulSupabase;

  function readSetup() {
    try {
      const value = JSON.parse(localStorage.getItem(consentKey) || "null");
      return value && typeof value === "object" ? value : {};
    } catch { return {}; }
  }
  function hasConsent() { return !consentWriteBlocked && readSetup().notifications === "granted"; }
  function writeConsent(value) {
    const setup = readSetup();
    setup.notifications = value;
    try {
      localStorage.setItem(consentKey, JSON.stringify(setup));
      consentWriteBlocked = false;
      return true;
    } catch {
      consentWriteBlocked = true;
      return false;
    }
  }
  function readToken() {
    try { return localStorage.getItem(tokenKey) || ""; } catch { return ""; }
  }
  function readTokenOwner() {
    try { return localStorage.getItem(tokenOwnerKey) || ""; } catch { return ""; }
  }
  function writeToken(token, userId) {
    if (typeof userId !== "string" || !userId.trim()) return false;
    try {
      localStorage.setItem(tokenKey, token);
      localStorage.setItem(tokenOwnerKey, userId);
      return localStorage.getItem(tokenKey) === token &&
        localStorage.getItem(tokenOwnerKey) === userId;
    } catch { return false; }
  }
  function clearToken() {
    try {
      localStorage.removeItem(tokenKey);
      localStorage.removeItem(tokenOwnerKey);
    } catch {}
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
  function readPendingUnregister() {
    try {
      const value = JSON.parse(localStorage.getItem(unregisterKey) || "null");
      if (!value || typeof value !== "object" || value.appId !== appId ||
          !(value.userId === null || (typeof value.userId === "string" && value.userId.trim())) ||
          typeof value.token !== "string" || value.token.length < 20) {
        if (value !== null) localStorage.removeItem(unregisterKey);
        return null;
      }
      return { appId: value.appId, userId: value.userId, token: value.token };
    } catch {
      try { localStorage.removeItem(unregisterKey); } catch {}
      return null;
    }
  }
  function hasPendingUnregister() {
    const saved = readPendingUnregister();
    pendingUnregister = saved || pendingUnregister;
    return Boolean(pendingUnregister);
  }
  function queuePendingUnregister(token, userId) {
    if (typeof token !== "string" || token.length < 20 ||
        !(userId === null || (typeof userId === "string" && userId.trim()))) return false;
    const existing = readPendingUnregister() || pendingUnregister;
    if (existing && (existing.appId !== appId ||
        existing.userId !== userId || existing.token !== token)) {
      console.warn("SwiftHaul retained an earlier account's pending notification cleanup.");
      return false;
    }
    const record = { appId, userId, token };
    pendingUnregister = record;
    try {
      localStorage.setItem(unregisterKey, JSON.stringify(record));
      return true;
    } catch {
      console.warn("SwiftHaul notification cleanup could not be saved on this device.");
      return false;
    }
  }
  function clearPendingUnregister(record) {
    const current = readPendingUnregister() || pendingUnregister;
    if (!current || current.appId !== record.appId ||
        current.userId !== record.userId || current.token !== record.token) return;
    try { localStorage.removeItem(unregisterKey); } catch {}
    pendingUnregister = null;
    if (readToken() === record.token) clearToken();
  }
  async function retryPendingUnregister() {
    const pending = readPendingUnregister() || pendingUnregister;
    pendingUnregister = pending;
    if (!pending) return false;
    if (typeof pending.userId !== "string" || !pending.userId.trim()) return false;
    const session = await getSession();
    if (!session || session.user.id !== pending.userId) return false;
    const removed = await unregisterToken(pending.token, session);
    if (removed) clearPendingUnregister(pending);
    return removed;
  }
  function currentAttempt(epoch, userId, installationId) {
    return accountReady && lifecycle === epoch && hasConsent() && !hasPendingUnregister() &&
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
      const previousToken = readToken();
      if (previousToken && previousToken !== token) {
        queuePendingUnregister(previousToken, readTokenOwner() || null);
        await retryPendingUnregister();
        if (hasPendingUnregister()) return;
      }
      // Persist the token and its original account before the server can register it.
      // If local storage is unavailable, do not create an untraceable server token.
      if (!writeToken(token, userId)) {
        console.warn("SwiftHaul could not safely save native notification ownership on this device.");
        return;
      }
      const registered = await invokeTokenAction("register", token, session);
      if (!registered) {
        if (currentAttempt(epoch, userId, installationId)) {
          pendingToken = token;
        } else {
          queuePendingUnregister(token, userId);
          await retryPendingUnregister();
        }
        console.warn("SwiftHaul native notification registration is pending.");
        return;
      }
      if (!currentAttempt(epoch, userId, installationId)) {
        queuePendingUnregister(token, userId);
        await retryPendingUnregister();
        return;
      }
      pendingToken = "";
    } catch {
      if (currentAttempt(epoch, userId, installationId)) {
        pendingToken = token;
      } else {
        queuePendingUnregister(token, session?.user?.id || readTokenOwner() || null);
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
    if (!accountReady || registering || !hasConsent() || hasPendingUnregister()) return;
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
      if (accountReady && hasConsent() && !hasPendingUnregister() &&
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
      if (!writeConsent("denied")) {
        return { granted: false, message: "Android notification permission was not granted, but your choice could not be saved. Native registration is blocked until setup can be saved successfully." };
      }
      return { granted: false, choice: "denied", message: "Notification permission was not granted. You can enable it later in Android settings." };
    }
    // Save SwiftHaul consent before Android can emit the asynchronous token callback.
    if (!writeConsent("granted")) {
      return { granted: false, choice: "deferred", message: "Your notification choice could not be saved. Please try again." };
    }
    lifecycle += 1;
    await retryPendingUnregister();
    if (hasPendingUnregister()) {
      return { granted: true, message: "Your notification choice is saved. Previous account cleanup is still retrying before this device can register again." };
    }
    try {
      await PushNotifications.register();
      return { granted: true, message: "Native notifications are enabled on this device." };
    } catch {
      const saved = writeConsent("deferred");
      lifecycle += 1;
      return { granted: false, choice: "deferred", message: saved
        ? "Android could not finish notification setup. You can retry from Account."
        : "Android could not finish notification setup, and the deferred choice could not be saved. Native registration is blocked until setup can be saved successfully." };
    }
  }

  async function disableFromUserGesture() {
    if (!writeConsent("disabled")) {
      return {
        disabled: false,
        cleanupPending: hasPendingUnregister(),
        message: "Your notification opt-out could not be saved on this device. Notifications have not been confirmed as turned off; please try again."
      };
    }
    lifecycle += 1;
    pendingToken = "";
    const session = currentSession || await getSession();
    const token = readToken();
    if (token) {
      queuePendingUnregister(token, session?.user?.id || readTokenOwner() || null);
      await retryPendingUnregister();
    }
    return {
      disabled: true,
      cleanupPending: hasPendingUnregister(),
      message: hasPendingUnregister()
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
        queuePendingUnregister(token, currentSession?.user?.id || readTokenOwner() || null);
        await retryPendingUnregister();
      }
    }
    currentSession = nextSession;
    accountReady = true;
    if (hasPendingUnregister() && pendingUnregister.userId !== nextSession.user.id) return;
    if (!hasConsent() && readToken() && !hasPendingUnregister()) {
      queuePendingUnregister(readToken(), readTokenOwner() || null);
      await retryPendingUnregister();
    }
    if (hasConsent() && !hasPendingUnregister()) void registerIfAllowed();
  });

  document.addEventListener("account-cleared", () => {
    const previousSession = currentSession;
    const token = readToken();
    lifecycle += 1;
    accountReady = false;
    currentSession = null;
    pendingToken = "";
    if (token) {
      queuePendingUnregister(token, previousSession?.user?.id || readTokenOwner() || null);
      void retryPendingUnregister();
    }
  });

  window.addEventListener("online", async () => {
    await retryPendingUnregister();
    if (accountReady && hasConsent() && !hasPendingUnregister()) void registerIfAllowed();
  });
}
