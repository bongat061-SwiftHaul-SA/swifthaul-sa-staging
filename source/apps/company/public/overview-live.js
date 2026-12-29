(() => {
  const body = document.body;
  if (!body || body.dataset.app !== "company") return;
  const guide = document.getElementById("company-overview-guide");
  const grid = document.getElementById("overview-kpi-grid");
  const alertList = document.getElementById("overview-alert-list");
  const updated = document.getElementById("overview-last-updated");
  const refresh = document.getElementById("overview-refresh");
  if (!guide || !grid || !alertList || !refresh) return;

  const number = value => new Intl.NumberFormat("en-ZA").format(Number(value || 0));
  const formatTime = value => {
    if (!value) return "Time not recorded";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Time not recorded" :
      new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(date);
  };
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);
    return node;
  };
  const cards = [
    ["Total bookings", "total_bookings", "All booking records", "dispatch"],
    ["Active deliveries", "active_deliveries", "Pending through in-transit", "dispatch"],
    ["Delivered this month", "delivered_month_to_date", "Status marked delivered · SAST", "reports"],
    ["Online eligible drivers", "online_eligible_drivers", "Approved, active and enabled to go online", "drivers"],
    ["Approved drivers", "approved_drivers", "Active approved driver accounts", "drivers"],
    ["Pending driver applications", "pending_driver_applications", "Awaiting verification or onboarding review", "drivers"],
    ["Active customer accounts", "active_customer_accounts", "Currently active customer accounts", "customers"],
    ["New customers this month", "new_customers_month_to_date", "Active customer accounts created this month", "customers"],
    ["Unresolved operations alerts", "open_operations_alerts", "New or acknowledged events", "operations-alerts"],
    ["Failed notification attempts", "failed_notifications_7d", "Last 7 days · delivery attempts", "notifications"]
  ];

  function setTopStats(data) {
    const stats = guide.parentElement?.querySelector(".stats");
    if (!stats) return;
    const items = [
      ["Total bookings", data.total_bookings],
      ["Online eligible drivers", data.online_eligible_drivers],
      ["Delivered bookings", data.delivered_bookings]
    ];
    [...stats.querySelectorAll(".stat")].forEach((node, index) => {
      if (!items[index]) return;
      const label = node.querySelector("span");
      const value = node.querySelector("strong");
      if (label) label.textContent = items[index][0];
      if (value) value.textContent = number(items[index][1]);
    });
  }

  function renderCards(data) {
    grid.replaceChildren();
    cards.forEach(([label, key, note, page]) => {
      const card = make("a", "overview-kpi" + ((key === "pending_driver_applications" || key === "open_operations_alerts" || key === "failed_notifications_7d") && Number(data[key]) > 0 ? " is-attention" : ""));
      card.href = "?page=" + page;
      card.dataset.page = page;
      card.append(make("span", "", label), make("strong", "", number(data[key])), make("small", "", note));
      grid.append(card);
    });
  }

  function renderAlerts(alerts) {
    alertList.replaceChildren();
    if (!Array.isArray(alerts) || !alerts.length) {
      alertList.append(make("p", "subtle", "No unresolved operational alerts are currently recorded."));
      return;
    }
    const list = make("div", "overview-alert-list");
    alerts.forEach(alert => {
      const page = alert.related_waybill ? "dispatch" : "operations-alerts";
      const item = make("a", "overview-alert-item");
      item.href = "?page=" + page;
      item.dataset.page = page;
      const severity = String(alert.severity || "info").toLowerCase();
      item.append(make("span", "overview-alert-severity is-" + severity, severity));
      const copy = make("span", "overview-alert-copy");
      copy.append(make("strong", "", alert.title || "Operational alert"));
      copy.append(make("span", "", alert.message || "No additional details recorded."));
      item.append(copy, make("time", "", formatTime(alert.created_at)));
      list.append(item);
    });
    alertList.append(list);
  }

  let loading = false;
  let lastLoaded = 0;
  async function load() {
    if (loading || guide.hidden) return;
    const client = window.swiftHaulSupabase;
    if (!client?.functions?.invoke) {
      updated.textContent = "Admin connection is not ready";
      grid.replaceChildren(make("p", "subtle", "Sign in again or refresh the page to reconnect to secure operational data."));
      return;
    }
    loading = true;
    refresh.disabled = true;
    updated.textContent = "Refreshing live records…";
    try {
      const { data, error } = await client.functions.invoke("company-overview-admin", { method: "GET" });
      if (error || !data || data.error) throw new Error(data?.message || data?.error || error?.message || "Overview data is unavailable.");
      setTopStats(data);
      renderCards(data);
      renderAlerts(data.recent_alerts || []);
      updated.textContent = "Updated " + formatTime(data.generated_at) + " SAST";
      lastLoaded = Date.now();
    } catch (error) {
      updated.textContent = "Live data unavailable";
      grid.replaceChildren(make("p", "subtle", error?.message || "Unable to load operational data. Use Refresh data to try again."));
      alertList.replaceChildren(make("p", "subtle", "Operational alerts could not be loaded."));
    } finally {
      loading = false;
      refresh.disabled = false;
    }
  }

  window.swiftHaulLoadOverview = load;
  refresh.addEventListener("click", load);
  if ((new URLSearchParams(location.search).get("page") || "overview") === "overview") {
    window.setTimeout(load, 1200);
  }
  window.setInterval(() => {
    if (!guide.hidden && Date.now() - lastLoaded >= 60000) load();
  }, 15000);
})();