import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';
(() => {
  const app = document.body.dataset.app;
  if (!["customer", "company"].includes(app)) return;
  const styles = document.createElement("style");
  styles.textContent = ".live-driver-view{margin-top:16px;padding:15px;border:1px solid #344253;border-radius:16px;background:linear-gradient(145deg,#17212d,#101720);color:#edf2f6;box-shadow:0 10px 24px #07101a18}.live-driver-view button{min-height:42px;border:1px solid #dce2e8;border-radius:11px;padding:10px 15px;background:#e7ecf1;color:#111923;font-weight:850;font-size:11px}.live-driver-view button:focus-visible{outline:3px solid #aeb9c5;outline-offset:3px}.live-driver-view .assigned-driver-card{display:flex;align-items:center;gap:12px;margin-top:12px;padding:11px;border:1px solid #344253;border-radius:13px;background:#202c39}.live-driver-view .assigned-driver-avatar{width:48px;height:48px;flex:0 0 48px;border-radius:50%;object-fit:cover;background:#dce2e8;color:#17212d;display:grid;place-items:center;font-weight:900}.live-driver-view .assigned-driver-meta{min-width:0;flex:1}.live-driver-view .assigned-driver-meta strong,.live-driver-view .assigned-driver-meta span{display:block;overflow-wrap:anywhere}.live-driver-view .assigned-driver-meta span{margin-top:3px;color:#c1ccd7;font-size:11px}.live-driver-view .assigned-driver-meta a{color:#fff;font-weight:800;text-decoration:underline}.live-driver-view .driver-arrival-alert{margin:10px 0 0;padding:10px 12px;border-radius:10px;background:#263b34;color:#d9f0e4;font-size:12px;font-weight:800}.live-driver-view .live-driver-map-stage{position:relative;width:100%;height:220px;max-height:28dvh;min-height:170px;margin-top:12px;border:1px solid #344253;border-radius:13px;overflow:hidden;background:#e4e9ed}.live-driver-view .live-driver-map{position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:0;background:#e4e9ed}.live-driver-view .live-driver-map-tools{position:absolute;inset:10px 10px auto 10px;z-index:600;height:0;pointer-events:none}.live-driver-view .live-driver-map-tools button{position:absolute;top:0;width:auto!important;max-width:calc(50vw - 30px);min-height:40px;padding:9px 12px;pointer-events:auto;white-space:nowrap;background:#fff;color:#17212d;box-shadow:0 3px 12px #07101a40}.live-driver-view .live-driver-map-tools button:first-child{left:0}.live-driver-view .live-driver-map-tools button:last-child{right:0}.live-driver-view .live-driver-map-stage.is-expanded{position:fixed!important;inset:0!important;width:100vw!important;height:100dvh!important;max-height:100dvh!important;min-height:100dvh!important;margin:0!important;border:0!important;border-radius:0!important;z-index:2147483000!important}.live-driver-view .live-driver-map-stage.is-expanded .live-driver-map-tools{inset:max(12px,env(safe-area-inset-top)) 12px auto 12px}.live-driver-view .live-driver-map-stage[hidden]{display:none!important}.live-driver-map-stage.is-expanded{position:fixed!important;inset:0!important;width:100vw!important;height:100dvh!important;max-height:100dvh!important;min-height:100dvh!important;margin:0!important;border:0!important;border-radius:0!important;overflow:hidden!important;z-index:2147483647!important;background:#e4e9ed!important}.live-driver-map-stage.is-expanded .live-driver-map{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;max-height:none!important;min-height:0!important}.live-driver-map-stage.is-expanded .live-driver-map-tools{position:absolute!important;inset:max(12px,env(safe-area-inset-top)) 12px auto 12px!important;z-index:2147483647!important;display:block!important;height:0!important;pointer-events:none!important}.live-driver-map-stage.is-expanded .live-driver-map-tools button{position:absolute!important;top:0!important;min-height:44px!important;width:auto!important;max-width:calc(50vw - 30px)!important;padding:10px 14px!important;border:1px solid #d9e1e8!important;border-radius:999px!important;background:#fff!important;color:#172b3b!important;box-shadow:0 4px 18px #07101a55!important;font-size:12px!important;font-weight:900!important;pointer-events:auto!important;white-space:nowrap!important;z-index:2147483647!important}.live-driver-map-stage.is-expanded .live-driver-map-tools button:first-child{left:0!important;right:auto!important}.live-driver-map-stage.is-expanded .live-driver-map-tools button:last-child{right:0!important;left:auto!important}.live-driver-view .live-driver-status{margin:10px 0 0;font-size:11px;line-height:1.6;color:#b8c3ce}.live-driver-view .live-driver-status[data-state=live]:before{content:'LIVE · ';color:#dce4eb;font-weight:900;letter-spacing:.08em}.live-driver-view .live-driver-status[data-state=stale]{color:#e7c994}.live-driver-view .live-driver-status[data-state=error]{color:#f0aeb4}.live-driver-view[hidden]{display:none}@media(max-width:520px){.live-driver-view .live-driver-map-stage{height:190px;max-height:26dvh;min-height:160px}.live-driver-view button{width:100%}.live-driver-view .live-driver-map-tools button{width:auto!important}}@media(prefers-reduced-motion:reduce){.live-driver-view *{transition:none!important}}";
  document.head.append(styles);
  let active = false;
  const viewers = new Map();
  const getClient = () => window.swiftHaulSupabase;
  const isActiveCard = card => ["accepted", "picked_up", "in_transit"].includes(card.dataset.deliveryStatus) ||
    /ACCEPTED|PICKED UP|IN TRANSIT/i.test(card.querySelector(".status")?.textContent || card.textContent);
  const waybillOf = card => card.dataset.waybill || card.querySelector(".waybill")?.textContent?.trim() || card.querySelector("h3")?.textContent?.trim();
  async function readLocation(waybill) {
    const client = getClient();
    if (!client) throw new Error("Secure account connection unavailable.");
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (sessionError || !token) throw new Error("Your secure session has expired. Please sign in again.");
    const endpoint = new URL("/functions/v1/driver-location", SUPABASE_URL);
    endpoint.searchParams.set("waybill", waybill);
    const response = await fetch(endpoint.toString(), {
      method: "GET",
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + token, Accept: "application/json" },
      cache: "no-store"
    });
    const contentType = response.headers.get("content-type") || "";
    const raw = await response.text();
    if (!contentType.toLowerCase().includes("application/json")) {
      console.error("Driver location endpoint returned a non-JSON response:", response.status, raw.slice(0, 240));
      throw new Error(response.status === 404 ? "Live tracking service was not found. Please contact support." : "Live tracking service returned an unexpected response. Please try again shortly.");
    }
    let data;
    try { data = raw ? JSON.parse(raw) : {}; }
    catch { throw new Error("Live tracking service returned invalid data. Please try again."); }
    if (!response.ok || data?.error) throw new Error(data?.error || "Unable to load driver location.");
    return data;
  }
  function attach(card) {
    const waybill = waybillOf(card);
    if (!waybill || card.querySelector(".live-driver-view") || !isActiveCard(card)) return;
    const box = document.createElement("section");
    box.className = "live-driver-view";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Track driver live";
    const driverCard = document.createElement("div");
    driverCard.className = "assigned-driver-card";
    driverCard.hidden = true;
    const avatar = document.createElement("img");
    avatar.className = "assigned-driver-avatar";
    avatar.alt = "Driver profile";
    avatar.hidden = true;
    const avatarFallback = document.createElement("span");
    avatarFallback.className = "assigned-driver-avatar";
    avatarFallback.textContent = "SH";
    const driverMeta = document.createElement("div");
    driverMeta.className = "assigned-driver-meta";
    const driverName = document.createElement("strong");
    const driverVehicle = document.createElement("span");
    const driverPhone = document.createElement("span");
    driverMeta.append(driverName, driverVehicle, driverPhone);
    driverCard.append(avatar, avatarFallback, driverMeta);
    const arrival = document.createElement("p");
    arrival.className = "driver-arrival-alert";
    arrival.hidden = true;
    const status = document.createElement("p");
    status.className = "live-driver-status";
    status.textContent = "Google Maps tracking appears while the driver has enabled location sharing.";
    const mapStage = document.createElement("div");
    mapStage.className = "live-driver-map-stage";
    mapStage.hidden = true;
    const mapNode = document.createElement("div");
    mapNode.className = "live-driver-map";
    const mapTools = document.createElement("div");
    mapTools.className = "live-driver-map-tools";
    const recenterMap = document.createElement("button");
    recenterMap.type = "button";
    recenterMap.textContent = "◎ Recenter";
    recenterMap.setAttribute("aria-label", "Recenter live driver map");
    const expandMap = document.createElement("button");
    expandMap.type = "button";
    expandMap.textContent = "⛶ Enlarge";
    expandMap.setAttribute("aria-label", "Enlarge live driver map");
    let mapStagePlaceholder = null;
    let mapStageOriginalParent = null;
    const closeExpandedMap = () => {
      if (!mapStage.classList.contains("is-expanded")) return;
      if (mapStagePlaceholder?.isConnected) mapStagePlaceholder.replaceWith(mapStage);
      else mapStageOriginalParent?.append(mapStage);
      mapStage.classList.remove("is-expanded");
      document.body.classList.remove("sh-map-expanded");
      expandMap.textContent = "⛶ Enlarge";
      mapStagePlaceholder = null;
    };
    recenterMap.addEventListener("click", () => {
      if (driverMarker && map) { map.panTo(driverMarker.getPosition()); map.setZoom(Math.max(map.getZoom() || 13, 14)); }
      else if (map && pickupMarker && dropoffMarker) { const bounds = new maps.LatLngBounds(); bounds.extend(pickupMarker.getPosition()); bounds.extend(dropoffMarker.getPosition()); map.fitBounds(bounds, 48); }
    });
    expandMap.addEventListener("click", () => {
      if (mapStage.classList.contains("is-expanded")) closeExpandedMap();
      else {
        mapStageOriginalParent = mapStage.parentNode;
        mapStagePlaceholder = document.createComment("Customer live map position");
        mapStage.before(mapStagePlaceholder);
        document.body.append(mapStage);
        mapStage.classList.add("is-expanded");
        document.body.classList.add("sh-map-expanded");
        expandMap.textContent = "× Close map";
      }
      requestAnimationFrame(() => requestAnimationFrame(() => { if (map && maps) { maps.event.trigger(map, "resize"); if (mapStage.classList.contains("is-expanded")) { const bounds = new maps.LatLngBounds(); if (driverMarker) bounds.extend(driverMarker.getPosition()); if (pickupMarker) bounds.extend(pickupMarker.getPosition()); if (dropoffMarker) bounds.extend(dropoffMarker.getPosition()); if (!bounds.isEmpty()) map.fitBounds(bounds, 64); } } }));
    });
    mapTools.append(recenterMap, expandMap);
    mapStage.append(mapNode, mapTools);
    box.append(button, driverCard, arrival, status, mapStage);
    card.append(box);
    let map = null, maps = null, driverMarker = null, pickupMarker = null, dropoffMarker = null, routeLine = null, timer = null, trackingEnabled = false, refreshing = false;
    let routeRequested = false;
    const ensureMap = async (point, pickup, dropoff, hasPickup, hasDropoff) => {
      if (map) return;
      if (!window.SwiftHaulGoogleMaps?.load) throw new Error("Google Maps is not configured on this page. Please refresh and try again.");
      maps = await window.SwiftHaulGoogleMaps.load();
      const center = point || (hasPickup ? pickup : dropoff);
      if (!center) throw new Error("Waiting for booking location details before displaying Google Maps.");
      map = new maps.Map(mapNode, { center: { lat: center[1], lng: center[0] }, zoom: 13, mapTypeControl: false, streetViewControl: false, fullscreenControl: false, zoomControl: true, gestureHandling: "greedy", backgroundColor: "#17212b", styles: window.SwiftHaulGoogleMaps?.darkStyles || [] });
      const bounds = new maps.LatLngBounds();
      if (hasPickup) {
        pickupMarker = new maps.Marker({ map, position: { lat: pickup[1], lng: pickup[0] }, title: "Pickup", icon: { path: maps.SymbolPath.CIRCLE, scale: 9, fillColor: "#176b52", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 } });
        bounds.extend({ lat: pickup[1], lng: pickup[0] });
      }
      if (hasDropoff) {
        dropoffMarker = new maps.Marker({ map, position: { lat: dropoff[1], lng: dropoff[0] }, title: "Drop-off", icon: { path: maps.SymbolPath.CIRCLE, scale: 9, fillColor: "#9eb6d4", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 } });
        bounds.extend({ lat: dropoff[1], lng: dropoff[0] });
      }
      if (hasPickup && hasDropoff) {
        routeLine = new maps.Polyline({ map, path: [{ lat: pickup[1], lng: pickup[0] }, { lat: dropoff[1], lng: dropoff[0] }], strokeColor: "#42d7ff", strokeOpacity: 1, strokeWeight: 8, geodesic: true, zIndex: 1000 });
        if (!routeRequested) {
          routeRequested = true;
          const service = new maps.DirectionsService();
          service.route({ origin: { lat: pickup[1], lng: pickup[0] }, destination: { lat: dropoff[1], lng: dropoff[0] }, travelMode: maps.TravelMode.DRIVING }, (result, resultStatus) => {
            if (resultStatus === "OK" && result?.routes?.[0]) {
              routeLine.setMap(map);
              routeLine.setPath(result.routes[0].overview_path);
              routeLine.setOptions({strokeColor:"#42d7ff",strokeOpacity:1,strokeWeight:8,zIndex:1000});
              map.fitBounds(result.routes[0].bounds, 48);
            } else {
              routeLine?.setMap(map);
              routeLine?.setPath([{lat:pickup[1],lng:pickup[0]},{lat:dropoff[1],lng:dropoff[0]}]);
              routeLine?.setOptions({strokeColor:"#42d7ff",strokeOpacity:1,strokeWeight:8,zIndex:1000});
              status.textContent = "Showing a direct pickup-to-drop-off connection; road directions are temporarily unavailable.";
            }
          });
        }
      }
      if (point) {
        driverMarker = window.SwiftHaulGoogleMaps.createVehicleMarker(map, maps, { lat: point[1], lng: point[0] });
        bounds.extend({ lat: point[1], lng: point[0] });
      }
      if (!bounds.isEmpty()) map.fitBounds(bounds, 48);
      mapStage.hidden = false;
      requestAnimationFrame(() => maps.event.trigger(map, "resize"));
    };
    const refresh = async () => {
      if (refreshing || !trackingEnabled || document.hidden) return;
      refreshing = true;
      try {
        const result = await readLocation(waybill);
        const p = result.location;
        if (result.driver) {
          const d = result.driver;
          driverCard.hidden = false;
          driverName.textContent = d.name || "Your SwiftHaul driver";
          driverVehicle.textContent = [d.vehicle_type, d.vehicle_registration].filter(Boolean).join(" · ") || "Assigned delivery driver";
          driverPhone.replaceChildren();
          if (d.phone) {
            const call = document.createElement("a");
            call.href = "tel:" + d.phone.replace(/[^+0-9]/g, "");
            call.textContent = d.phone;
            call.setAttribute("aria-label", "Call your assigned driver");
            driverPhone.append("Call driver: ", call);
          } else driverPhone.textContent = "Contact number not available";
          if (d.avatar_url) {
            avatar.src = d.avatar_url;
            avatar.alt = d.name ? d.name + " profile picture" : "Driver profile picture";
            avatar.hidden = false;
            avatarFallback.hidden = true;
            avatar.onerror = () => { avatar.hidden = true; avatarFallback.hidden = false; };
          } else {
            avatar.hidden = true;
            avatarFallback.hidden = false;
            avatarFallback.textContent = (d.name || "SH").split(/\\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();
          }
        }
        if (result.arrived_pickup_at || result.arrived_dropoff_at) {
          arrival.hidden = false;
          arrival.textContent = result.arrived_dropoff_at
            ? "Your driver has arrived at the drop-off location."
            : "Your driver has arrived at the pickup location.";
        }
        const point = p ? [Number(p.longitude), Number(p.latitude)] : null;
        if (point && !point.every(Number.isFinite)) throw new Error("Invalid location update.");
        const pickup = [Number(card.dataset.pickupLng), Number(card.dataset.pickupLat)];
        const dropoff = [Number(card.dataset.dropoffLng), Number(card.dataset.dropoffLat)];
        const hasPickup = pickup.every(Number.isFinite) && pickup[0] !== 0 && pickup[1] !== 0;
        const hasDropoff = dropoff.every(Number.isFinite) && dropoff[0] !== 0 && dropoff[1] !== 0;
        if (point || hasPickup || hasDropoff) {
          await ensureMap(point, pickup, dropoff, hasPickup, hasDropoff);
          if (point && maps && map) {
            const position = { lat: point[1], lng: point[0] };
            if (!driverMarker) driverMarker = window.SwiftHaulGoogleMaps.createVehicleMarker(map, maps, position);
            else driverMarker.setPosition(position);
          }
        }
        if (!p) {
          status.dataset.state = "stale";
          status.textContent = result.message || "Google Maps shows the booking route. Waiting for your driver to share a live location.";
          if (!map) status.textContent += " Booking location details are not available yet.";
          return;
        }
        const ageMs = Date.now() - new Date(p.updated_at).getTime();
        status.dataset.state = ageMs > 60000 ? "stale" : "live";
        status.textContent = "Location updated " + new Date(p.updated_at).toLocaleTimeString("en-ZA") + (ageMs > 60000 ? " · update may be delayed" : "") +
          (p.accuracy_m == null ? "" : " · GPS accuracy ±" + Math.round(p.accuracy_m) + " m");
      } catch (error) { status.dataset.state = "error"; status.textContent = error.message; }
      finally { refreshing = false; }
    };
    const stopPolling = () => { if (timer) clearInterval(timer); timer = null; };
    const startPolling = () => {
      if (!trackingEnabled || document.hidden || timer) return;
      refresh();
      timer = setInterval(refresh, 10000);
    };
    const onVisibilityChange = () => { if (document.hidden) stopPolling(); else startPolling(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    button.addEventListener("click", () => {
      if (trackingEnabled) {
        trackingEnabled = false;
        document.body.classList.remove("customer-live-map-open");
        window.SwiftHaulLiveTrackingActive = false;
        document.dispatchEvent(new Event('swifthaul:live-tracking-ended'));
        stopPolling();
        if (map) maps?.event?.clearInstanceListeners(map);
        [driverMarker, pickupMarker, dropoffMarker].forEach(marker => marker?.setMap(null));
        routeLine?.setMap(null);
        closeExpandedMap();
        map = null; maps = null; driverMarker = pickupMarker = dropoffMarker = routeLine = null; routeRequested = false;
        mapNode.replaceChildren();
        mapStage.hidden = true;
        button.textContent = "Track driver live";
        status.textContent = "Live tracking paused.";
        return;
      }
      trackingEnabled = true;
      if (app === "customer") {
        document.body.classList.add("customer-live-map-open");
        window.SwiftHaulCustomerSupport?.close?.();
      }
      window.SwiftHaulLiveTrackingActive = true;
      button.textContent = "Pause live tracking";
      status.dataset.state = "stale";
      status.textContent = "Connecting to Google Maps and your driver’s live GPS…";
      startPolling();
    });
    viewers.set(waybill, () => {
      const wasTracking = trackingEnabled;
      trackingEnabled = false;
      document.body.classList.remove("customer-live-map-open");
      if (wasTracking) {
        window.SwiftHaulLiveTrackingActive = false;
        document.dispatchEvent(new Event('swifthaul:live-tracking-ended'));
      }
      stopPolling();
      closeExpandedMap();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (map) maps?.event?.clearInstanceListeners(map);
      [driverMarker, pickupMarker, dropoffMarker].forEach(marker => marker?.setMap(null));
      routeLine?.setMap(null);
    });
  }
  function scan() {
    if (!active || document.body.dataset.guestPreview === "true") return;
    const root = app === "customer" ? document.getElementById("ordersContainer") : document.querySelector("#dispatches .operations-list");
    root?.querySelectorAll(".order").forEach(attach);
  }
  document.addEventListener("account-ready", () => { active = true; scan(); });
  const clear = () => { active = false; for (const dispose of viewers.values()) dispose(); viewers.clear(); };
  document.addEventListener("account-cleared", clear);
  document.addEventListener("guest-preview", clear);
  const observer = new MutationObserver(scan);
  observer.observe(document.body, { childList: true, subtree: true });
})();