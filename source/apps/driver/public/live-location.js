(() => {
  if (document.body.dataset.app !== "driver") return;
  const activeStatuses = new Set(["accepted", "picked_up", "in_transit"]);
  const style = document.createElement("style");
  style.textContent = ".live-location-control{margin-top:14px;padding:14px;border:1px solid #d9dde3;border-radius:16px;background:#f7f8fa}.live-location-control strong{display:block;color:#202832}.live-location-control p{font-size:13px;color:#626d79;line-height:1.5}.live-location-control button{margin:4px 8px 0 0;padding:10px 14px;border:1px solid #303944;border-radius:10px;background:#303944;color:#fff;font-weight:700}.live-location-control button:disabled{opacity:.5}.live-location-control button+button{background:#e9edf1;color:#303944;border-color:#d5dbe2}";
  document.head.append(style);
  const watches = new Map();
  let enabled = false;
  let syncTimer = null;

  const client = () => window.swiftHaulSupabase;
  const gpsOptions = { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 };
  const getCurrentPosition = (success, failure, options) => {
    if (window.SwiftHaulNative?.isNative) {
      window.SwiftHaulNative.requestLocation(options).then(success).catch(error =>
        failure({ code: error.code || 0, message: error.message || "Android could not determine a GPS position." })
      );
      return;
    }
    if (!navigator.geolocation) { failure({ code: 2, message: "Location is not supported on this device." }); return; }
    navigator.geolocation.getCurrentPosition(success, failure, options);
  };

  async function locationRequest(body) {
    const supabase = client();
    if (!supabase) throw new Error("Secure account connection is unavailable.");
    const { data, error } = await supabase.functions.invoke("driver-location", { body });
    if (error || data?.error) throw new Error(data?.error || error?.message || "Location sharing failed.");
    return data;
  }

  function stopLocal(waybill, notify = true) {
    const entry = watches.get(waybill);
    if (entry?.timer) clearInterval(entry.timer);
    watches.delete(waybill);
    if (entry && notify) locationRequest({ waybill, sharing: false }).catch(() => {});
    if (entry) entry.status.textContent = "Location sharing is off.";
    if (entry) entry.start.disabled = false;
    if (entry) entry.stop.disabled = true;
  }

  function attach(card, order) {
    if (card.querySelector(".live-location-control")) return;
    const wrap = document.createElement("section");
    wrap.className = "live-location-control";
    const title = document.createElement("strong");
    title.textContent = "Live location sharing";
    const explanation = document.createElement("p");
    explanation.textContent = "Share your GPS position with this delivery’s customer and authorised dispatch staff. Keep this screen open while travelling. Sharing stops when you turn it off or the delivery closes.";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    status.textContent = "Not sharing";
    const start = document.createElement("button");
    start.type = "button";
    start.textContent = "Start sharing";
    const stop = document.createElement("button");
    stop.type = "button";
    stop.textContent = "Stop sharing";
    stop.disabled = true;
    wrap.append(title, explanation, status, start, stop);
    card.append(wrap);

    start.addEventListener("click", () => {
      if (!navigator.geolocation && !window.SwiftHaulNative?.isNative) {
        status.textContent = "This device does not support GPS location.";
        return;
      }
      if (watches.has(order.waybill)) return;
      status.textContent = "Requesting location permission…";
      start.disabled = true;

      const publish = async (position, entry) => {
        if (watches.get(order.waybill) !== entry || entry.publishing) return;
        entry.publishing = true;
        const c = position.coords;
        try {
          await locationRequest({
            waybill: order.waybill,
            sharing: true,
            latitude: c.latitude,
            longitude: c.longitude,
            accuracy_m: c.accuracy
          });
          if (watches.get(order.waybill) !== entry) return;
          status.textContent = "Sharing live location · updated " +
            new Date(position.timestamp).toLocaleTimeString("en-ZA");
          stop.disabled = false;
        } catch (error) {
          status.textContent = error.message;
          stopLocal(order.waybill, false);
        } finally {
          entry.publishing = false;
        }
      };

      const fail = error => {
        const message = error.code === 1
          ? "Location permission denied. Allow location access for this site in your browser settings."
          : error.code === 2
            ? "Your device could not determine a position. Turn on device location and check your GPS signal."
            : error.code === 3
              ? "GPS request timed out. Move to an area with a clearer sky view and try again."
              : "GPS could not return a position. Check browser and device location settings.";
        status.textContent = message + (error.message ? " (" + error.message + ")" : "");
        stopLocal(order.waybill, true);
        // The first GPS request can fail before a watch entry exists. Always
        // restore the controls so the driver can retry without reloading.
        start.disabled = false;
        stop.disabled = true;
      };

      const requestFreshFix = entry => {
        if (watches.get(order.waybill) !== entry || entry.publishing) return;
        getCurrentPosition(
          position => publish(position, entry),
          fail,
          gpsOptions
        );
      };

      getCurrentPosition(position => {
        const entry = { timer: null, status, start, stop, publishing: false };
        watches.set(order.waybill, entry);
        stop.disabled = false;
        publish(position, entry);
        // getCurrentPosition is polled as a heartbeat as well as an initial fix.
        // This continues uploads when watchPosition would remain silent because
        // a stationary device has not moved enough to trigger another callback.
        entry.timer = setInterval(() => requestFreshFix(entry), 8000);
      }, fail, gpsOptions);
    });

    stop.addEventListener("click", () => stopLocal(order.waybill));
  }

  function attachRenderedOrders(orders) {
    if (!enabled || !Array.isArray(orders)) return;
    const cards = [...document.querySelectorAll("#dispatches .operations-list .order[data-waybill]")];
    const byWaybill = new Map(cards.map(card => [card.dataset.waybill, card]));
    for (const order of orders) {
      if (!activeStatuses.has(order.status)) {
        stopLocal(order.waybill);
        continue;
      }
      const card = byWaybill.get(order.waybill);
      if (card) attach(card, order);
    }
  }

  async function sync() {
    if (!enabled || document.body.dataset.guestPreview === "true") return;
    const supabase = client();
    if (!supabase) return;
    const { data, error } = await supabase.functions.invoke("dispatch-operations", { method: "GET" });
    if (error || !Array.isArray(data?.orders)) return;
    attachRenderedOrders(data.orders);
  }

  document.addEventListener("dispatches-rendered", event => attachRenderedOrders(event.detail?.orders));

  document.addEventListener("account-ready", () => {
    enabled = true;
    if (syncTimer) clearInterval(syncTimer);
    sync();
    syncTimer = setInterval(sync, 15000);
  });

  const clear = () => {
    enabled = false;
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = null;
    for (const waybill of [...watches.keys()]) stopLocal(waybill);
  };
  document.addEventListener("account-cleared", clear);
  document.addEventListener("guest-preview", clear);
  window.addEventListener("pagehide", clear);
})();
