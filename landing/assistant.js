(() => {
  "use strict";
  const launcher = document.getElementById("swift-haul-ai-launcher");
  const popup = document.getElementById("swift-haul-ai-popup");
  const closeButton = document.getElementById("swift-haul-ai-close");
  const frame = document.getElementById("swift-haul-ai-frame");
  if (!launcher || !popup || !closeButton || !frame) return;

  let rendered = false;
  let rendering = false;

  const setOpen = open => {
    popup.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) closeButton.focus({ preventScroll: true });
    else launcher.focus({ preventScroll: true });
  };

  const renderChat = () => {
    if (rendered || rendering) return;
    if (typeof window.zE !== "function") return;
    rendering = true;
    window.zE("messenger", "render", {
      mode: "embedded",
      widget: { targetElement: "#swift-haul-ai-frame" }
    }, error => {
      rendering = false;
      if (error) {
        frame.innerHTML = '<p class="support-chat-error">Support chat could not load. Please close this window and try again.</p>';
        return;
      }
      rendered = true;
    });
  };

  const openChat = () => {
    setOpen(true);
    if (rendered || rendering) return;
    const started = Date.now();
    const attempt = () => {
      if (typeof window.zE === "function") {
        renderChat();
      } else if (Date.now() - started < 15000) {
        window.setTimeout(attempt, 250);
      } else {
        frame.innerHTML = '<p class="support-chat-error">Support chat is taking too long to load. Please try again.</p>';
      }
    };
    attempt();
  };

  launcher.addEventListener("click", () => {
    if (popup.hidden) openChat();
    else setOpen(false);
  });
  closeButton.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !popup.hidden) setOpen(false);
  });
})();
