(() => {
  const app = document.body.dataset.app || "customer";
  const labels = {
    customer: {
      notifications: "Booking, payment and delivery updates",
      location: "Pickup and drop-off maps"
    },
    driver: {
      notifications: "Job offers and dispatch updates",
      location: "Navigation and delivery location tools"
    },
    company: {
      notifications: "Booking and dispatch activity",
      location: "Map and dispatch views"
    }
  }[app] || { notifications: "Service updates", location: "Location features" };

  const make = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (text, primary = false) => {
    const node = make("button", text, "swift-permission-action" + (primary ? " is-primary" : ""));
    node.type = "button";
    return node;
  };
  const stateLabel = value => ({
    granted: "Allowed",
    denied: "Blocked",
    prompt: "Not enabled",
    promptWithRationale: "Not enabled",
    unsupported: "Unavailable",
  }[value] || "Check required");

  function mount() {
    if (document.getElementById("swift-permissions-settings") || document.body.dataset.guestPreview === "true") return;
    let host = null;
    if (app === "customer") host = document.getElementById("settings-content");
    else if (app === "driver") host = document.getElementById("driver-account-settings");
    else host = document.getElementById("account-details");
    if (!host) return;

    const panel = make("details", undefined, "swift-permissions-settings");
    panel.id = "swift-permissions-settings";
    panel.open = false;
    const summary = make("summary");
    const heading = make("span", "Permissions & Notifications", "swift-permissions-title");
    const hint = make("small", "Manage this device's app permissions");
    const summaryText = make("span");
    summaryText.append(heading, hint);
    const plus = make("b", "+", "swift-permissions-plus");
    summary.append(summaryText, plus);

    const intro = make("p", "Recommended for SwiftHaul to work as intended. Some features may be limited if a permission is off.");
    intro.className = "swift-permissions-intro";
    const rows = make("div", undefined, "swift-permissions-rows");

    function permissionRow(title, description, key) {
      const row = make("div", undefined, "swift-permission-row");
      const copy = make("div", undefined, "swift-permission-copy");
      const name = make("strong", title);
      const detail = make("small", description);
      const state = make("span", "Checking…", "swift-permission-state");
      state.dataset.permissionState = key;
      copy.append(name, detail, state);
      const action = button("Enable", key === "notifications");
      action.dataset.permissionAction = key;
      row.append(copy, action);
      rows.append(row);
    }
    permissionRow("Notifications", labels.notifications, "notifications");
    permissionRow("Location", labels.location, "location");

    const settingsAction = button("Open Android app settings");
    settingsAction.dataset.permissionAction = "settings";
    const refresh = button("Refresh status");
    refresh.dataset.permissionAction = "refresh";
    const reviewChoices = button("Review first-use choices");
    reviewChoices.dataset.permissionAction = "review-first-use";
    reviewChoices.hidden = true;
    const note = make("p", "Your location is not continuously shared just because permission is enabled. You control when an active delivery is shared.");
    note.className = "swift-permissions-note";
    const status = make("p", "", "swift-permissions-status");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    const actions = make("div", undefined, "swift-permissions-footer");
    actions.append(settingsAction, refresh, reviewChoices);
    panel.append(summary, intro, rows, actions, note, status);
    host.append(panel);

    const nativeBridge = () => window.SwiftHaulPermissionBridge?.isNative === true;
    async function readStatus() {
      const bridge = window.SwiftHaulPermissionBridge;
      if (nativeBridge() && bridge?.checkPermissions) return bridge.checkPermissions();
      const result = { notifications: "unsupported", location: "unsupported" };
      if ("Notification" in window) {
        result.notifications = Notification.permission === "default" ? "prompt" : Notification.permission;
      }
      if (navigator.permissions?.query) {
        try {
          const location = await navigator.permissions.query({ name: "geolocation" });
          result.location = location.state === "granted" ? "granted" : location.state === "denied" ? "denied" : "prompt";
        } catch {}
      }
      return result;
    }
    function refreshDeferredChoiceAction() {
      const setup = window.SwiftHaulFirstUseSetup;
      const saved = typeof setup?.read === "function" ? setup.read() : {};
      reviewChoices.hidden = ![saved.notifications, saved.location].some(item => item?.choice === "deferred");
    }
    async function refreshStatus() {
      try {
        const current = await readStatus();
        for (const key of ["notifications", "location"]) {
          const value = current[key] || "prompt";
          const state = panel.querySelector('[data-permission-state="' + key + '"]');
          state.textContent = stateLabel(value);
          state.dataset.state = value;
          const action = panel.querySelector('[data-permission-action="' + key + '"]');
          action.textContent = value === "granted" ? "Enabled" : value === "denied" ? "Settings" : "Enable";
          action.disabled = value === "granted";
          action.dataset.state = value;
        }
        settingsAction.hidden = false;
        settingsAction.textContent = nativeBridge() ? "Open Android app settings" : "Browser permission help";
        refreshDeferredChoiceAction();
      } catch {
        status.textContent = "Permission status could not be checked. Try refreshing.";
      }
    }
    async function openSettings() {
      if (nativeBridge() && window.SwiftHaulPermissionBridge?.openAppSettings) {
        try { await window.SwiftHaulPermissionBridge.openAppSettings(); }
        catch { status.textContent = "Android settings could not be opened. Open Settings → Apps → SwiftHaul manually."; }
      } else {
        status.textContent = "Open your browser's site settings for this SwiftHaul website to change notification or location access.";
      }
    }
    async function enable(key, action) {
      action.disabled = true;
      try {
        if (key === "notifications") {
          if (nativeBridge() && window.swiftHaulNativePush?.enableFromUserGesture) {
            const result = await window.swiftHaulNativePush.enableFromUserGesture();
            status.textContent = result.message || (result.granted ? "Notifications enabled." : "Notifications were not enabled.");
          } else if ("Notification" in window && Notification.permission !== "denied") {
            const control = document.querySelector(".push-alert-toggle");
            if (control) {
              control.click();
              status.textContent = "Follow your browser's permission prompt to enable notifications.";
            } else {
              status.textContent = "Notification setup is still loading. Try again shortly.";
            }
          } else {
            status.textContent = "Notifications are blocked. Use your device or browser settings to allow them.";
          }
        } else {
          const location = window.SwiftHaulLocation;
          if (location?.getCurrentPosition) {
            await location.getCurrentPosition({ enableHighAccuracy: false, maximumAge: 60000, timeout: 30000 });
          } else if (navigator.geolocation) {
            await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { maximumAge: 60000, timeout: 30000 }));
          } else {
            throw new Error("Location is not supported on this device.");
          }
          status.textContent = "Location permission is enabled. Location is not being continuously shared.";
        }
      } catch (error) {
        status.textContent = error?.code === 1
          ? "Permission was denied. Open app settings to enable it."
          : error?.message || "Permission could not be enabled. Check device settings and try again.";
      } finally {
        action.disabled = false;
        await refreshStatus();
      }
    }
    panel.addEventListener("click", event => {
      const target = event.target instanceof Element ? event.target.closest("[data-permission-action]") : null;
      if (!target) return;
      const key = target.dataset.permissionAction;
      if (key === "settings") void openSettings();
      else if (key === "refresh") void refreshStatus();
      else if (key === "review-first-use") {
        const setup = window.SwiftHaulFirstUseSetup;
        if (typeof setup?.reopenDeferred === "function") setup.reopenDeferred();
        else status.textContent = "First-use setup is still loading. Try again shortly.";
      }
      else if (target.dataset.state === "denied") void openSettings();
      else void enable(key, target);
    });
    document.addEventListener("swifthaul:first-use-setup-complete", refreshDeferredChoiceAction);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) void refreshStatus();
    });
    document.addEventListener("account-ready", () => { panel.hidden = false; void refreshStatus(); });
    document.addEventListener("account-cleared", () => { panel.hidden = true; });
    document.addEventListener("guest-preview", () => { panel.hidden = true; });
    if (app === "customer") panel.classList.add("customer-setting-group");
    if (app === "driver") panel.classList.add("driver-setting-group");
    if (app === "company") panel.hidden = false;
    void refreshStatus();
  }

  const style = document.createElement("style");
  style.textContent = `
    .swift-permissions-settings{margin:12px 0;border:1px solid #354252;border-radius:14px;background:#111923;color:#f4f6f8;overflow:hidden}
    .swift-permissions-settings>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px;cursor:pointer;list-style:none}
    .swift-permissions-settings>summary::-webkit-details-marker{display:none}
    .swift-permissions-title{display:block;font-size:13px;font-weight:800}
    .swift-permissions-settings>summary small{display:block;margin-top:4px;color:#9eabb9;font-size:10px}
    .swift-permissions-plus{font-size:19px;font-weight:400;color:#b7c1cf}
    .swift-permissions-settings[open] .swift-permissions-plus{transform:rotate(45deg)}
    .swift-permissions-intro,.swift-permissions-note,.swift-permissions-status{margin:0 14px 12px;color:#aeb9c6;font-size:11px;line-height:1.5}
    .swift-permissions-rows{display:grid;gap:8px;padding:0 12px}
    .swift-permission-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px;border:1px solid #2d3947;border-radius:11px;background:#0c131c}
    .swift-permission-copy{display:grid;gap:3px;min-width:0}
    .swift-permission-copy strong{font-size:12px}
    .swift-permission-copy small{color:#9eabb9;font-size:10px;line-height:1.4}
    .swift-permission-state{font-size:10px;color:#c7d0dc}
    .swift-permission-state[data-state="granted"]{color:#9bd3ae}
    .swift-permission-state[data-state="denied"]{color:#e5a5a5}
    .swift-permission-action{min-height:36px;padding:7px 11px;border:1px solid #566476;border-radius:9px;background:#202a38;color:#f4f6f8;font-size:11px;font-weight:700;white-space:nowrap}
    .swift-permission-action.is-primary{background:#dce3eb;color:#10151d;border-color:#dce3eb}
    .swift-permission-action:disabled{opacity:.55}
    .swift-permissions-footer{display:flex;gap:8px;flex-wrap:wrap;padding:12px}
    .swift-permissions-footer .swift-permission-action{flex:1}
    .swift-permissions-note{margin-bottom:8px}
    .swift-permissions-status{min-height:14px;margin-bottom:12px}
    @media(max-width:640px){.swift-permissions-settings>summary{padding:12px}.swift-permission-row{padding:9px}.swift-permissions-footer .swift-permission-action{flex:1 1 100%}}
  `;
  document.head.append(style);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  document.addEventListener("account-ready", () => { if (!document.getElementById("swift-permissions-settings")) mount(); });
})();