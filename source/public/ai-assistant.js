(() => {
  "use strict";
  if (window.__swiftHaulAiMounted) return;
  window.__swiftHaulAiMounted = true;

  const app = document.body.dataset.app === "driver" ? "driver" : "customer";
  const endpoint = "https://swifthaul-ai-api.swifthaul-sa.workers.dev/chat";
  const workspace = document.getElementById("workspace");
  const guestBanner = document.getElementById("guest-banner");
  if (!workspace) return;

  const panel = document.createElement("section");
  panel.id = "swift-haul-ai-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "SwiftHaul AI Assistant");
  panel.setAttribute("aria-modal", "false");
  panel.hidden = true;
  panel.innerHTML = '<header class="swift-haul-ai-head"><div><strong>SwiftHaul AI Assistant</strong><small>24/7 automated help · not a human agent</small></div><button id="swift-haul-ai-close" type="button" aria-label="Close AI assistant">×</button></header><div id="swift-haul-ai-log" aria-live="polite"></div><form id="swift-haul-ai-form"><label class="swift-haul-ai-sr" for="swift-haul-ai-input">Ask SwiftHaul AI</label><textarea id="swift-haul-ai-input" rows="1" maxlength="1200" placeholder="Ask a SwiftHaul question…" required></textarea><button id="swift-haul-ai-send" type="submit">Send</button></form><a id="swift-haul-ai-human" href="https://wa.me/27615083880?text=Hello%20SwiftHaul%2C%20I%20need%20human%20support." target="_blank" rel="noopener noreferrer">Need a person? Chat with SwiftHaul on WhatsApp ↗</a>';

  const launcherWrap = document.createElement("div");
  launcherWrap.id = "swift-haul-ai-launcher-wrap";
  launcherWrap.hidden = true;
  const launcher = document.createElement("button");
  launcher.id = "swift-haul-ai-launcher";
  launcher.type = "button";
  launcher.className = "swift-haul-ai-launcher";
  launcher.innerHTML = '<span aria-hidden="true">✦</span>';
  launcher.setAttribute("aria-label", "Open SwiftHaul AI Assistant");
  launcher.title = "SwiftHaul AI";
  const dismiss = document.createElement("button");
  dismiss.id = "swift-haul-ai-launcher-dismiss";
  dismiss.type = "button";
  dismiss.textContent = "×";
  dismiss.setAttribute("aria-label", "Hide SwiftHaul AI launcher");
  dismiss.title = "Hide AI assistant button";
  launcherWrap.append(launcher, dismiss);
  document.body.append(panel, launcherWrap);

  const log = panel.querySelector("#swift-haul-ai-log");
  const form = panel.querySelector("#swift-haul-ai-form");
  const input = panel.querySelector("#swift-haul-ai-input");
  const send = panel.querySelector("#swift-haul-ai-send");
  let messages = [];
  let welcomeShown = false;
  let launcherDismissed = false;

  function addMessage(role, text) {
    const node = document.createElement("div");
    node.className = "swift-haul-ai-message " + role;
    node.textContent = text;
    log.append(node);
    log.scrollTop = log.scrollHeight;
  }

  function hasSignedInAccess() {
    return !workspace.hidden && (!guestBanner || guestBanner.hidden);
  }

  function syncAccess() {
    const allowed = hasSignedInAccess();
    if (!allowed) {
      launcherWrap.hidden = true;
      panel.hidden = true;
      launcher.setAttribute("aria-expanded", "false");
      return false;
    }
    if (!launcherDismissed && panel.hidden) launcherWrap.hidden = false;
    return true;
  }

  function open() {
    if (!syncAccess()) return;
    panel.hidden = false;
    launcherWrap.hidden = true;
    launcher.setAttribute("aria-expanded", "true");
    if (!welcomeShown) {
      addMessage("assistant", "Hello! I'm SwiftHaul's automated assistant. I can help with general booking, delivery and app questions. Please don't share passwords, payment details or private documents here.");
      welcomeShown = true;
    }
    panel.querySelector("#swift-haul-ai-close").focus({ preventScroll: true });
    input.focus({ preventScroll: true });
  }

  function close() {
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    syncAccess();
    if (!launcherWrap.hidden) launcher.focus({ preventScroll: true });
  }

  launcher.addEventListener("click", open);
  dismiss.addEventListener("click", event => {
    event.stopPropagation();
    launcherDismissed = true;
    panel.hidden = true;
    launcherWrap.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
  });
  panel.querySelector("#swift-haul-ai-close").addEventListener("click", close);

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || send.disabled || !hasSignedInAccess()) return;
    input.value = "";
    messages.push({ role: "user", content: text });
    messages = messages.slice(-8);
    addMessage("user", text);
    send.disabled = true;
    send.textContent = "…";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: app, messages })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Assistant temporarily unavailable.");
      const reply = String(data.reply || "").slice(0, 4000);
      if (!reply) throw new Error("No reply received. Please contact SwiftHaul Support.");
      messages.push({ role: "assistant", content: reply });
      addMessage("assistant", reply);
    } catch (error) {
      addMessage("assistant", error.message || "SwiftHaul AI is unavailable. Please use WhatsApp human support or the Support Centre.");
    } finally {
      send.disabled = false;
      send.textContent = "Send";
      if (!panel.hidden) input.focus();
    }
  });

  function accountLink() {
    if (!hasSignedInAccess()) return;
    const target = app === "driver" ? document.getElementById("account-details") : document.getElementById("settings");
    if (!target || target.querySelector("[data-swifthaul-ai-account]")) return;
    const link = document.createElement("a");
    link.href = "#swift-haul-ai-panel";
    link.className = "swift-haul-ai-account-link";
    link.dataset.swifthaulAiAccount = "true";
    link.textContent = "Open SwiftHaul AI Assistant";
    link.addEventListener("click", event => {
      event.preventDefault();
      launcherDismissed = false;
      open();
    });
    target.append(link);
  }

  const accessObserver = new MutationObserver(() => {
    syncAccess();
    if (hasSignedInAccess()) accountLink();
  });
  accessObserver.observe(workspace, { attributes: true, attributeFilter: ["hidden"] });
  if (guestBanner) accessObserver.observe(guestBanner, { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("account-ready", () => {
    syncAccess();
    accountLink();
  });
  document.addEventListener("swifthaul:page-change", accountLink);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) close();
  });

  syncAccess();
  if (hasSignedInAccess()) accountLink();
  window.setTimeout(() => {
    syncAccess();
    accountLink();
  }, 800);
  window.SwiftHaulAI = { open, close };
})();