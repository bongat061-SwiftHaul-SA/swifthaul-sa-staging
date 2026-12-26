(() => {
  "use strict";
  const API_URL = "https://swifthaul-ai-api.swifthaul-sa.workers.dev/chat";
  const launcher = document.getElementById("swift-haul-ai-launcher");
  const launcherWrap = document.getElementById("swift-haul-ai-launcher-wrap");
  const dismiss = document.getElementById("swift-haul-ai-launcher-dismiss");
  const popup = document.getElementById("swift-haul-ai-popup");
  const close = document.getElementById("swift-haul-ai-close");
  const messagesEl = document.getElementById("swift-ai-messages");
  const form = document.getElementById("swift-ai-form");
  const input = document.getElementById("swift-ai-input");
  const send = document.getElementById("swift-ai-send");
  if (!launcher || !popup || !close || !messagesEl || !form || !input || !send) return;

  const history = [];
  let busy = false;
  const addMessage = (role, content, extraClass = "") => {
    const item = document.createElement("p");
    item.className = "swift-ai-message " + role + (extraClass ? " " + extraClass : "");
    item.textContent = content;
    messagesEl.append(item);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return item;
  };
  const setOpen = open => {
    popup.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) input.focus({ preventScroll: true });
    else launcher.focus({ preventScroll: true });
  };
  launcher.addEventListener("click", () => setOpen(popup.hidden));
  close.addEventListener("click", () => setOpen(false));
  dismiss?.addEventListener("click", event => {
    event.stopPropagation();
    if (!popup.hidden) setOpen(false);
    if (launcherWrap) launcherWrap.hidden = true;
    else launcher.hidden = true;
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !popup.hidden) setOpen(false);
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || busy) return;
    addMessage("user", message);
    history.push({ role: "user", content: message });
    input.value = "";
    busy = true;
    send.disabled = true;
    const typing = document.createElement("p");
    typing.className = "swift-ai-typing";
    typing.textContent = "SwiftHaul AI is replying…";
    messagesEl.append(typing);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "customer", messages: history.slice(-8) })
      });
      const data = await response.json().catch(() => ({}));
      typing.remove();
      if (!response.ok || typeof data.reply !== "string") {
        throw new Error(data.error || "SwiftHaul AI is temporarily unavailable. Please use the human support options on this page.");
      }
      history.push({ role: "assistant", content: data.reply });
      addMessage("assistant", data.reply);
    } catch (error) {
      typing.remove();
      addMessage("assistant", error && error.message ? error.message : "I couldn’t connect just now. Please try again or contact our support team.", "error");
      history.pop();
    } finally {
      busy = false;
      send.disabled = false;
      input.focus({ preventScroll: true });
    }
  });
})();