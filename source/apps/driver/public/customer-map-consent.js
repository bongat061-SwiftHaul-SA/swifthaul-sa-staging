(() => {
  if (document.body.dataset.app !== "driver") return;
  const panel = document.getElementById("availability");
  if (!panel || panel.querySelector("#customer-map-consent")) return;
  const section = document.createElement("section");
  section.id = "customer-map-consent";
  section.className = "customer-map-consent";
  section.innerHTML = '<h3>Share your location availability</h3><p>When you are Online and choose Share Location, nearby customers and authorised Company Admin availability views can see an approximate, grouped area for your location. Your name, phone number and exact GPS position are not shown. This is optional and can be stopped at any time.</p><label><input type="checkbox" id="customer-map-opt-in"><span>Allow my approximate online area to appear on nearby-driver maps.</span></label><div class="customer-map-consent-actions"><button type="button" id="customer-map-share">Share Location</button><button type="button" id="customer-map-stop" disabled>Stop Sharing</button></div><p id="customer-map-consent-status" role="status" aria-live="polite">Loading your privacy preference…</p>';
  const controls = panel.querySelector(".driver-availability-controls");
  (controls || panel).after(section);
  const checkbox = section.querySelector("#customer-map-opt-in");
  const share = section.querySelector("#customer-map-share");
  const stop = section.querySelector("#customer-map-stop");
  const status = section.querySelector("#customer-map-consent-status");
  let loaded = false, saving = false;
  async function invoke(action, opt_in) {
    const client = window.swiftHaulSupabase;
    if (!client) throw new Error("Secure account connection unavailable.");
    const { data, error } = await client.functions.invoke("customer-driver-availability", {
      body: action === "get_consent" ? { action } : { action, opt_in }
    });
    if (error || data?.error) throw new Error(data?.error || error?.message || "Privacy preference could not be saved.");
    return data;
  }
  function controlsState() {
    share.disabled = !loaded || saving || checkbox.checked;
    stop.disabled = !loaded || saving || !checkbox.checked;
  }
  async function save(next) {
    if (!loaded || saving) return;
    saving = true; checkbox.disabled = true; controlsState();
    status.textContent = next ? "Enabling approximate location sharing…" : "Stopping approximate location sharing…";
    try {
      const data = await invoke("set_consent", next);
      checkbox.checked = data.opt_in === true;
      status.textContent = checkbox.checked
        ? "Sharing preference saved. Choose Go Online to publish, or your online GPS will now update."
        : "Sharing stopped. Your approximate location has been removed from the customer availability map.";
      document.dispatchEvent(new CustomEvent("swifthaul:availability-map-consent-changed", { detail: { opt_in: checkbox.checked } }));
      document.dispatchEvent(new CustomEvent(checkbox.checked ? "swifthaul:share-location-start" : "swifthaul:share-location-stop"));
    } catch (error) {
      checkbox.checked = !next;
      status.textContent = error.message;
    } finally { saving = false; checkbox.disabled = false; controlsState(); }
  }
  async function load() {
    loaded = false; checkbox.disabled = true; share.disabled = true; stop.disabled = true;
    status.textContent = "Loading your privacy preference…";
    try {
      const data = await invoke("get_consent");
      checkbox.checked = data.opt_in === true;
      status.textContent = checkbox.checked ? "Approximate map sharing is ON." : "Approximate map sharing is OFF.";
      loaded = true; checkbox.disabled = false; controlsState();
      if (checkbox.checked) document.dispatchEvent(new CustomEvent("swifthaul:share-location-start"));
    } catch (error) { status.textContent = error.message; }
  }
  checkbox.addEventListener("change", () => save(checkbox.checked));
  share.addEventListener("click", () => save(true));
  stop.addEventListener("click", () => save(false));
  document.addEventListener("account-ready", load);
  document.addEventListener("account-cleared", () => {
    loaded = false; checkbox.checked = false; checkbox.disabled = true; controlsState();
    status.textContent = "Sign in to manage location sharing.";
  });
  document.addEventListener("guest-preview", () => {
    loaded = false; checkbox.checked = false; checkbox.disabled = true; controlsState();
    status.textContent = "Sign in to manage location sharing.";
  });
})();