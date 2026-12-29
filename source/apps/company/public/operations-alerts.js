(() => {
  if (document.body?.dataset.app !== "company") return;
  const panel = document.getElementById("operations-alerts-admin");
  const list = document.getElementById("operations-alert-list");
  const status = document.getElementById("operations-alert-status");
  const refresh = document.getElementById("operations-alert-refresh");
  const filter = document.getElementById("operations-alert-filter");
  if (!panel || !list || !status || !refresh || !filter) return;

  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);
    return node;
  };
  const dateText = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Time not recorded" :
      new Intl.DateTimeFormat("en-ZA", { timeZone:"Africa/Johannesburg", dateStyle:"medium", timeStyle:"short" }).format(date) + " SAST";
  };
  let loading = false;
  async function runAction(action, id, button) {
    const client = window.swiftHaulSupabase;
    if (!client?.functions?.invoke) { status.textContent = "Administrator connection unavailable. Sign in again."; return; }
    button.disabled = true;
    status.textContent = action === "resolve" ? "Resolving alert…" : "Acknowledging alert…";
    try {
      const { data, error } = await client.functions.invoke("operations-centre", { body:{ action, id } });
      if (error || !data || data.error) throw new Error(data?.error || error?.message || "Unable to update the alert.");
      await load();
    } catch (error) {
      status.textContent = error?.message || "Unable to update the alert.";
      button.disabled = false;
    }
  }
  function render(events) {
    list.replaceChildren();
    if (!events.length) {
      list.append(make("p", "subtle", "There are no unresolved operational alerts in this view."));
      return;
    }
    events.forEach(event => {
      const card = make("article", "operations-alert-admin-card");
      const content = make("div", "operations-alert-admin-content");
      const meta = make("div", "operations-alert-admin-meta");
      meta.append(make("span", String(event.severity || "info").toLowerCase(), event.severity || "info"));
      meta.append(make("span", "", event.category || "system"));
      meta.append(make("span", "", event.status || "new"));
      content.append(meta, make("h3", "", event.title || "Operational alert"), make("p", "", event.message || "No additional details recorded."));
      const time = make("time", "", dateText(event.created_at));
      content.append(time);
      const actions = make("div", "operations-alert-admin-actions");
      if (event.related_waybill) {
        const dispatch = make("a", "", "Open dispatch");
        dispatch.href = "?page=dispatch";
        dispatch.dataset.page = "dispatch";
        actions.append(dispatch);
      }
      if (event.status === "new") {
        const acknowledge = make("button", "", "Acknowledge");
        acknowledge.type = "button";
        acknowledge.addEventListener("click", () => runAction("acknowledge", event.id, acknowledge));
        actions.append(acknowledge);
      }
      const resolve = make("button", "resolve", "Resolve");
      resolve.type = "button";
      resolve.addEventListener("click", () => runAction("resolve", event.id, resolve));
      actions.append(resolve);
      card.append(content, actions);
      list.append(card);
    });
  }
  async function load() {
    if (loading || panel.hidden) return;
    const client = window.swiftHaulSupabase;
    if (!client?.functions?.invoke) {
      status.textContent = "Administrator connection unavailable. Sign in again or refresh.";
      return;
    }
    loading = true;
    refresh.disabled = true;
    status.textContent = "Loading operational alerts…";
    try {
      const selected = filter.value;
      const body = { action:"list" };
      if (selected) body.status = selected;
      const { data, error } = await client.functions.invoke("operations-centre", { body });
      if (error || !data || data.error) throw new Error(data?.error || error?.message || "Operational alerts unavailable.");
      const events = (Array.isArray(data.events) ? data.events : []).filter(event => event.status !== "resolved");
      render(events);
      status.textContent = events.length + " unresolved alert" + (events.length === 1 ? "" : "s") + " shown.";
    } catch (error) {
      list.replaceChildren();
      status.textContent = error?.message || "Unable to load operational alerts.";
    } finally {
      loading = false;
      refresh.disabled = false;
    }
  }
  window.swiftHaulLoadOperationsAlerts = load;
  refresh.addEventListener("click", load);
  filter.addEventListener("change", load);
  if (new URLSearchParams(location.search).get("page") === "operations-alerts") window.setTimeout(load, 1200);
})();