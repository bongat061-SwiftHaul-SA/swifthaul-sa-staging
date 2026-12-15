(() => {
  "use strict";
  const launcher = document.getElementById("swift-haul-ai-launcher");
  if (!launcher) return;

  const setLauncherText = text => {
    const label = launcher.querySelector("small");
    if (label) label.textContent = text;
  };

  const invokeZendesk = command => {
    if (typeof window.zE !== "function") return false;
    window.zE("messenger", command);
    return true;
  };

  // Keep Zendesk's default launcher hidden; the website's branded button is
  // the entry point. A hidden Messenger must be shown again before it can open.
  invokeZendesk("hide");

  const openSupportChat = () => {
    if (!invokeZendesk("show")) return false;
    invokeZendesk("open");
    return true;
  };

  launcher.addEventListener("click", () => {
    if (openSupportChat()) return;

    setLauncherText("Loading support chat…");
    launcher.disabled = true;
    const started = Date.now();
    const retry = () => {
      if (openSupportChat()) {
        launcher.disabled = false;
        setLauncherText("Chat with SwiftHaul Support");
      } else if (Date.now() - started < 15000) {
        window.setTimeout(retry, 250);
      } else {
        launcher.disabled = false;
        setLauncherText("Support chat unavailable — try again");
      }
    };
    window.setTimeout(retry, 250);
  });

  window.addEventListener("load", () => invokeZendesk("hide"), { once: true });
})();