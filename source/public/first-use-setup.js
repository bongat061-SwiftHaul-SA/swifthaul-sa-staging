(() => {
  const app = document.body.dataset.app || "customer";
  const storageKey = "swifthaul-device-setup-v2-" + app;
  const legacyKey = "swifthaul-first-use-setup-" + app;
  const labels = {
    customer: "Use location to make pickup and drop-off easier. You can still enter an address manually.",
    driver: "Allow location so you can use delivery location features. Live sharing with a customer or dispatch team will still require you to start it for an active delivery.",
    company: "Allow location for map and dispatch views on this device. Company Admin will not continuously track your location."
  };
  let dialog = null;
  let choices = { notifications: null, location: null };
  let status = null;
  let busy = false;

  function readChoices() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (saved && typeof saved === "object") {
        return {
          notifications: typeof saved.notifications === "string" ? saved.notifications : null,
          location: typeof saved.location === "string" ? saved.location : null
        };
      }
    } catch {}
    try {
      if (sessionStorage.getItem(legacyKey) === "seen") {
        const migrated = { notifications: "deferred", location: "deferred" };
        localStorage.setItem(storageKey, JSON.stringify(migrated));
        return migrated;
      }
    } catch {}
    return { notifications: null, location: null };
  }

  function saveChoice(name, value) {
    choices[name] = value;
    try { localStorage.setItem(storageKey, JSON.stringify(choices)); } catch {}
    updateButtons();
  }

  function hasPendingChoice() {
    return !choices.notifications || !choices.location;
  }

  function updateButtons() {
    if (!dialog) return;
    const notify = dialog.querySelector("[data-setup-notifications]");
    const locate = dialog.querySelector("[data-setup-location]");
    const disable = dialog.querySelector("[data-setup-notifications-disable]");
    if (notify) notify.textContent = choices.notifications
      ? "Notifications · " + choices.notifications + " (review)"
      : "Enable notifications";
    if (locate) locate.textContent = choices.location
      ? "Location · " + choices.location + " (review)"
      : "Enable location";
    if (disable) disable.hidden = !(window.swiftHaulNativePush?.isNative && choices.notifications === "granted");
  }

  function close() {
    if (dialog) dialog.remove();
    dialog = null;
    status = null;
  }

  function makeButton(label, primary = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.style.cssText = "width:100%;padding:13px 15px;border:1px solid " +
      (primary ? "#d4dbe3" : "#667383") + ";border-radius:12px;background:" +
      (primary ? "#cbd2da" : "#26313e") + ";color:" +
      (primary ? "#111820" : "#f4f6f8") +
      ";font-weight:800;cursor:pointer";
    return button;
  }

  function ensureReopenControl() {
    const host = document.querySelector("#settings, #account-details");
    if (!host || host.querySelector("[data-open-device-setup]")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quiet";
    button.dataset.openDeviceSetup = "true";
    button.textContent = "Device permissions & setup";
    button.addEventListener("click", () => build(true));
    host.append(button);
  }

  async function enableNotifications() {
    if (busy || !status) return;
    busy = true;
    const button = dialog.querySelector("[data-setup-notifications]");
    button.disabled = true;
    status.textContent = "Requesting notification permission…";
    try {
      const nativePush = window.swiftHaulNativePush;
      const nativePlatform = Boolean(window.Capacitor?.isNativePlatform?.());
      if (nativePlatform && !nativePush?.isNative) {
        saveChoice("notifications", "unavailable");
        status.textContent = "Native notifications are not connected in this app build yet. You can review device setup later from Account.";
        return;
      }
      if (nativePush?.isNative && typeof nativePush.enableFromUserGesture === "function") {
        const result = await nativePush.enableFromUserGesture();
        if (!result?.granted) {
          saveChoice("notifications", "denied");
          status.textContent = result?.message || "Notification permission was not granted. You can review it later in Android app settings.";
          return;
        }
        saveChoice("notifications", "granted");
        status.textContent = result.message || "Native notifications are enabled on this device.";
        return;
      }

      const supported = "Notification" in window &&
        "serviceWorker" in navigator && "PushManager" in window;
      if (!supported) {
        saveChoice("notifications", "unavailable");
        status.textContent = "Push notifications are not supported in this browser. You can review device setup later from Account.";
        return;
      }
      if (Notification.permission === "denied") {
        saveChoice("notifications", "denied");
        status.textContent = "Notifications are blocked in browser settings. Allow them there, then review device setup again.";
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission === "denied") {
        saveChoice("notifications", "denied");
        status.textContent = "Notification permission was not granted. You can change it later in device or browser settings.";
        return;
      }
      if (permission !== "granted") {
        saveChoice("notifications", "deferred");
        status.textContent = "Notification permission was deferred. You can return to Device permissions & setup later.";
        return;
      }
      const control = document.querySelector(".push-alert-toggle");
      if (!control) throw new Error("Notification setup is still loading. Please try again.");
      control.click();
      saveChoice("notifications", "granted");
      status.textContent = "Notification permission is granted. SwiftHaul is refreshing this account's browser subscription.";
    } catch (error) {
      status.textContent = error?.message || "Notification setup could not be completed. You can retry from Account.";
    } finally {
      busy = false;
      if (button) button.disabled = false;
    }
  }

  async function disableNotifications() {
    if (busy || !status) return;
    const nativePush = window.swiftHaulNativePush;
    if (!nativePush?.isNative || typeof nativePush.disableFromUserGesture !== "function") {
      status.textContent = "To turn off browser notifications, use your browser or device notification settings.";
      return;
    }
    busy = true;
    const button = dialog.querySelector("[data-setup-notifications-disable]");
    if (button) button.disabled = true;
    try {
      // Persist withdrawal before attempting network token cleanup.
      saveChoice("notifications", "disabled");
      const result = await nativePush.disableFromUserGesture();
      status.textContent = result?.message || "SwiftHaul notifications are turned off on this device.";
    } catch {
      status.textContent = "Notifications are disabled in SwiftHaul. Device registration cleanup will be retried when you sign in again.";
    } finally {
      busy = false;
      if (button) button.disabled = false;
      updateButtons();
    }
  }

  async function enableLocation() {
    if (busy || !status) return;
    busy = true;
    const button = dialog.querySelector("[data-setup-location]");
    button.disabled = true;
    status.textContent = "Requesting location permission…";
    const nativeLocation = window.SwiftHaulLocation;
    const getPosition = nativeLocation?.getCurrentPosition
      ? options => nativeLocation.getCurrentPosition(options)
      : options => new Promise((resolve, reject) => {
          if (!navigator.geolocation) {
            reject(Object.assign(new Error("Location is not supported by this device or browser."), { code: 2 }));
            return;
          }
          navigator.geolocation.getCurrentPosition(resolve, reject, options);
        });
    try {
      const position = await getPosition({
        enableHighAccuracy: false,
        maximumAge: 60000,
        timeout: 30000
      });
      window.swiftHaulInitialLocation = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        capturedAt: position.timestamp
      };
      saveChoice("location", "granted");
      status.textContent = "Location permission granted on this device. Location is not being continuously shared.";
    } catch (error) {
      if (error?.code === 1) {
        saveChoice("location", "denied");
        status.textContent = "Location permission was not granted. You can review it later in Android app settings.";
      } else {
        // Position-unavailable and timeout errors are transient; keep this choice retryable.
        status.textContent = error?.code === 3
          ? "Android could not obtain a location fix. Turn on Location and Google Location Accuracy, then try again outdoors or near a window."
          : "Location could not be read. Check device Location settings and try again. You can retry here.";
      }
    } finally {
      busy = false;
      if (button) button.disabled = false;
    }
  }

  function build(force = false) {
    if (dialog || document.body.dataset.guestPreview === "true") return;
    choices = readChoices();
    if (!force && !hasPendingChoice()) {
      document.dispatchEvent(new CustomEvent("swifthaul:first-use-setup-complete"));
      return;
    }

    dialog = document.createElement("section");
    dialog.id = "swifthaul-first-use-setup";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "swifthaul-setup-title");
    dialog.style.cssText = "position:fixed;inset:0;z-index:15000;display:grid;place-items:center;padding:18px;background:rgba(3,7,12,.78);backdrop-filter:blur(7px)";

    const panel = document.createElement("div");
    panel.style.cssText = "width:min(460px,100%);max-height:min(88dvh,680px);overflow:auto;padding:24px;border:1px solid #8995a4;border-radius:20px;background:linear-gradient(145deg,#202833,#10151d);color:#f4f6f8;box-shadow:0 24px 80px rgba(0,0,0,.55);font-family:inherit";
    const title = document.createElement("h2");
    title.id = "swifthaul-setup-title";
    title.textContent = "Set up your SwiftHaul device";
    title.style.cssText = "margin:0 0 8px;font-size:21px";
    const intro = document.createElement("p");
    intro.textContent = "A couple of optional permissions can make your SwiftHaul experience smoother.";
    intro.style.cssText = "margin:0 0 18px;color:#c3ccd6;font-size:13px;line-height:1.6";
    const locationCopy = document.createElement("p");
    locationCopy.textContent = labels[app] || labels.customer;
    locationCopy.style.cssText = "margin:0 0 14px;color:#c3ccd6;font-size:12px;line-height:1.5";

    const actions = document.createElement("div");
    actions.style.cssText = "display:grid;gap:10px";
    const notify = makeButton("Enable notifications", true);
    notify.dataset.setupNotifications = "true";
    const locate = makeButton("Enable location");
    locate.dataset.setupLocation = "true";
    const disable = makeButton("Turn off notifications");
    disable.dataset.setupNotificationsDisable = "true";
    disable.hidden = true;
    const skip = makeButton("Continue to app");
    status = document.createElement("p");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.style.cssText = "min-height:18px;margin:4px 0 0;color:#c5ced8;font-size:12px;line-height:1.5";
    const note = document.createElement("p");
    note.textContent = "You can continue without either permission. Your choices are saved separately on this device.";
    note.style.cssText = "margin:12px 0 0;color:#9eabb9;font-size:11px;line-height:1.5";

    notify.addEventListener("click", enableNotifications);
    disable.addEventListener("click", disableNotifications);
    locate.addEventListener("click", enableLocation);
    skip.addEventListener("click", () => {
      if (!choices.notifications) saveChoice("notifications", "deferred");
      if (!choices.location) saveChoice("location", "deferred");
      close();
      document.dispatchEvent(new CustomEvent("swifthaul:first-use-setup-complete"));
    });

    actions.append(notify, disable, locationCopy, locate, skip);
    panel.append(title, intro, actions, status, note);
    dialog.append(panel);
    document.body.append(dialog);
    dialog.addEventListener("click", event => {
      if (event.target === dialog) skip.click();
    });
    updateButtons();
  }

  const style = document.createElement("style");
  style.textContent = ".push-alert-toggle,.push-alert-test{display:none!important}";
  document.head.append(style);

  window.swiftHaulOpenDeviceSetup = () => build(true);
  document.addEventListener("swifthaul:open-device-setup", () => build(true));
  document.addEventListener("account-ready", () => {
    ensureReopenControl();
    window.setTimeout(() => build(false), 0);
  });
  document.addEventListener("swifthaul:page-change", ensureReopenControl);
  document.addEventListener("account-cleared", close);
  document.addEventListener("guest-preview", close);
  if (document.readyState !== "loading") ensureReopenControl();
  else document.addEventListener("DOMContentLoaded", ensureReopenControl, { once: true });
})();