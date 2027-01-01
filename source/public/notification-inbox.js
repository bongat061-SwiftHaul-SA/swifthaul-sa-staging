(() => {
  const app = document.body.dataset.app;
  const appIds = { customer: "za.co.swifthaul.customer", driver: "za.co.swifthaul.driver" };
  const appId = appIds[app];
  if (!appId) return;
  const account = document.querySelector("#workspace .topbar .account");
  const client = () => window.swiftHaulSupabase;
  if (!account || account.querySelector(".sh-notification-wrap")) return;

  const style = document.createElement("style");
  style.textContent = `
    .sh-notification-wrap{position:relative;display:inline-flex;align-items:center;margin-left:8px}
    .sh-notification-bell{position:relative;display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border:1px solid #66717e;border-radius:12px;background:#17202a;color:#f4f6f8}
    .sh-notification-bell:hover{background:#263442}
    .sh-notification-badge{position:absolute;top:-6px;right:-6px;min-width:19px;height:19px;padding:0 5px;border:2px solid #090b0f;border-radius:20px;background:#d9e1e8;color:#111820;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center}
    .sh-notification-panel{position:fixed;left:0;top:0;right:auto;z-index:1500;width:min(390px,calc(100vw - 24px));max-height:min(72vh,620px);overflow:auto;padding:15px;border:1px solid #46515e;border-radius:16px;background:#101720;color:#f4f6f8;box-shadow:0 18px 48px rgba(0,0,0,.42)}
    .sh-notification-panel.is-page{position:fixed;inset:84px 18px 18px;z-index:2200;width:auto;max-height:none;border-radius:18px}
    .sh-notification-panel.is-page .sh-notification-list{grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))}
    .sh-notification-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
    .sh-notification-head strong{font-size:15px}
    .sh-notification-actions{display:flex;gap:8px}
    .sh-notification-actions button,.sh-notification-item button{border:1px solid #566373;border-radius:9px;background:#202b37;color:#f4f6f8;padding:7px 10px;font-size:11px;font-weight:800}
    .sh-notification-status{margin:8px 0;color:#aeb9c5;font-size:12px;line-height:1.5}
    .sh-notification-list{display:grid;gap:9px}
    .sh-notification-item{padding:12px;border:1px solid #35414e;border-radius:12px;background:#151e28}
    .sh-notification-item.is-unread{border-color:#aab8c8;background:#1b2733}
    .sh-notification-item-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
    .sh-notification-item strong{font-size:13px;line-height:1.4}
    .sh-notification-category{flex:none;color:#c3ceda;font-size:9px;text-transform:uppercase;letter-spacing:.08em}
    .sh-notification-item p{margin:6px 0;color:#c1cad4;font-size:12px;line-height:1.5;overflow-wrap:anywhere}
    .sh-notification-item time{display:block;margin:7px 0;color:#8f9ba8;font-size:10px}
    .sh-notification-item button{margin-top:5px}
    @media(max-width:560px){.sh-notification-bell{width:38px;height:38px}}
  `;
  document.head.append(style);

  const wrap = document.createElement("div");
  wrap.className = "sh-notification-wrap";
  const bell = document.createElement("button");
  bell.type = "button";
  bell.className = "sh-notification-bell";
  bell.setAttribute("aria-label", "Open notifications");
  bell.setAttribute("aria-expanded", "false");
  bell.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"></path><path d="M10 21h4"></path></svg>';
  const badge = document.createElement("span");
  badge.className = "sh-notification-badge";
  badge.hidden = true;
  badge.setAttribute("aria-label", "Unread notifications");
  bell.append(badge);

  const panel = document.createElement("section");
  panel.className = "sh-notification-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Notification inbox");
  const head = document.createElement("div");
  head.className = "sh-notification-head";
  const heading = document.createElement("strong");
  heading.textContent = "Notifications";
  const actions = document.createElement("div");
  actions.className = "sh-notification-actions";
  const markAll = document.createElement("button");
  markAll.type = "button";
  markAll.textContent = "Mark all read";
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.textContent = "Refresh";
  const viewAll = document.createElement("button");
  viewAll.type = "button";
  viewAll.textContent = "Full inbox";
  const back = document.createElement("button");
  back.type = "button";
  back.textContent = "Back";
  actions.append(markAll, refresh, viewAll, back);
  head.append(heading, actions);
  const status = document.createElement("p");
  status.className = "sh-notification-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const list = document.createElement("div");
  list.className = "sh-notification-list";
  panel.append(head, status, list);
  wrap.append(bell);
  document.body.append(panel);
  const signOut = account.querySelector("#sign-out");
  if (signOut) account.insertBefore(wrap, signOut);
  else account.append(wrap);

  let rows = [];
  let loading = false;
  const formatTime = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" });
  };
  function positionPanel() {
    if (panel.hidden || panel.classList.contains("is-page")) return;
    const rect = bell.getBoundingClientRect();
    const width = Math.min(390, Math.max(220, window.innerWidth - 24));
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.right - width));
    let top = rect.bottom + 8;
    const availableHeight = Math.min(panel.scrollHeight || 420, window.innerHeight - 24);
    if (top + availableHeight > window.innerHeight - 12) top = Math.max(12, rect.top - availableHeight - 8);
    panel.style.width = width + "px";
    panel.style.left = left + "px";
    panel.style.top = top + "px";
    panel.style.right = "auto";
  }
  function updateBadge() {
    const unread = rows.filter(row => !row.is_read).length;
    badge.hidden = unread === 0;
    badge.textContent = unread > 99 ? "99+" : String(unread);
    bell.setAttribute("aria-label", unread ? "Open notifications, " + unread + " unread" : "Open notifications");
  }
  function safeTarget(value) {
    const routes = app === "customer"
      ? new Set(["home","book","activity","tracking","wallet","account","inbox","notifications"])
      : new Set(["home","deliveries","history","availability","earnings","payouts","cash","membership","insurance-claims","account","inbox","notifications"]);
    try {
      const raw = String(value || "");
      if (raw.startsWith("//") || raw.split(/[?#]/)[0].split("/").includes("..")) throw new Error("unsafe path");
      const url = new URL(raw || location.pathname, location.href);
      if (url.origin !== location.origin || !["https:","http:"].includes(url.protocol)) throw new Error("foreign origin");
      let page = url.searchParams.get("page") || "notifications";
      if (!routes.has(page)) page = "notifications";
      const params = new URLSearchParams({ page });
      const waybill = url.searchParams.get("waybill");
      if (["activity","tracking"].includes(page) && waybill && /^[A-Za-z0-9_-]{1,100}$/.test(waybill)) params.set("waybill",waybill);
      return location.pathname + "?" + params.toString();
    } catch { return location.pathname + "?page=notifications"; }
  }
  async function markRead(row) {
    if (!row || row.is_read) return true;
    const sb = client();
    if (!sb) return false;
    const { data, error } = await sb.from("user_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", row.id).eq("app_id", appId).eq("is_read", false).select("id");
    if (error || !data?.length) {
      status.textContent = "Could not confirm this notification was marked read. Please refresh and try again.";
      return false;
    }
    row.is_read = true;
    updateBadge();
    return true;
  }
  function render() {
    list.replaceChildren();
    if (!rows.length) {
      status.textContent = "You are all caught up. New SwiftHaul alerts will appear here.";
      return;
    }
    status.textContent = rows.filter(row => !row.is_read).length + " unread · " + rows.length + " recent notifications";
    for (const row of rows) {
      const item = document.createElement("article");
      item.className = "sh-notification-item" + (row.is_read ? "" : " is-unread");
      const top = document.createElement("div");
      top.className = "sh-notification-item-top";
      const title = document.createElement("strong");
      title.textContent = row.title || "SwiftHaul update";
      const category = document.createElement("span");
      category.className = "sh-notification-category";
      category.textContent = String(row.category || "system").replaceAll("_", " ");
      top.append(title, category);
      const message = document.createElement("p");
      message.textContent = row.message || "";
      const time = document.createElement("time");
      time.dateTime = row.created_at || "";
      time.textContent = formatTime(row.created_at);
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = row.is_read ? "Open" : "Mark read & open";
      open.addEventListener("click", async () => {
        open.disabled = true;
        if (await markRead(row)) location.assign(safeTarget(row.deep_link));
        else open.disabled = false;
      });
      const read = document.createElement("button");
      read.type = "button";
      read.textContent = row.is_read ? "Read" : "Mark read";
      read.disabled = Boolean(row.is_read);
      read.addEventListener("click", async () => {
        read.disabled = true;
        if (await markRead(row)) { read.textContent = "Read"; item.classList.remove("is-unread"); render(); }
        else read.disabled = false;
      });
      item.append(top, message, time, open, read);
      list.append(item);
    }
  }
  async function load() {
    if (loading || document.body.dataset.authState !== "authenticated" || document.body.dataset.guestPreview === "true") return;
    loading = true;
    refresh.disabled = true;
    status.textContent = "Loading notifications…";
    try {
      const sb = client();
      if (!sb) throw new Error("Your secure app session is not ready.");
      const { data, error } = await sb.from("user_notifications")
        .select("id,title,message,category,deep_link,is_read,created_at")
        .eq("app_id", appId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      rows = data || [];
      updateBadge();
      render();
    } catch (error) {
      status.textContent = error?.message || "Notifications could not be loaded.";
    } finally {
      loading = false;
      refresh.disabled = false;
    }
  }
  function setPageMode(active) {
    panel.classList.toggle("is-page", active);
    if (active) { panel.hidden = false; bell.setAttribute("aria-expanded", "true"); void load(); }
    else { panel.hidden = true; bell.setAttribute("aria-expanded", "false"); }
  }
  viewAll.addEventListener("click", () => location.assign(location.pathname + "?page=notifications"));
  back.addEventListener("click", () => location.assign(location.pathname + "?page=home"));
  document.addEventListener("swifthaul:page-change", event => setPageMode(event.detail?.page === "notifications"));
  if (new URLSearchParams(location.search).get("page") === "notifications") setPageMode(true);
  bell.addEventListener("click", async () => {
    const opening = panel.hidden;
    panel.hidden = !opening;
    bell.setAttribute("aria-expanded", String(opening));
    if (opening) { positionPanel(); await load(); positionPanel(); }
  });
  window.addEventListener("resize", positionPanel);
  window.addEventListener("scroll", positionPanel, true);
  refresh.addEventListener("click", load);
  markAll.addEventListener("click", async () => {
    markAll.disabled = true;
    try {
      const sb = client();
      if (!sb) throw new Error("Your secure app session is not ready.");
      const { data, error } = await sb.from("user_notifications")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq("app_id", appId).eq("is_read", false).select("id");
      if (error) throw error;
      const updated = new Set((data || []).map(row => row.id));
      rows.forEach(row => { if (updated.has(row.id)) row.is_read = true; });
      updateBadge();
      render();
    } catch (error) {
      status.textContent = error?.message || "Could not mark notifications as read.";
    } finally { markAll.disabled = false; }
  });
  document.addEventListener("click", event => {
    if (!panel.classList.contains("is-page") && !wrap.contains(event.target) && !panel.contains(event.target)) {
      panel.hidden = true;
      bell.setAttribute("aria-expanded", "false");
    }
  });
  document.addEventListener("account-ready", () => { wrap.hidden = false; void load(); });
  document.addEventListener("account-cleared", () => {
    rows = [];
    updateBadge();
    panel.hidden = true;
    wrap.hidden = true;
    list.replaceChildren();
    status.textContent = "Sign in to view notifications.";
  });
  navigator.serviceWorker?.addEventListener?.("message", event => {
    if (event.data?.type === "swifthaul:push-notification") void load();
  });
  wrap.hidden = document.body.dataset.authState !== "authenticated" || document.body.dataset.guestPreview === "true";
  if (wrap.hidden && panel.classList.contains("is-page")) panel.hidden = true;
  if (!wrap.hidden) void load();
})();