(() => {
  "use strict";
  const AI_URL = "https://swifthaul-ai-api.swifthaul-sa.workers.dev";
  const SUPPORT_URL = "https://tagkbropgzthsbjlhyvz.supabase.co/functions/v1/swift-support-inbox";
  const launcher = document.getElementById("swift-haul-ai-launcher");
  const panel = document.getElementById("swift-haul-ai-panel");
  const close = document.getElementById("swift-haul-ai-close");
  const frame = document.getElementById("swift-haul-ai-frame");
  if (!launcher || !panel || !close || !frame) return;

  const history = [];
  let busy = false;
  let mode = "ai";
  let conversationId = sessionStorage.getItem("swiftSupportConversationId") || "";
  let pollTimer = null;
  const header = document.querySelector(".site-header");
  const footer = document.querySelector(".site-footer");

  frame.innerHTML = `
    <div class="swift-ai-status" id="swift-ai-status" role="status">SwiftHaul AI · Online for setup testing</div>
    <div class="swift-ai-messages" id="swift-ai-messages" aria-live="polite">
      <div class="swift-ai-message assistant">Hello! I'm SwiftHaul AI. I can help with bookings, vehicle options, delivery pricing, driver applications and support. What would you like to know?</div>
    </div>
    <form class="swift-ai-form" id="swift-ai-form">
      <label class="swift-ai-sr-only" for="swift-ai-input">Your message</label>
      <textarea id="swift-ai-input" rows="2" maxlength="2000" placeholder="Type your message..." required></textarea>
      <button type="submit" aria-label="Send message">Send ↗</button>
    </form>
    <div class="swift-ai-actions">
      <button type="button" class="swift-ai-human-button" id="swift-ai-human-button">Talk to a human agent</button>
      <button type="button" class="swift-ai-return-button" id="swift-ai-return-button" hidden>Return to AI chat</button>
    </div>
    <p class="swift-ai-note">Don't share passwords or payment card details. Human support messages stay in this chat window.</p>`;
  const messages = document.getElementById("swift-ai-messages");
  const form = document.getElementById("swift-ai-form");
  const input = document.getElementById("swift-ai-input");
  const status = document.getElementById("swift-ai-status");
  const humanButton = document.getElementById("swift-ai-human-button");
  const returnButton = document.getElementById("swift-ai-return-button");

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
  function visitorToken() {
    let token = sessionStorage.getItem("swiftSupportVisitorToken");
    if (!token) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      token = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
      sessionStorage.setItem("swiftSupportVisitorToken", token);
    }
    return token;
  }
  async function supportRequest(action, extra = {}) {
    const response = await fetch(SUPPORT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, visitorToken: visitorToken(), conversationId, ...extra })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) throw new Error(data.message || "Human support is temporarily unavailable.");
    if (data.conversationId) {
      conversationId = data.conversationId;
      sessionStorage.setItem("swiftSupportConversationId", conversationId);
    }
    return data;
  }
  function showSupportMessages(list) {
    messages.replaceChildren();
    for (const item of list || []) {
      const role = item.sender_type === "customer" ? "user" : "assistant";
      addMessage(item.body, role);
    }
  }
  function setHumanMode(data) {
    mode = "human";
    status.textContent = data.status === "human" ? "Human support · Agent connected" : "Human support · Waiting for an agent";
    humanButton.hidden = true;
    returnButton.hidden = false;
    input.placeholder = "Write a message to SwiftHaul Support...";
    if (data.messages) showSupportMessages(data.messages);
    startPolling();
  }
  async function refreshSupport() {
    if (mode !== "human" || !conversationId) return;
    try {
      const data = await supportRequest("poll");
      status.textContent = data.status === "human" ? "Human support · Agent connected" :
        data.status === "closed" ? "Human support · Conversation closed" : "Human support · Waiting for an agent";
      showSupportMessages(data.messages);
      if (data.status === "closed") stopPolling();
    } catch (error) {
      status.textContent = "Human support · Reconnecting…";
    }
  }
  function startPolling() {
    stopPolling();
    pollTimer = window.setInterval(refreshSupport, 7000);
  }
  function stopPolling() {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
  }

  launcher.addEventListener("click", openPanel);
  close.addEventListener("click", closePanel);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) closePanel();
  });

  humanButton.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    humanButton.disabled = true;
    status.textContent = "Connecting you to SwiftHaul Support…";
    try {
      const started = await supportRequest("start");
      conversationId = started.conversationId;
      const data = await supportRequest("request_human");
      setHumanMode(data);
      if (!data.messages?.length) addMessage("You've joined the human support queue. Please write your question below and our team will reply here.", "assistant");
    } catch (error) {
      status.textContent = "Human support · Not connected";
      addMessage(error.message || "We couldn't open human support just now. Please try again.", "assistant");
    } finally {
      busy = false;
      humanButton.disabled = false;
    }
  });

  returnButton.addEventListener("click", () => {
    mode = "ai";
    stopPolling();
    status.textContent = "SwiftHaul AI · Setup testing";
    humanButton.hidden = false;
    returnButton.hidden = true;
    input.placeholder = "Type your message...";
    addMessage("You're back in the AI chat. Your human support conversation remains saved in this browser session.", "assistant");
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || busy || message.length > 2000) return;
    addMessage(message, "user");
    input.value = "";
    busy = true;
    const send = form.querySelector("button");
    send.disabled = true;
    const pending = addMessage(mode === "human" ? "Sending your message…" : "One moment, I'm checking that for you…", "assistant pending");
    try {
      if (mode === "human") {
        const data = await supportRequest("send", { message });
        pending.remove();
        showSupportMessages(data.messages);
        status.textContent = data.status === "human" ? "Human support · Agent connected" : "Human support · Waiting for an agent";
      } else {
        history.push({ role: "user", content: message });
        const response = await fetch(AI_URL + "/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: history.slice(-12) })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || data.message || "The assistant is temporarily unavailable.");
        pending.textContent = data.reply || "I couldn't prepare a reply just now. Please try again.";
        pending.classList.remove("pending");
        history.push({ role: "assistant", content: pending.textContent });
      }
    } catch (error) {
      pending.textContent = error.message || "I'm temporarily unavailable. Please try again.";
      pending.classList.remove("pending");
      if (mode === "ai") addMessage("You can choose “Talk to a human agent” to continue with our support team in this chat.", "assistant");
    } finally {
      busy = false;
      send.disabled = false;
      input.focus();
    }
  });
})();