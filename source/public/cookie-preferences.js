(() => {
  "use strict";
  const KEY = "swifthaul.cookiePreferences.v1";
  const POLICY_VERSION = "2026-12-11-v1";
  const defaults = { necessary: true, functional: false, analytics: false, marketing: false };
  const read = () => {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!value || value.policyVersion !== POLICY_VERSION) return null;
      return { ...defaults, ...value.categories, necessary: true };
    } catch { return null; }
  };
  const current = read() || { ...defaults };
  window.SwiftHaulConsent = { categories: current, policyVersion: POLICY_VERSION, hasChoice: !!read() };
  const el = (tag, attrs = {}, text = "") => {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (key === "className") node.className = value;
      else if (key === "checked") node.checked = value;
      else if (key === "hidden") node.hidden = value;
      else node.setAttribute(key, value);
    });
    if (text) node.textContent = text;
    return node;
  };
  const style = el("link", { rel: "stylesheet", href: document.body?.dataset?.app ? (document.body.dataset.app === "customer" ? "cookie-preferences.css" : "../public/cookie-preferences.css") : (location.pathname.includes("/privacy/") || location.pathname.startsWith("/support") ? "../public/cookie-preferences.css" : "./public/cookie-preferences.css") });
  document.head.appendChild(style);

  const manage = el("button", { type: "button", className: "sh-cookie-manage", "aria-haspopup": "dialog" }, "Cookie settings");
  const banner = el("section", { className: "sh-cookie-banner", role: "region", "aria-label": "Cookie preferences", hidden: true });
  const bannerCopy = el("div", { className: "sh-cookie-copy" });
  bannerCopy.append(el("strong", {}, "Your privacy choices"), el("p", {}, "Strictly necessary storage is always active. Optional functional, analytics and marketing categories are off by default. You can change your choices at any time."));
  const bannerActions = el("div", { className: "sh-cookie-actions" });
  const customize = el("button", { type: "button", className: "sh-cookie-secondary" }, "Customize");
  const reject = el("button", { type: "button", className: "sh-cookie-secondary" }, "Reject optional");
  const accept = el("button", { type: "button", className: "sh-cookie-primary" }, "Accept all");
  bannerActions.append(customize, reject, accept);
  banner.append(bannerCopy, bannerActions);

  const dialog = el("section", { className: "sh-cookie-dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "sh-cookie-title", hidden: true });
  const dialogCard = el("div", { className: "sh-cookie-card" });
  const dialogHead = el("div", { className: "sh-cookie-dialog-head" });
  const heading = el("div");
  heading.append(el("span", { className: "sh-cookie-kicker" }, "SWIFTHAUL//SA · PRIVACY CENTRE"), el("h2", { id: "sh-cookie-title" }, "Cookie preferences"));
  const close = el("button", { type: "button", className: "sh-cookie-close", "aria-label": "Close cookie preferences" }, "×");
  dialogHead.append(heading, close);
  dialogCard.append(dialogHead, el("p", { className: "sh-cookie-intro" }, "Before continuing, review the SwiftHaul legal documents and your cookie settings. Any saved choices are shown below; you can update them whenever you like."));
  const legalNotice = el("p", { className: "sh-cookie-version" });
  legalNotice.append(document.createTextNode("Before continuing, review the "), el("a", { href: "/customer/terms.html", target: "_blank", rel: "noopener noreferrer" }, "Customer Terms"), document.createTextNode(", "), el("a", { href: "/driver/terms.html", target: "_blank", rel: "noopener noreferrer" }, "Driver Terms"), document.createTextNode(" and "), el("a", { href: "/privacy/", target: "_blank", rel: "noopener noreferrer" }, "POPIA Privacy Policy"), document.createTextNode(". Essential cookies remain active; optional categories are your choice."));
  dialogCard.append(legalNotice);
  const categories = [
    ["necessary", "Strictly necessary", "Required for security, sign-in, session continuity and core platform operation. These are always active.", true],
    ["functional", "Functional", "Remember optional preferences and support enhanced, non-essential features.", false],
    ["analytics", "Analytics", "Help us understand platform usage and improve performance through aggregated measurements.", false],
    ["marketing", "Marketing", "Allow advertising or campaign measurement technologies. SwiftHaul does not enable these by default.", false]
  ];
  const controls = {};
  const list = el("div", { className: "sh-cookie-categories" });
  categories.forEach(([key, title, description, locked]) => {
    const row = el("label", { className: "sh-cookie-category" });
    const copy = el("span", { className: "sh-cookie-category-copy" });
    copy.append(el("strong", {}, title), el("small", {}, description));
    const input = el("input", { type: "checkbox", checked: locked ? true : !!current[key], ...(locked ? { disabled: true } : {}) });
    input.checked = locked ? true : !!current[key];
    controls[key] = input;
    const switchWrap = el("span", { className: "sh-cookie-switch" });
    switchWrap.append(input, el("i", { "aria-hidden": "true" }));
    row.append(copy, switchWrap);
    list.append(row);
  });
  const emailPrefsNote = el("p", { className: "sh-cookie-version" });
  emailPrefsNote.append(document.createTextNode("Email subscriptions are separate from cookie consent. "), el("a", { href: "/public/email-preferences.html" }, "Manage promotional email subscriptions"));
  dialogCard.append(list, emailPrefsNote);
  const footer = el("div", { className: "sh-cookie-dialog-actions" });
  const save = el("button", { type: "button", className: "sh-cookie-primary" }, "Save my choices");
  const acceptAll = el("button", { type: "button", className: "sh-cookie-secondary" }, "Accept all");
  footer.append(acceptAll, save);
  dialogCard.append(footer, el("p", { className: "sh-cookie-version" }, "Preference record · Policy " + POLICY_VERSION));
  dialog.append(dialogCard);
  // Customer and Driver browser apps use the dedicated mobile privacy centre.
  // Company Admin uses this shared centre on web, but native APKs skip browser cookie UI.
  const app = document.body?.dataset?.app || "";
  const capacitor = window.Capacitor;
  const nativeApp = capacitor?.isNativePlatform?.() === true
    || ["android", "ios"].includes(capacitor?.getPlatform?.());
  const appScreen = ["customer", "driver"].includes(app) || (nativeApp && app === "company");
  if (!appScreen) {
    const siteFooter = document.querySelector("footer.footer");
    if (siteFooter) siteFooter.append(manage);
    else document.body.append(manage);
    document.body.append(banner, dialog);
  }

  function applyCategories(categoriesValue, hasChoice = false) {
    window.SwiftHaulConsent = { categories: { ...defaults, ...categoriesValue, necessary: true }, policyVersion: POLICY_VERSION, hasChoice };
    document.documentElement.dataset.cookieFunctional = String(!!categoriesValue.functional);
    document.documentElement.dataset.cookieAnalytics = String(!!categoriesValue.analytics);
    document.documentElement.dataset.cookieMarketing = String(!!categoriesValue.marketing);
    document.dispatchEvent(new CustomEvent("swifthaul:consent-updated", { detail: window.SwiftHaulConsent }));
    document.querySelectorAll('script[type="text/plain"][data-consent-category]').forEach((placeholder) => {
      const category = placeholder.dataset.consentCategory;
      if (!window.SwiftHaulConsent.categories[category] || placeholder.dataset.loaded === "true") return;
      const script = document.createElement("script");
      for (const attr of placeholder.attributes) {
        if (["type", "data-consent-category", "data-src", "data-loaded"].includes(attr.name)) continue;
        script.setAttribute(attr.name, attr.value);
      }
      if (placeholder.dataset.src) script.src = placeholder.dataset.src;
      placeholder.dataset.loaded = "true";
      placeholder.after(script);
    });
  }
  function saveChoices(value) {
    const categoriesValue = { ...defaults, ...value, necessary: true };
    const record = { categories: categoriesValue, consentAt: new Date().toISOString(), policyVersion: POLICY_VERSION };
    try { localStorage.setItem(KEY, JSON.stringify(record)); } catch {}
    applyCategories(categoriesValue, true);
    banner.hidden = true;
    dialog.hidden = true;
    manage.focus();
  }
  function openDialog() {
    const saved = read() || defaults;
    Object.keys(controls).forEach(key => { controls[key].checked = key === "necessary" ? true : !!saved[key]; });
    dialog.hidden = false;
    close.focus();
  }
  if (!appScreen) {
    manage.addEventListener("click", openDialog);
    customize.addEventListener("click", openDialog);
    close.addEventListener("click", () => { dialog.hidden = true; manage.focus(); });
    reject.addEventListener("click", () => saveChoices(defaults));
    accept.addEventListener("click", () => saveChoices({ necessary: true, functional: true, analytics: true, marketing: true }));
    acceptAll.addEventListener("click", () => saveChoices({ necessary: true, functional: true, analytics: true, marketing: true }));
    save.addEventListener("click", () => saveChoices(Object.fromEntries(Object.entries(controls).map(([key, input]) => [key, !!input.checked]))));
    dialog.addEventListener("click", event => { if (event.target === dialog) { dialog.hidden = true; manage.focus(); } });
    document.addEventListener("keydown", event => { if (event.key === "Escape" && !dialog.hidden) { dialog.hidden = true; manage.focus(); } });
  }
  applyCategories(current, !!read());
  const supportPage = location.pathname.endsWith("/support/") || location.pathname.endsWith("/support");
  if (!appScreen && supportPage) openDialog();
  else if (!appScreen && !read()) banner.hidden = false;
})();