(() => {
  const form = document.getElementById("booking-form");
  if (!form || form.dataset.vehicleSupplyReady === "true") return;
  form.dataset.vehicleSupplyReady = "true";
  const fieldset = [...form.querySelectorAll("fieldset")].find(node => node.querySelector("legend")?.textContent.toLowerCase().includes("choose your vehicle"));
  if (!fieldset) return;
  const status = document.createElement("p");
  status.id = "customer-vehicle-supply-status";
  status.className = "vehicle-supply-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.textContent = "Confirm your pickup pin to check verified vehicles operating nearby.";
  fieldset.insertBefore(status, fieldset.querySelector(".vehicles"));
  const classByValue = {
    motorbike: "motorbike",
    light_commercial: "sa_van",
    one_ton_bakkie: "bakkie",
    closed_truck: "closed_truck_4t",
    freight_truck: "freight_truck_8t"
  };
  let requestVersion = 0;
  let refreshTimer = null;
  function clearCardStates() {
    fieldset.querySelectorAll(".vehicle-supply-badge").forEach(node => node.remove());
    fieldset.querySelectorAll(".vehicle").forEach(card => card.classList.remove("vehicle-supply-stale"));
  }
  function showCardState(vehicle, data) {
    const radio = fieldset.querySelector('input[name="vehicle"][value="' + vehicle + '"]');
    const card = radio?.closest(".vehicle");
    if (!card) return;
    let badge = card.querySelector(".vehicle-supply-badge");
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "vehicle-supply-badge";
      card.querySelector(".vehicle-copy")?.append(badge);
    }
    if (data.status === "available") badge.textContent = data.eligibleDrivers + " verified Driver" + (data.eligibleDrivers === 1 ? "" : "s") + " nearby";
    else if (data.status === "limited") badge.textContent = "Limited · " + data.eligibleDrivers + " eligible";
    else badge.textContent = "No verified Driver currently nearby";
    badge.dataset.availability = data.status;
    if (vehicle === "freight_truck") {
      radio.disabled = true;
      badge.textContent = data.eligibleDrivers > 0
        ? "Verified 8-ton supply found · booking activation pending"
        : "Coming Soon · no eligible 8-ton Driver in this area";
      card.classList.add("vehicle-unavailable");
    }
  }
  async function refresh() {
    const version = ++requestVersion;
    const lat = Number(form.elements.pickup_latitude?.value);
    const lng = Number(form.elements.pickup_longitude?.value);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      status.textContent = "Confirm your pickup pin on the map to check local vehicle supply.";
      return;
    }
    const client = window.swiftHaulSupabase;
    if (!client?.auth?.getSession || !client?.functions?.invoke) {
      status.textContent = "Sign in to check verified vehicle availability.";
      return;
    }
    status.textContent = "Checking verified Drivers near your pickup…";
    try {
      const { data: sessionData } = await client.auth.getSession();
      if (!sessionData?.session?.access_token) {
        status.textContent = "Sign in to check verified vehicle availability.";
        return;
      }
      const { data, error } = await client.functions.invoke("customer-vehicle-availability", {
        body: { pickup_latitude: lat, pickup_longitude: lng, radius_km: 30 },
        headers: { Authorization: "Bearer " + sessionData.session.access_token }
      });
      if (version !== requestVersion) return;
      if (error || !data?.classes) throw new Error(data?.error || error?.message || "Availability could not be checked.");
      data.classes.forEach(item => {
        const value = Object.keys(classByValue).find(key => classByValue[key] === item.id);
        if (value) showCardState(value, item);
      });
      const available = data.classes.filter(item => item.status !== "unavailable").length;
      status.textContent = available
        ? available + " vehicle categories have verified nearby supply. Availability is indicative and rechecked at booking."
        : "No verified online vehicles found within the local search areas. You may still request dispatch assistance.";
      status.dataset.state = available ? "available" : "unavailable";
    } catch (error) {
      if (version !== requestVersion) return;
      status.textContent = "Vehicle availability could not be confirmed. You can still continue; dispatch will verify supply.";
      status.dataset.state = "unknown";
      console.warn("Customer vehicle availability lookup failed:", error);
    }
  }
  document.addEventListener("swift-haul:locations-confirmed", () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 100);
  });
  document.addEventListener("account-ready", () => {
    if (form.elements.pickup_latitude?.value && form.elements.pickup_longitude?.value && form.elements.dropoff_latitude?.value && form.elements.dropoff_longitude?.value) refresh();
  });
  function invalidateAvailability() {
    requestVersion++;
    clearTimeout(refreshTimer);
    clearCardStates();
    status.textContent = "Confirm both map locations to refresh nearby vehicle availability.";
    status.dataset.state = "pending";
  }
  form.elements.pickup?.addEventListener("change", invalidateAvailability);
  form.addEventListener("input", event => {
    if (event.target?.name === "pickup") {
      invalidateAvailability();
    }
  });
})();