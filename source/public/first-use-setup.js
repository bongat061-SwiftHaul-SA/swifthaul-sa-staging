(() => {
  const app = document.body.dataset.app || "customer";
  const stateKey = "swifthaul-first-use-setup-v2-" + app;
  let dialog = null, status = null;
  const appGuidance = {
    customer: { notifications: "Get booking, payment and delivery updates. Location helps with pickup and drop-off maps.", location: "Helps show nearby pickup and drop-off points; you can still enter addresses manually." },
    driver: { notifications: "Get job and dispatch updates promptly. Location supports navigation and active-delivery tools.", location: "Supports navigation and delivery location features. Live sharing starts only when you choose it for an active delivery." },
    company: { notifications: "Stay informed about new bookings and dispatch activity. Location supports map and dispatch views.", location: "Supports map and dispatch views on this device; Company Admin does not continuously track you." }
  };
  const guidance = appGuidance[app] || appGuidance.customer;
  const supportedPush = () => "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
  function readState() {
    try {
      const saved = JSON.parse(localStorage.getItem(stateKey) || "null");
      return saved && typeof saved === "object" ? saved : {};
    } catch { return {}; }
  }
  function saveState(next) {
    try { localStorage.setItem(stateKey, JSON.stringify(next)); } catch {}
  }
  function completePrompt(name, choice) {
    const state = readState();
    state[name] = { choice, completedAt: new Date().toISOString() };
    saveState(state);
  }
  function isComplete() {
    const state = readState();
    return !!state.notifications && !!state.location;
  }
  function finish() {
    close();
    document.dispatchEvent(new CustomEvent("swifthaul:first-use-setup-complete"));
  }
  function close() { if (dialog) dialog.remove(); dialog = null; }
  function build(force = false) {
    if (dialog || document.body.dataset.guestPreview === "true") return;
    if (force) {
      const saved = readState();
      if (saved.notifications?.choice === "deferred") delete saved.notifications;
      if (saved.location?.choice === "deferred") delete saved.location;
      saveState(saved);
    }
    const state = readState();
    if (supportedPush() && Notification.permission !== "default" && !state.notifications) {
      completePrompt("notifications", Notification.permission === "granted" ? "already-granted" : "denied");
    }
    if (isComplete()) { finish(); return; }
    dialog = document.createElement("section");
    dialog.id = "swifthaul-first-use-setup";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "swifthaul-setup-title");
    dialog.style.cssText = "position:fixed;inset:0;z-index:15000;display:grid;place-items:center;padding:18px;background:rgba(3,7,12,.78);backdrop-filter:blur(7px)";
    const panel = document.createElement("div");
    panel.style.cssText = "width:min(460px,100%);max-height:min(88dvh,680px);overflow:auto;padding:24px;border:1px solid #8995a4;border-radius:20px;background:linear-gradient(145deg,#202833,#10151d);color:#f4f6f8;box-shadow:0 24px 80px rgba(0,0,0,.55);font-family:inherit";
    const title = document.createElement("h2"); title.id = "swifthaul-setup-title"; title.textContent = "Set up your SwiftHaul device"; title.style.cssText = "margin:0 0 8px;font-size:21px";
    const intro = document.createElement("p"); intro.textContent = "Recommended for SwiftHaul to work as intended. Without these permissions, some app features may be limited or less reliable."; intro.style.cssText = "margin:0 0 14px;color:#c3ccd6;font-size:13px;line-height:1.5";
    const actions = document.createElement("div"); actions.style.cssText = "display:grid;gap:10px";
    const makeButton = (label, primary=false) => { const b=document.createElement("button"); b.type="button"; b.textContent=label; b.style.cssText="width:100%;padding:13px 15px;border:1px solid "+(primary?"#d4dbe3":"#667383")+";border-radius:12px;background:"+(primary?"#cbd2da":"#26313e")+";color:"+(primary?"#111820":"#f4f6f8")+";font-weight:800;cursor:pointer"; return b; };
    const notifyInfo = document.createElement("p"); notifyInfo.textContent = guidance.notifications; notifyInfo.style.cssText = "margin:0;color:#aeb9c6;font-size:12px;line-height:1.4";
    const notify = makeButton("Enable notifications", true);
    const locationInfo = document.createElement("p"); locationInfo.textContent = guidance.location; locationInfo.style.cssText = "margin:4px 0 0;color:#aeb9c6;font-size:12px;line-height:1.4";
    const locate = makeButton("Enable location");
    const skip = makeButton("Continue to app");
    const stateNow = readState();
    if (stateNow.notifications) { notify.disabled = true; notify.textContent = "Notification choice saved"; }
    if (stateNow.location) { locate.disabled = true; locate.textContent = "Location choice saved"; }
    status = document.createElement("p"); status.setAttribute("role","status"); status.setAttribute("aria-live","polite"); status.style.cssText="min-height:18px;margin:4px 0 0;color:#c5ced8;font-size:12px;line-height:1.5";
    const note = document.createElement("p"); note.textContent = "Your choices are saved on this device and won't be asked again on every app launch. You can change permissions later in your device settings."; note.style.cssText="margin:12px 0 0;color:#9eabb9;font-size:11px;line-height:1.5";
    notify.addEventListener("click", () => {
      const nativePush = window.swiftHaulNativePush;
      if (nativePush?.isNative) {
        notify.disabled = true;
        status.textContent = "Requesting Android notification permission…";
        nativePush.enableFromUserGesture().then(result => {
          status.textContent = result.message;
          if (result.granted) {
            completePrompt("notifications", "granted");
            notify.textContent = "Notification choice saved";
          } else {
            completePrompt("notifications", "denied");
            notify.textContent = "Notification choice saved";
          }
        }).catch(() => {
          notify.disabled = false;
          status.textContent = "Could not enable native notifications. Check Android app settings and try again.";
        });
        return;
      }
      if (!supportedPush()) {
        completePrompt("notifications", "unsupported");
        notify.disabled = true; notify.textContent = "Notifications unavailable";
        status.textContent = "Push notifications are not supported by this browser or device.";
        return;
      }
      if (Notification.permission === "denied") {
        completePrompt("notifications", "denied");
        notify.disabled = true; notify.textContent = "Notification choice saved";
        status.textContent = "Notifications are blocked in device or browser settings. You can enable them there later.";
        return;
      }
      const control = document.querySelector(".push-alert-toggle");
      if (!control) { status.textContent = "Notification setup is still loading. Please try again in a moment."; return; }
      control.click();
      completePrompt("notifications", "requested");
      notify.disabled = true; notify.textContent = "Notification choice saved";
      status.textContent = "Notification permission was requested. You can change it later in device settings.";
    });
    locate.addEventListener("click", async () => {
      const nativeLocation = window.SwiftHaulLocation;
      const getPosition = nativeLocation?.getCurrentPosition
        ? options => nativeLocation.getCurrentPosition(options)
        : options => new Promise((resolve, reject) => {
            if (!navigator.geolocation) { reject(Object.assign(new Error("Location is not supported by this device or browser."), { code: 2 })); return; }
            navigator.geolocation.getCurrentPosition(resolve, reject, options);
          });
      locate.disabled = true; status.textContent = "Requesting location permission…";
      try {
        const position = await getPosition({ enableHighAccuracy: false, maximumAge: 60000, timeout: 30000 });
        window.swiftHaulInitialLocation = { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy, capturedAt: position.timestamp };
        completePrompt("location", "granted");
        status.textContent = "Location permission granted. Location is not being continuously shared.";
        locate.textContent = "Location choice saved";
      } catch (error) {
        if (error.code === 1) {
          completePrompt("location", "denied");
          locate.textContent = "Location choice saved";
          status.textContent = "Location permission was not granted. You can enable it later in Android app settings.";
        } else {
          locate.disabled = false;
          status.textContent = error.code === 3
            ? "Android could not obtain a location fix. Check Location settings and try again."
            : "Location could not be read. Check device Location settings and try again.";
        }
      }
    });
    skip.addEventListener("click", () => {
      const current = readState();
      if (!current.notifications) completePrompt("notifications", "deferred");
      if (!current.location) completePrompt("location", "deferred");
      finish();
    });
    actions.append(notifyInfo, notify, locationInfo, locate, skip); panel.append(title,intro,actions,status,note); dialog.append(panel); document.body.append(dialog);
    dialog.addEventListener("click", e => { if (e.target === dialog) skip.click(); });
    if (supportedPush() && Notification.permission === "granted") {
      const control = document.querySelector(".push-alert-toggle");
      if (control) control.click();
    }
  }
  const style = document.createElement("style");
  style.textContent = ".push-alert-toggle,.push-alert-test{display:none!important}";
  document.head.append(style);
  document.addEventListener("account-ready", () => { window.setTimeout(build, 0); });
  document.addEventListener("account-cleared", close);
  document.addEventListener("guest-preview", close);
  window.SwiftHaulFirstUseSetup = { reopenDeferred: () => build(true), isComplete, read: readState };
})();