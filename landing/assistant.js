(() => {
  "use strict";
  const launcher = document.getElementById("swift-haul-ai-launcher");
  const panel = document.getElementById("swift-haul-ai-panel");
  const close = document.getElementById("swift-haul-ai-close");
  const frame = document.getElementById("swift-haul-ai-frame");
  if (!launcher || !panel || !close || !frame) return;

  let rendered = false;
  let renderPending = false;
  const header = document.querySelector(".site-header");
  const footer = document.querySelector(".site-footer");

  frame.innerHTML = '<div class="swift-ai-status" id="swift-ai-status" role="status">Connecting to SwiftHaul Support…</div>';
  const status = document.getElementById("swift-ai-status");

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

  function openPanel() {
    panel.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    close.focus();
    renderZendesk();
  }
  function closePanel() {
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  }
  function renderZendesk() {
    if (rendered || renderPending) return;
    if (typeof window.zE !== "function") {
      status.textContent = "Connecting to SwiftHaul Support…";
      renderPending = true;
      const started = Date.now();
      const wait = () => {
        if (typeof window.zE === "function") {
          renderPending = false;
          renderZendesk();
        } else if (Date.now() - started < 15000) {
          window.setTimeout(wait, 250);
        } else {
          renderPending = false;
          status.textContent = "Support chat is taking longer than expected. Please refresh and try again.";
        }
      };
      window.setTimeout(wait, 250);
      return;
    }
    try {
      window.zE("messenger", "render", {
        mode: "embedded",
        widget: { targetElement: "#swift-haul-ai-frame" }
      });
      rendered = true;
      status.textContent = "SwiftHaul Support · Zendesk";
    } catch (error) {
      status.textContent = "Support chat could not be opened. Please refresh and try again.";
    }
  }

  launcher.setAttribute("aria-expanded", "false");
  launcher.addEventListener("click", openPanel);
  close.addEventListener("click", closePanel);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) closePanel();
  });
  window.addEventListener("load", renderZendesk, { once: true });
})();