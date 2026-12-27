(() => {
  "use strict";
  const launcher = document.getElementById("swift-haul-ai-launcher");
  const popup = document.getElementById("swift-haul-ai-popup");
  const closeButton = document.getElementById("swift-haul-ai-close");
  const launcherWrap = document.getElementById("swift-haul-ai-launcher-wrap");
  const launcherDismiss = document.getElementById("swift-haul-ai-launcher-dismiss");
  const frame = document.getElementById("swift-haul-ai-frame");
  if (!launcher || !popup || !closeButton || !frame) return;

  const endpoint = "https://swifthaul-ai-api.swifthaul-sa.workers.dev/chat";
  let history = [];
  let busy = false;
  const toast = document.createElement("p");
  toast.className = "support-chat-dismissed-note";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  toast.textContent = "Chat closed. You can return anytime using this Support button, or refresh the page.";
  Object.assign(toast.style, { position:"fixed", right:"20px", bottom:"82px", zIndex:"82", maxWidth:"min(340px,calc(100vw - 32px))", margin:"0", padding:"12px 15px", border:"1px solid #657487", borderRadius:"8px", background:"#111821", color:"#eef2f7", boxShadow:"0 12px 35px #0009", fontSize:"12px", lineHeight:"1.5", display:"none" });
  document.body.append(toast);
  let toastTimer = 0;

  frame.innerHTML = '<div class="landing-ai-messages" id="landing-ai-messages" role="log" aria-live="polite"><div class="landing-ai-message assistant">Hello! I’m SwiftHaul AI. I can help with general booking, delivery, driver and app questions. What can I help you with?</div></div><form class="landing-ai-form" id="landing-ai-form"><textarea id="landing-ai-input" rows="2" maxlength="1200" placeholder="Type your message…" aria-label="Your message" required></textarea><button type="submit">Send ↗</button></form><a class="landing-ai-human" href="https://wa.me/27615083880?text=Hello%20SwiftHaul%2C%20I%20need%20human%20support." target="_blank" rel="noopener noreferrer">Need a person? Chat with SwiftHaul on WhatsApp ↗</a><p class="landing-ai-note">Automated assistance. Please do not share passwords, one-time codes or payment details.</p>';
  const messages = frame.querySelector("#landing-ai-messages");
  const form = frame.querySelector("#landing-ai-form");
  const input = frame.querySelector("#landing-ai-input");
  const send = form.querySelector("button");

  const addMessage = (role, value) => {
    const node = document.createElement("div");
    node.className = "landing-ai-message " + role;
    node.textContent = value;
    messages.append(node);
    messages.scrollTop = messages.scrollHeight;
    return node;
  };

  const setOpen = open => {
    popup.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) closeButton.focus({ preventScroll: true });
    else launcher.focus({ preventScroll: true });
  };

  const openChat = () => {
    window.clearTimeout(toastTimer);
    toast.style.display = "none";
    setOpen(true);
    input.focus({ preventScroll: true });
  };

  launcher.addEventListener("click", () => {
    if (popup.hidden) openChat();
    else setOpen(false);
  });
  launcherDismiss?.addEventListener("click", event => {
    event.stopPropagation();
    if (!popup.hidden) setOpen(false);
    window.clearTimeout(toastTimer);
    toast.style.display = "none";
    if (launcherWrap) launcherWrap.hidden = true;
    else launcher.hidden = true;
  });
  closeButton.addEventListener("click", () => {
    setOpen(false);
    toast.style.display = "block";
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toast.style.display = "none"; }, 9000);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !popup.hidden) setOpen(false);
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || busy || message.length > 1200) return;
    input.value = "";
    addMessage("user", message);
    history.push({ role: "user", content: message });
    history = history.slice(-8);
    busy = true;
    send.disabled = true;
    send.textContent = "…";
    const pending = addMessage("assistant pending", "SwiftHaul AI is preparing a reply…");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "customer", messages: history })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.reply !== "string") throw new Error(data.error || "SwiftHaul AI is temporarily unavailable. Please try again.");
      pending.textContent = data.reply;
      pending.classList.remove("pending");
      history.push({ role: "assistant", content: data.reply });
      history = history.slice(-8);
    } catch (error) {
      pending.textContent = error.message || "SwiftHaul AI is temporarily unavailable. Please try again.";
      pending.classList.remove("pending");
    } finally {
      busy = false;
      send.disabled = false;
      send.textContent = "Send ↗";
      input.focus();
    }
  });
})();