(() => {
  if (document.body.dataset.app !== "company") return;
  const main = document.querySelector("#workspace main.page");
  if (!main || main.querySelector("#company-driver-availability")) return;
  const section = document.createElement("section");
  section.id = "company-driver-availability";
  section.className = "panel company-driver-availability";
  section.innerHTML = '<div class="company-availability-head"><div><p class="eyebrow">LIVE NETWORK / DRIVER AVAILABILITY</p><h2>Nearby online drivers</h2><p class="subtle">Approximate, grouped locations of approved drivers who are online and have opted in to location sharing. No driver names or exact GPS points are shown. This panel appears only in Driver Management.</p></div><button type="button" id="company-availability-refresh">↻ Refresh</button></div><div class="company-availability-search"><input id="company-availability-area" type="search" maxlength="140" placeholder="Search suburb, town or city" aria-label="Search driver availability area"><button type="button" id="company-availability-search">Search area</button></div><div id="company-availability-map" role="img" aria-label="Approximate availability of opted-in online drivers"></div><p id="company-availability-status" role="status" aria-live="polite">Loading availability map…</p>';
  const heading = main.querySelector(".page-heading");
  (heading || main.firstElementChild)?.after(section);
  const $ = id => section.querySelector("#" + id);
  const mapEl = $("company-availability-map"), status = $("company-availability-status");
  const endpoint = "https://tagkbropgzthsbjlhyvz.supabase.co/functions/v1/customer-driver-availability";
  let map = null, geocoder = null, markers = [], timer = null, lastFetch = 0, active = false;
  const clearMarkers = () => { markers.forEach(m => m.setMap(null)); markers = []; };
  function boundsQuery() {
    const b = map?.getBounds(); if (!b) return null;
    const sw = b.getSouthWest(), ne = b.getNorthEast();
    const south = sw.lat(), west = sw.lng(), north = ne.lat(), east = ne.lng();
    if (north - south > 1.5 || east - west > 1.5) return null;
    return new URLSearchParams({ south, west, north, east }).toString();
  }
  async function refresh(force = false) {
    if (!active || !map) return;
    if (!force && Date.now() - lastFetch < 5000) return;
    const query = boundsQuery();
    if (!query) { status.textContent = "Zoom in to a suburb or town to view nearby opted-in drivers."; return; }
    lastFetch = Date.now(); $("company-availability-refresh").disabled = true;
    status.textContent = "Checking recently updated online driver locations…";
    try {
      const response = await fetch(endpoint + "?" + query, { headers: { apikey: "sb_publishable_QWOeGbSVs2nXECI-KsAmWQ_K_Rav892" }, cache: "no-store" });
      if (!response.ok) throw new Error("Availability service is temporarily unavailable.");
      const data = await response.json(); clearMarkers();
      (data.points || []).forEach(point => {
        const marker = new google.maps.Marker({ map, position: { lat: point.latitude, lng: point.longitude }, title: Number(point.count || 1) + " opted-in online driver(s) in this approximate area", icon: { path: google.maps.SymbolPath.CIRCLE, scale: Math.min(17, 8 + Number(point.count || 1)), fillColor: "#d7dde3", fillOpacity: .95, strokeColor: "#303944", strokeWeight: 2 } });
        markers.push(marker);
      });
      status.textContent = Number(data.onlineCount || 0) + " opted-in online driver(s) in this area · refreshed " + new Date(data.updatedAt).toLocaleTimeString("en-ZA") + ". Locations are approximate and grouped.";
    } catch (error) { status.textContent = error.message; }
    finally { $("company-availability-refresh").disabled = false; }
  }
  async function init() {
    if (map || !active) return;
    try {
      const maps = await window.SwiftHaulGoogleMaps?.load();
      if (!maps) throw new Error("Google Maps is not available.");
      map = new maps.Map(mapEl, { center: { lat: -29, lng: 24 }, zoom: 5, mapTypeControl: false, streetViewControl: false, fullscreenControl: false, zoomControl: true, gestureHandling: "greedy", clickableIcons: false, backgroundColor: "#17212b", styles: window.SwiftHaulGoogleMaps?.darkStyles || [] });
      geocoder = new maps.Geocoder();
      maps.event.addListener(map, "idle", () => { clearTimeout(timer); timer = setTimeout(() => refresh(), 450); });
      status.textContent = "Search for an area or zoom in to view approximate driver availability.";
    } catch (error) { status.textContent = error.message; }
  }
  $("company-availability-refresh").addEventListener("click", () => refresh(true));
  $("company-availability-search").addEventListener("click", () => {
    const query = $("company-availability-area").value.trim();
    if (!query) { $("company-availability-area").focus(); return; }
    init().then(() => geocoder?.geocode({ address: query, componentRestrictions: { country: "ZA" } }, (results, resultStatus) => {
      if (resultStatus === "OK" && results?.[0]) { map.setCenter(results[0].geometry.location); map.setZoom(12); }
      else status.textContent = "Area not found. Try a South African suburb, town or city.";
    }));
  });
  $("company-availability-area").addEventListener("keydown", e => { if (e.key === "Enter") $("company-availability-search").click(); });
  document.addEventListener("account-ready", () => { active = true; init(); });
  document.addEventListener("account-cleared", () => { active = false; clearMarkers(); status.textContent = "Sign in to view driver availability."; });
  document.addEventListener("guest-preview", () => { active = false; clearMarkers(); status.textContent = "Sign in to view driver availability."; });
  setInterval(() => { if (active && map) refresh(true); }, 30000);
})();