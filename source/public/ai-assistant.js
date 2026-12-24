(() => {
  if (window.__swiftHaulAiMounted) return;
  window.__swiftHaulAiMounted = true;
  const app = document.body.dataset.app === "driver" ? "driver" : "customer";
  const endpoint = "https://swifthaul-ai-api.swifthaul-sa.workers.dev/chat";
  const panel = document.createElement("section");
  panel.id = "swift-haul-ai-panel";
  panel.setAttribute("role","dialog");
  panel.setAttribute("aria-label","SwiftHaul AI Assistant");
  panel.hidden = true;
  panel.innerHTML = '<header class="swift-haul-ai-head"><div><strong>SwiftHaul AI Assistant</strong><small>24/7 automated help · not a human agent</small></div><button id="swift-haul-ai-close" type="button" aria-label="Close AI assistant">×</button></header><div id="swift-haul-ai-log" aria-live="polite"></div><form id="swift-haul-ai-form"><textarea id="swift-haul-ai-input" rows="1" maxlength="1200" placeholder="Ask a SwiftHaul question…" required></textarea><button id="swift-haul-ai-send" type="submit">Send</button></form><a id="swift-haul-ai-human" href="https://swifthaul-sa.co.za/support/" target="_blank" rel="noopener noreferrer">Need a person? Contact SwiftHaul Support ↗</a>';
  const launcher = document.createElement("button");
  launcher.id = "swift-haul-ai-launcher";
  launcher.type = "button";
  launcher.textContent = "SwiftHaul AI";
  launcher.setAttribute("aria-label","Open SwiftHaul AI Assistant");
  document.body.append(panel,launcher);
  const log = panel.querySelector("#swift-haul-ai-log");
  const form = panel.querySelector("#swift-haul-ai-form");
  const input = panel.querySelector("#swift-haul-ai-input");
  const send = panel.querySelector("#swift-haul-ai-send");
  let messages = [];
  let welcomeShown = false;
  let launcherDismissed = false;
  function addMessage(role,text){
    const node=document.createElement("div");
    node.className="swift-haul-ai-message "+role;
    node.textContent=text;
    log.append(node);
    log.scrollTop=log.scrollHeight;
  }
  function open(){
    panel.hidden=false;
    launcher.hidden=true;
    if(!welcomeShown){addMessage("assistant","Hello! I'm SwiftHaul's automated assistant. I can help with general booking, delivery and app questions. Please don't share passwords, payment details or private documents here.");welcomeShown=true;}
    input.focus();
  }
  function close(){
    panel.hidden=true;
    launcher.hidden=true;
    launcherDismissed=true;
  }
  launcher.addEventListener("click",open);
  panel.querySelector("#swift-haul-ai-close").addEventListener("click",close);
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const text=input.value.trim();
    if(!text||send.disabled)return;
    input.value="";
    messages.push({role:"user",content:text});
    messages=messages.slice(-8);
    addMessage("user",text);
    send.disabled=true;send.textContent="…";
    try{
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role:app,messages})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"Assistant temporarily unavailable.");
      const reply=String(data.reply||"").slice(0,4000);
      if(!reply)throw new Error("No reply received. Please contact Admin.");
      messages.push({role:"assistant",content:reply});
      addMessage("assistant",reply);
    }catch(error){addMessage("assistant",error.message||"SwiftHaul AI is unavailable. Please use Contact Admin or the Support Centre.");}
    finally{send.disabled=false;send.textContent="Send";input.focus();}
  });
  function accountLink(){
    const target=app==="driver"?document.getElementById("account-details"):document.getElementById("settings");
    if(!target||target.querySelector("[data-swifthaul-ai-account]"))return;
    const link=document.createElement("a");
    link.href="#swift-haul-ai-panel";
    link.className="swift-haul-ai-account-link";
    link.dataset.swifthaulAiAccount="true";
    link.textContent="Open SwiftHaul AI Assistant";
    link.addEventListener("click",event=>{event.preventDefault();launcherDismissed=false;open();});
    target.append(link);
  }
  document.addEventListener("account-ready",()=>{
    accountLink();
    // Keep the assistant closed until the driver/customer explicitly taps it.
  });
  document.addEventListener("swifthaul:page-change",accountLink);
  if(document.body.dataset.authState==="authenticated")accountLink();
  window.setTimeout(accountLink, 800);
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!panel.hidden)close();});
  window.SwiftHaulAI={open,close};
})();