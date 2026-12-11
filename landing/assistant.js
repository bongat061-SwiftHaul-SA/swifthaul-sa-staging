(() => {
  "use strict";
  const launcher = document.getElementById("swift-haul-ai-launcher");
  if (!launcher) return;

  const setLauncherText = text => {
    const label = launcher.querySelector("small");
    if (label) label.textContent = text;
  };

  const hideZendeskLauncher = () => {
    if (typeof window.zE === "function") {
      window.zE("messenger", "hide");
      return true;
    }
    return false;
  };

  // The Zendesk snippet queues these commands until Web Messenger is ready.
  hideZendeskLauncher();

  launcher.addEventListener("click", () => {
    if (typeof window.zE === "function") {
      window.zE("messenger", "open");
      return;
    }

    setLauncherText("Loading support chat…");
    launcher.disabled = true;
    const started = Date.now();
    const retry = () => {
      if (typeof window.zE === "function") {
        launcher.disabled = false;
        setLauncherText("Chat with SwiftHaul Support");
        window.zE("messenger", "open");
      } else if (Date.now() - started < 15000) {
        window.setTimeout(retry, 250);
      } else {
        launcher.disabled = false;
        setLauncherText("Support chat unavailable — try again");
      }
    };
    window.setTimeout(retry, 250);
  });

  window.addEventListener("load", hideZendeskLauncher, { once: true });
})();