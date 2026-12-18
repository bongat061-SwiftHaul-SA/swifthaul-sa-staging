(() => {
  if (document.body.dataset.app !== "driver") return;
  const $ = id => document.getElementById(id);
  const online = $("driver-go-online"), offline = $("driver-go-offline");
  const state = $("availability-state"), list = $("driver-offers");
  let active = false, busy = false, watch = null, isOnline = false, isApproved = false, publishing = false, lastSent = 0;

  async function call(method, body) {
    const c = window.swiftHaulSupabase;
    if (!c) throw Error("Secure account connection unavailable.");
    const { data, error } = await c.functions.invoke("dispatch-offers", { method, ...(body ? { body } : {}) });
    if (error || data?.error) {
      let detail = data?.error || error?.message || "Dispatch request failed.";
      if (error?.context && typeof error.context.clone === "function") {
        try {
          const responseBody = await error.context.clone().json();
          detail = responseBody?.error || detail;
        } catch {}
      }
      if (detail === "approved_driver_required") throw Error("Your driver application is still awaiting Admin approval. Go Online will become available once your verification is approved.");
      if (detail === "driver_account_required") throw Error("This signed-in account is not registered as a Driver account.");
      if (detail === "account_not_active") throw Error("Your account is not active. Please contact SwiftHaul Admin.");
      throw Error(detail);
    }
    return data;
  }
  async function locationCall(body) {
    const c = window.swiftHaulSupabase;
    if (!c) throw Error("Secure account connection unavailable.");
    const { data, error } = await c.functions.invoke("driver-location", { body: { action: "online_presence", ...body } });
    if (error || data?.error) throw Error(data?.error || error?.message || "GPS presence update failed.");
    return data;
  }
  const optedIn = () => $("customer-map-opt-in")?.checked === true;

  function stopGps(notify = true) {
    if (watch !== null && navigator.geolocation) navigator.geolocation.clearWatch(watch);
    watch = null; publishing = false;
    if (notify && window.swiftHaulSupabase) locationCall({ sharing: false }).catch(() => {});
  }
  async function publish(position) {
    if (!isOnline || !optedIn() || publishing || Date.now() - lastSent < 8000) return;
    publishing = true;
    const c = position.coords;
    try {
      await locationCall({ sharing: true, latitude: c.latitude, longitude: c.longitude, accuracy_m: c.accuracy });
      lastSent = Date.now();
      state.textContent = "You are ONLINE. Your approximate location is being shared with nearby customers and authorised Admin availability views.";
    } catch (e) {
      state.textContent = "You are ONLINE, but location sharing failed: " + e.message;
    } finally { publishing = false; }
  }
  function startGps() {
    if (!isOnline) { state.textContent = "Save your sharing preference, then choose Go Online to publish your approximate location."; return; }
    if (!optedIn()) { state.textContent = "You are ONLINE. Turn on Share Location to appear on the nearby-driver map."; return; }
    if (!navigator.geolocation) { state.textContent = "You are ONLINE, but this device does not support GPS location."; return; }
    if (watch !== null) return;
    state.textContent = "You are ONLINE. Requesting GPS permission for approximate availability sharing…";
    watch = navigator.geolocation.watchPosition(
      publish,
      error => {
        watch = null;
        state.textContent = error.code === 1
          ? "You remain ONLINE, but GPS permission is off. Allow location access to share your approximate area."
          : "You are ONLINE. GPS is temporarily unavailable; check device location and try Share Location again.";
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
  }
  function setControls() {
    online.disabled = busy || isOnline || !active || !isApproved;
    offline.disabled = busy || !isOnline || !active || !isApproved;
    online.setAttribute("aria-pressed", String(isOnline));
    offline.setAttribute("aria-pressed", String(!isOnline));
    online.classList.toggle("is-selected", isOnline);
    offline.classList.toggle("is-selected", !isOnline);
  }
  function el(tag, text) { const n = document.createElement(tag); n.textContent = text; return n; }

  async function load() {
    if (!active || busy || document.body.dataset.guestPreview === "true") return;
    try {
      const d = await call("GET");
      isOnline = d.driver?.is_online === true;
      isApproved = d.driver?.verification_status === "approved";
      const approved = isApproved;
      online.title = approved ? "Set your availability to Online" : "Admin approval is required before going online";
      offline.title = approved ? "Set your availability to Offline" : "Admin approval is required before going offline";
      setControls();
      if (!approved) { state.textContent = "Your driver account must be approved before you can change availability."; stopGps(false); }
      else if (isOnline && optedIn()) startGps();
      else if (isOnline) { state.textContent = "You are ONLINE and can receive offers. Turn on Share Location to appear on the nearby-driver map."; stopGps(false); }
      else { state.textContent = "You are OFFLINE and will not receive new delivery offers."; stopGps(false); }
      list.replaceChildren();
      for (const o of d.offers || []) {
        const b = o.customer_bookings || {}, card = el("article", "");
        card.className = "order";
        card.append(el("h3", (o.priority_tier === "premium" ? "Premium priority" : "Standard") + " delivery offer"));
        card.append(el("p", "Pickup: " + (b.pickup || "—") + " · Drop-off: " + (b.dropoff || "—")));
        card.append(el("p", "Vehicle: " + (b.vehicle || "—") + " · Expires: " + new Date(o.expires_at).toLocaleTimeString("en-ZA", { timeZone: "Africa/Johannesburg" })));
        for (const [label, response] of [["Accept offer", "accept"], ["Decline offer", "decline"]]) {
          const button = el("button", label); button.type = "button";
          button.addEventListener("click", () => respond(o.id, response)); card.append(button);
        }
        list.append(card);
      }
    } catch (e) { state.textContent = e.message || "Unable to load availability."; }
  }
  async function changeAvailability(next) {
    if (busy || !active) return;
    if (!isApproved) {
      state.textContent = "Your driver application is still awaiting Admin approval. You cannot go online until verification is approved.";
      setControls();
      return;
    }
    busy = true; setControls(); state.textContent = "Saving your " + (next ? "ONLINE" : "OFFLINE") + " status…";
    try {
      const d = await call("POST", { action: "set_online", online: next });
      isOnline = d.is_online === true;
      if (isOnline) startGps(); else stopGps();
      const notices = [];
      if (d.email_sent) notices.push("admin email sent");
      if (d.whatsapp_sent) notices.push("admin WhatsApp sent");
      if (!isOnline) state.textContent = "You are OFFLINE. Your availability location has been cleared.";
      else if (!optedIn()) state.textContent = "You are ONLINE. Turn on Share Location if you want nearby customers and Admin to see your approximate area.";
      else state.textContent = "You are ONLINE. " + (notices.length ? "Availability notification: " + notices.join(" and ") + "." : "Availability saved.");
    } catch (e) { state.textContent = e.message || "Unable to update availability."; }
    finally { busy = false; setControls(); await load(); }
  }

  online.addEventListener("click", () => changeAvailability(true));
  offline.addEventListener("click", () => changeAvailability(false));
  document.addEventListener("swifthaul:share-location-start", () => startGps());
  document.addEventListener("swifthaul:share-location-stop", () => stopGps());
  document.addEventListener("swifthaul:availability-map-consent-changed", event => {
    if (event.detail?.opt_in) startGps(); else stopGps();
  });
  document.addEventListener("account-ready", () => { active = true; load(); });
  const clear = () => {
    active = false; stopGps(); isOnline = false; isApproved = false; online.disabled = true; offline.disabled = true;
    list.replaceChildren(); state.textContent = "Sign in to manage availability.";
  };
  document.addEventListener("account-cleared", clear);
  document.addEventListener("guest-preview", clear);
  window.addEventListener("pagehide", () => stopGps());
  setInterval(() => { if (active) load(); }, 30000);
})();