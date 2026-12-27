(() => {
  // Native Android/iOS builds use platform privacy disclosures and SDK consent,
  // not the browser cookie-preferences modal. Keep the modal for web app users.
  const capacitor = window.Capacitor;
  const nativeApp = capacitor?.isNativePlatform?.() === true
    || ["android", "ios"].includes(capacitor?.getPlatform?.());
  if (nativeApp) {
    window.SwiftHaulMobilePrivacy = { open() {}, close() {}, read: () => null };
    return;
  }
  if (window.SwiftHaulMobilePrivacy) return;
  const app = document.body?.dataset?.app || "customer";
  const key = "swifthaul-mobile-cookie-preferences-v1-" + app;
  const policyVersion = "2026-12-24-v1";
  const defaults = { necessary: true, functional: false, analytics: false, marketing: false };
  let backdrop, controls = {}, trigger, openedForFirstUse = false;

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (saved?.policyVersion === policyVersion && saved.categories) {
        return { ...defaults, ...saved.categories, necessary: true };
      }
    } catch {}
    return null;
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function build() {
    if (backdrop) return;
    backdrop = element("section", "sh-mobile-privacy-backdrop");
    backdrop.hidden = true;
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-labelledby", "sh-mobile-privacy-title");
    const card = element("div", "sh-mobile-privacy-card");
    const close = element("button", "sh-mobile-privacy-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close cookie preferences");
    close.addEventListener("click", closeDialog);
    const kicker = element("p", "sh-mobile-privacy-kicker", "SWIFTHAUL//SA · PRIVACY CENTRE");
    const title = element("h2", "sh-mobile-privacy-title", "Cookie preferences");
    title.id = "sh-mobile-privacy-title";
    const intro = element("p", "sh-mobile-privacy-intro", "Before continuing, review the SwiftHaul legal documents and your cookie settings. You can update your choices whenever you like.");
    const legal = element("p", "sh-mobile-privacy-legal");
    const privacy = document.createElement("a");
    privacy.href = "https://swifthaul-sa.co.za/privacy/"; privacy.target = "_blank"; privacy.rel = "noopener noreferrer"; privacy.textContent = "POPIA Privacy Policy";
    if (app === "customer" || app === "driver") {
      const terms = document.createElement("a");
      terms.href = app === "customer" ? "https://swifthaul-sa.co.za/customer/terms.html" : "https://swifthaul-sa.co.za/driver/terms.html";
      terms.target = "_blank"; terms.rel = "noopener noreferrer"; terms.textContent = app === "driver" ? "Driver Terms" : "Customer Terms";
      legal.append("Before continuing, review the ", terms, " and ", privacy, ". Essential cookies remain active; optional categories are your choice.");
    } else {
      legal.append("Before continuing, review the ", privacy, ". Essential cookies remain active; optional categories are your choice.");
    }
    const list = element("div", "sh-mobile-privacy-list");
    const categories = [
      ["necessary", "Strictly necessary", "Required for security, sign-in, session continuity and core platform operation. These are always active.", true],
      ["functional", "Functional", "Remember optional preferences and support enhanced, non-essential features.", false],
      ["analytics", "Analytics", "Help us understand platform usage and improve performance through aggregated measurements.", false],
      ["marketing", "Marketing", "Allow advertising or campaign measurement technologies. SwiftHaul does not enable these by default.", false]
    ];
    categories.forEach(([id, name, description, locked]) => {
      const row = element("label", "sh-mobile-privacy-row");
      const copy = element("span", "sh-mobile-privacy-copy");
      copy.append(element("strong", "", name), element("small", "", description));
      const wrap = element("span", "sh-mobile-privacy-switch");
      const input = document.createElement("input");
      input.type = "checkbox"; input.checked = locked ? true : !!defaults[id];
      if (locked) input.disabled = true;
      input.setAttribute("aria-label", name);
      const visual = document.createElement("i"); visual.setAttribute("aria-hidden", "true");
      wrap.append(input, visual); row.append(copy, wrap); list.append(row); controls[id] = input;
    });
    const note = element("p", "sh-mobile-privacy-note", "Your cookie preferences are stored on this device. They do not replace the separate Terms and POPIA acknowledgements collected during account registration.");
    const actions = element("div", "sh-mobile-privacy-actions");
    const accept = element("button", "", "Accept all"); accept.type = "button";
    const save = element("button", "sh-mobile-privacy-save", "Save my choices"); save.type = "button";
    accept.addEventListener("click", () => saveChoices({ necessary: true, functional: true, analytics: true, marketing: true }));
    save.addEventListener("click", () => saveChoices(Object.fromEntries(Object.entries(controls).map(([id, input]) => [id, !!input.checked]))));
    actions.append(accept, save);
    const version = element("p", "sh-mobile-privacy-version", "Preference record · Policy " + policyVersion);
    card.append(close, kicker, title, intro, legal, list, note, actions, version);
    backdrop.append(card);
    backdrop.addEventListener("click", event => { if (event.target === backdrop) closeDialog(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape" && !backdrop.hidden) closeDialog(); });
    document.body.append(backdrop);
  }
  function openDialog() {
    build();
    const current = read() || defaults;
    Object.entries(controls).forEach(([id, input]) => { input.checked = id === "necessary" ? true : !!current[id]; });
    backdrop.hidden = false;
    backdrop.querySelector(".sh-mobile-privacy-close")?.focus();
  }
  function closeDialog() {
    if (backdrop) backdrop.hidden = true;
    trigger?.focus();
  }
  function saveChoices(categories) {
    const normalized = { ...defaults, ...categories, necessary: true };
    const record = { categories: normalized, consentAt: new Date().toISOString(), policyVersion };
    try { localStorage.setItem(key, JSON.stringify(record)); } catch {}
    document.documentElement.dataset.cookieFunctional = String(normalized.functional);
    document.documentElement.dataset.cookieAnalytics = String(normalized.analytics);
    document.documentElement.dataset.cookieMarketing = String(normalized.marketing);
    window.SwiftHaulConsent = { categories: normalized, policyVersion, hasChoice: true };
    document.dispatchEvent(new CustomEvent("swifthaul:consent-updated", { detail: window.SwiftHaulConsent }));
    closeDialog();
  }
  function mountTrigger() {
    const footer = document.querySelector("footer.footer");
    if (!footer || footer.querySelector("[data-mobile-privacy-trigger]")) return;
    trigger = element("button", "sh-mobile-privacy-trigger", "Cookie preferences");
    trigger.type = "button"; trigger.dataset.mobilePrivacyTrigger = "true";
    trigger.addEventListener("click", openDialog);
    footer.append(trigger);
  }
  function afterFirstUse() {
    if (openedForFirstUse || document.body.dataset.guestPreview === "true") return;
    openedForFirstUse = true;
    if (!read()) openDialog();
  }
  window.SwiftHaulMobilePrivacy = { open: openDialog, close: closeDialog, read };
  mountTrigger();
  document.addEventListener("account-ready", () => { mountTrigger(); });
  document.addEventListener("swifthaul:first-use-setup-complete", afterFirstUse);
  document.addEventListener("account-cleared", closeDialog);
  document.addEventListener("guest-preview", closeDialog);
  if (document.body.dataset.authState === "ready") mountTrigger();
})();
