(() => {
  "use strict";
  const app = document.body.dataset.app;
  if (!["customer", "driver"].includes(app)) return;
  const auth = document.getElementById("auth-screen");
  const workspace = document.getElementById("workspace");
  if (!auth || !workspace) return;
  const storageKey = "swifthaul-" + app + "-tour-welcome-v2";
  const steps = app === "customer" ? [
    {page:"home",target:"#customer-home",title:"Your Customer home",text:"This is your starting point. From here you can open the main areas of your SwiftHaul Customer account."},
    {page:"home",target:"#driver-dash-launch",title:"SwiftHaul Driver Dash Game",text:"Play the 60-second delivery mini-game: collect parcels, avoid traffic and beat your best score. Open Points & rules inside the game to learn about stages, Dash Rewards and non-cash Game Boost Points. Rewards eligibility depends on the published in-game rules."},
    {page:"book",target:"#booking-form",title:"Book a delivery",text:"Enter pickup and drop-off addresses, describe your items, choose a suitable vehicle and calculate your fare before confirming."},
    {page:"activity",target:"#ordersContainer",title:"Your bookings",text:"Review your bookings and their delivery status. In a live account, your order details appear here."},
    {page:"tracking",target:".customer-tracking-intro",title:"Track your delivery",text:"Open a delivery route and follow progress. Live driver location is available when the driver shares it."},
    {page:"wallet",target:"#wallet",title:"Wallet and rewards",text:"This area brings together your available wallet information and rewards-related activity."},
    {page:"account",target:"#settings",title:"Your account",text:"Manage your customer profile and account preferences here."}
  ] : [
    {page:"home",target:".driver-home-hero",title:"Your Driver home",text:"Your home page gives you a quick overview and a starting point for your work on SwiftHaul."},
    {page:"deliveries",target:"#dispatches",title:"Dispatches",text:"Review delivery work assigned to you. Open a dispatch to see the available delivery and route information."},
    {page:"availability",target:"#availability",title:"Your availability",text:"When your driver account is approved, you can manage whether you are online and eligible to receive offers."},
    {page:"history",target:"#driver-delivery-history",title:"Delivery history",text:"Review completed, failed and cancelled deliveries recorded for your account."},
    {page:"earnings",target:"#earnings",title:"Earnings",text:"See your driver earnings summary and how completed delivery earnings are presented."},
    {page:"payouts",target:"#payouts",title:"Payouts",text:"Review your available payout balance, payout requests and payout history."},
    {page:"membership",target:"#premium",title:"Premium and rewards",text:"Explore Driver membership options, priority benefits and rewards information."},
    {page:"account",target:"#account-details",title:"Your Driver account",text:"Find your account details and contact information for dispatch support."}
  ];
  let layer=null,current=0,highlighted=null,busy=false;
  function addLaunchButton(parent,where){
    if(!parent||parent.querySelector(".swift-tour-launch"))return;
    const button=document.createElement("button");
    button.type="button";button.className="swift-tour-launch";button.textContent="Take a Tour";
    button.addEventListener("click",startTour);
    parent.append(button);
  }
  function makeLayer(welcome){
    const root=document.createElement("div");
    root.className="swift-tour-layer"+(welcome?" swift-tour-welcome":"");
    root.innerHTML=welcome
      ? '<section class="swift-tour-card" role="dialog" aria-modal="true" aria-labelledby="swift-tour-title"><div class="swift-tour-brand">SWIFTHAUL//SA · '+app.toUpperCase()+'</div><h2 id="swift-tour-title">Welcome. Want a quick tour?</h2><p>Explore the app pages and learn what each area does. You can skip at any time, and replay the tour later.</p><div class="swift-tour-actions"><button type="button" class="swift-tour-skip" data-tour-skip>Skip</button><button type="button" class="swift-tour-primary" data-tour-start>Take a Tour</button></div></section>'
      : '<section class="swift-tour-card" role="dialog" aria-modal="true" aria-labelledby="swift-tour-title"><div class="swift-tour-meta" data-tour-count></div><div class="swift-tour-progress"><span data-tour-progress></span></div><h2 id="swift-tour-title" data-tour-title></h2><p data-tour-text></p><div class="swift-tour-actions"><button type="button" data-tour-back>Back</button><button type="button" class="swift-tour-skip" data-tour-skip>Skip Tour</button><button type="button" class="swift-tour-primary" data-tour-next>Next</button></div></section>';
    document.body.append(root);
    return root;
  }
  function removeLayer(){
    if(highlighted)highlighted.classList.remove("swift-tour-highlight");
    highlighted=null;layer?.remove();layer=null;
  }
  function finishTour(){
    removeLayer();busy=false;
    try{localStorage.setItem(storageKey,"done");}catch{}
    document.querySelector(".swift-tour-launch")?.focus();
  }
  function dismissWelcome(){
    removeLayer();
    try{localStorage.setItem(storageKey,"done");}catch{}
  }
  function pageLink(page){
    if(app==="customer"&&["wallet","account"].includes(page)){
      document.querySelector(".customer-more-button")?.click();
      return document.querySelector('a[data-more-page="'+page+'"]');
    }
    const details=workspace.querySelector(".workspace-navigation");
    if(details)details.open=true;
    return workspace.querySelector('a[data-page="'+page+'"]');
  }
  function waitForWorkspace(){
    return new Promise(resolve=>{
      const started=Date.now();
      const check=()=>{if(!workspace.hidden)return resolve(true);if(Date.now()-started>7000)return resolve(false);setTimeout(check,100);};
      check();
    });
  }
  async function enterPreviewIfNeeded(){
    if(!workspace.hidden)return true;
    const guest=document.getElementById("continue-as-guest");
    if(!guest)return false;
    guest.click();
    return waitForWorkspace();
  }
  async function startTour(){
    if(busy)return;
    busy=true;dismissWelcome();
    if(!await enterPreviewIfNeeded()){busy=false;return;}
    current=0;layer=makeLayer(false);await showStep(0);
  }
  async function showStep(index){
    if(!layer)return;
    current=Math.max(0,Math.min(index,steps.length-1));
    const step=steps[current],link=pageLink(step.page);
    if(link){link.click();await new Promise(resolve=>setTimeout(resolve,320));}
    if(workspace.hidden)return finishTour();
    if(highlighted)highlighted.classList.remove("swift-tour-highlight");
    highlighted=workspace.querySelector(step.target)||workspace.querySelector(".page-heading")||workspace;
    highlighted.classList.add("swift-tour-highlight");
    highlighted.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"});
    layer.querySelector("[data-tour-count]").textContent="STEP "+(current+1)+" OF "+steps.length;
    layer.querySelector("[data-tour-progress]").style.width=((current+1)/steps.length*100)+"%";
    layer.querySelector("[data-tour-title]").textContent=step.title;
    layer.querySelector("[data-tour-text]").textContent=step.text;
    layer.querySelector("[data-tour-back]").disabled=current===0;
    layer.querySelector("[data-tour-next]").textContent=current===steps.length-1?"Finish":"Next";
  }
  document.addEventListener("click",event=>{
    if(!layer)return;
    if(event.target.closest("[data-tour-skip]")){if(layer.classList.contains("swift-tour-welcome"))dismissWelcome();else finishTour();}
    else if(event.target.closest("[data-tour-start]"))startTour();
    else if(event.target.closest("[data-tour-back]"))showStep(current-1);
    else if(event.target.closest("[data-tour-next]")){if(current===steps.length-1)finishTour();else showStep(current+1);}
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&layer){if(layer.classList.contains("swift-tour-welcome"))dismissWelcome();else finishTour();}
  });
  function showWelcome(){
    if(layer||!auth||auth.hidden||!workspace.hidden)return;
    let seen=false;try{seen=localStorage.getItem(storageKey)==="done";}catch{}
    if(seen)return;
    layer=makeLayer(true);layer.querySelector("[data-tour-start]").focus();
  }
  addLaunchButton(workspace.querySelector(":scope > .footer"),"footer");
  new MutationObserver(()=>{if(!auth.hidden)showWelcome();}).observe(auth,{attributes:true,attributeFilter:["hidden"]});
  if(!auth.hidden)showWelcome();
})();