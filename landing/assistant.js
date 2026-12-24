(() => {
  "use strict";
  const launcher = document.getElementById("swift-haul-ai-launcher");
  const popup = document.getElementById("swift-haul-ai-popup");
  const closeButton = document.getElementById("swift-haul-ai-close");
  const launcherWrap = document.getElementById("swift-haul-ai-launcher-wrap");
  const launcherDismiss = document.getElementById("swift-haul-ai-launcher-dismiss");
  const frame = document.getElementById("swift-haul-ai-frame");
  if (!launcher || !popup || !closeButton || !frame) return;

  let rendered = false;
  let rendering = false;
  const toast = document.createElement("p");
  toast.className = "support-chat-dismissed-note";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  toast.textContent = "Chat closed. You can return anytime using this Support button, or refresh the page.";
  Object.assign(toast.style, { position:"fixed", right:"20px", bottom:"82px", zIndex:"82", maxWidth:"min(340px,calc(100vw - 32px))", margin:"0", padding:"12px 15px", border:"1px solid #657487", borderRadius:"8px", background:"#111821", color:"#eef2f7", boxShadow:"0 12px 35px #0009", fontSize:"12px", lineHeight:"1.5", display:"none" });
  document.body.append(toast);
  let toastTimer = 0;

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
    window.clearTimeout(toastTimer);
    toast.style.display = "none";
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
})();
