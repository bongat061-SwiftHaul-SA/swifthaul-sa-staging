(() => {
  "use strict";
  const API_URL = "https://swifthaul-ai-api.swifthaul-sa.workers.dev";
  const launcher = document.getElementById("swift-haul-ai-launcher");
  const panel = document.getElementById("swift-haul-ai-panel");
  const close = document.getElementById("swift-haul-ai-close");
  const frame = document.getElementById("swift-haul-ai-frame");
  if (!launcher || !panel || !close || !frame) return;

  const history = [];
  let busy = false;
  const header = document.querySelector(".site-header");
  const footer = document.querySelector(".site-footer");

  frame.innerHTML = `
    <div class="swift-ai-messages" id="swift-ai-messages" aria-live="polite">
      <div class="swift-ai-message assistant">Hello! I'm SwiftHaul AI. I can help with bookings, vehicle options, delivery pricing, driver applications and support. What would you like to know?</div>
    </div>
    <form class="swift-ai-form" id="swift-ai-form">
      <label class="swift-ai-sr-only" for="swift-ai-input">Your message</label>
      <textarea id="swift-ai-input" rows="2" maxlength="2000" placeholder="Type your message..." required></textarea>
      <button type="submit" aria-label="Send message">Send ↗</button>
    </form>
    <p class="swift-ai-note">AI responses may need confirmation. Don't share passwords, payment card details or sensitive personal information.</p>`;
  const messages = document.getElementById("swift-ai-messages");
  const form = document.getElementById("swift-ai-form");
  const input = document.getElementById("swift-ai-input");

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      const obscured = entries.some(entry => entry.isIntersecting);
      launcher.classList.toggle("support-ui-obscured", obscured);
      panel.classList.toggle("support-ui-obscured", obscured);
      if (obscured && !panel.hidden) closePanel();
    }, { threshold: 0.01 });
    if (header) observer.observe(header);
    if (footer) observer.observe(footer);
  }

  function addMessage(text, role) {
    const item = document.createElement("div");
    item.className = "swift-ai-message " + role;
    item.textContent = text;
    messages.appendChild(item);
    messages.scrollTop = messages.scrollHeight;
    return item;
  }
  function openPanel() {
    panel.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    close.focus();
  }
  function closePanel() {
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  }
  launcher.addEventListener("click", openPanel);
  close.addEventListener("click", closePanel);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) closePanel();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || busy) return;
    if (message.length > 2000) return;
    addMessage(message, "user");
    history.push({ role: "user", content: message });
    input.value = "";
    busy = true;
    const send = form.querySelector("button");
    send.disabled = true;
    const pending = addMessage("One moment, I'm checking that for you…", "assistant pending");
    try {
      const response = await fetch(API_URL + "/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-12) })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || data.message || "The assistant is temporarily unavailable.");
      pending.textContent = data.reply || "I couldn't prepare a reply just now. Please try again.";
      pending.classList.remove("pending");
      history.push({ role: "assistant", content: pending.textContent });
    } catch (error) {
      pending.textContent = error.message || "I'm temporarily unavailable. Please contact our team on WhatsApp.";
      pending.classList.remove("pending");
      addMessage("For immediate help, contact SwiftHaul support on WhatsApp: +27 61 508 3880.", "assistant");
    } finally {
      busy = false;
      send.disabled = false;
      input.focus();
    }
  });
})();