(() => {
  const app = document.body.dataset.app || "customer";
  let dialog = null, status = null, busy = false;
  const labels = {
    customer: "Use location to make pickup and drop-off easier. You can still enter an address manually.",
    driver: "Allow location so you can use delivery location features. Live sharing with a customer or dispatch team will still require you to start it for an active delivery.",
    company: "Allow location for map and dispatch views on this device. Company Admin will not continuously track your location."
  };
  const supportedPush = () => Boolean(window.SwiftHaulNative?.isNative) || ("Notification" in window && "serviceWorker" in navigator && "PushManager" in window);
  function close() { if (dialog) dialog.remove(); dialog = null; }
  function build() {
    if (dialog || document.body.dataset.guestPreview === "true") return;
    const key = "swifthaul-first-use-setup-" + app;
    try { if (localStorage.getItem(key) === "seen") { document.dispatchEvent(new CustomEvent("swifthaul:first-use-setup-complete")); return; } } catch {}
    dialog = document.createElement("section");
    dialog.id = "swifthaul-first-use-setup";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "swifthaul-setup-title");
    dialog.style.cssText = "position:fixed;inset:0;z-index:15000;display:grid;place-items:center;padding:18px;background:rgba(3,7,12,.78);backdrop-filter:blur(7px)";
    const panel = document.createElement("div");
    panel.style.cssText = "width:min(460px,100%);max-height:min(88dvh,680px);overflow:auto;padding:24px;border:1px solid #8995a4;border-radius:20px;background:linear-gradient(145deg,#202833,#10151d);color:#f4f6f8;box-shadow:0 24px 80px rgba(0,0,0,.55);font-family:inherit";
    const title = document.createElement("h2"); title.id = "swifthaul-setup-title"; title.textContent = "Set up your SwiftHaul device"; title.style.cssText = "margin:0 0 8px;font-size:21px";
    const intro = document.createElement("p"); intro.textContent = "A couple of optional permissions can make your SwiftHaul experience smoother."; intro.style.cssText = "margin:0 0 18px;color:#c3ccd6;font-size:13px;line-height:1.6";
    const actions = document.createElement("div"); actions.style.cssText = "display:grid;gap:10px";
    const makeButton = (label, primary=false) => { const b=document.createElement("button"); b.type="button"; b.textContent=label; b.style.cssText="width:100%;padding:13px 15px;border:1px solid "+(primary?"#d4dbe3":"#667383")+";border-radius:12px;background:"+(primary?"#cbd2da":"#26313e")+";color:"+(primary?"#111820":"#f4f6f8")+";font-weight:800;cursor:pointer"; return b; };
    const notify = makeButton("Enable notifications", true);
    const locate = makeButton("Enable location");
    const skip = makeButton("Skip for now");
    status = document.createElement("p"); status.setAttribute("role","status"); status.setAttribute("aria-live","polite"); status.style.cssText="min-height:18px;margin:4px 0 0;color:#c5ced8;font-size:12px;line-height:1.5";
    const note = document.createElement("p"); note.textContent = "You can continue without either permission. Your device or browser will ask before granting access."; note.style.cssText="margin:12px 0 0;color:#9eabb9;font-size:11px;line-height:1.5";
    notify.addEventListener("click", async () => {
      if (!supportedPush()) { status.textContent = "Push notifications are not supported by this browser or device."; return; }
      notify.disabled = true;
      try {
        if (window.SwiftHaulNative?.isNative) {
          await window.SwiftHaulNative.enableNotifications();
          status.textContent = "Notifications are enabled and this device is registered with SwiftHaul.";
          notify.textContent = "Notifications enabled";
        } else {
          if (Notification.permission === "denied") throw new Error("Notifications are blocked in browser settings. Allow them there, then return to SwiftHaul.");
          const control = document.querySelector(".push-alert-toggle");
          if (!control) throw new Error("Notification setup is still loading. Please try again in a moment.");
          control.click();
          status.textContent = "Notification setup started. Follow your browser's permission prompt.";
        }
      } catch (error) { status.textContent = error.message || "Could not enable notifications."; }
      finally { notify.disabled = false; }
    });
    locate.addEventListener("click", () => {
      if (!navigator.geolocation && !window.SwiftHaulNative?.isNative) { status.textContent = "Location is not supported by this device or browser."; return; }
      locate.disabled = true; status.textContent = "Requesting location permission…";
      const options = { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 };
      const request = window.SwiftHaulNative?.isNative
        ? window.SwiftHaulNative.requestLocation(options)
        : new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));
      request.then(position => {
        window.swiftHaulInitialLocation = { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy, capturedAt: position.timestamp };
        status.textContent = "Location permission granted on this device. Location is not being continuously shared.";
        locate.textContent = "Location enabled";
      }).catch(error => {
        status.textContent = error.code === 1 ? "Location permission was not granted. You can enable it later in device settings." : (error.message || "Could not get a location fix. Check device location settings and try again.");
      }).finally(() => { locate.disabled = false; });
    });
    skip.addEventListener("click", () => { try { localStorage.setItem(key,"seen"); } catch { try { sessionStorage.setItem(key,"seen"); } catch {} } close(); document.dispatchEvent(new CustomEvent("swifthaul:first-use-setup-complete")); });
    actions.append(notify, locate, skip); panel.append(title,intro,actions,status,note); dialog.append(panel); document.body.append(dialog);
    dialog.addEventListener("click", e => { if (e.target === dialog) skip.click(); });
    if (!window.SwiftHaulNative?.isNative && supportedPush() && Notification.permission === "granted") {
      const control = document.querySelector(".push-alert-toggle");
      if (control) { control.click(); status.textContent = "Your existing notification permission is allowed. Refreshing this device's subscription."; }
    }
  }
  const style = document.createElement("style");
  style.textContent = ".push-alert-toggle,.push-alert-test{display:none!important}";
  document.head.append(style);
  document.addEventListener("account-ready", () => { window.setTimeout(build, 0); });
  document.addEventListener("account-cleared", close);
  document.addEventListener("guest-preview", close);
})();