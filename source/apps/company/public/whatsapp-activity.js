(()=>{"use strict";
const panel=document.getElementById("whatsapp-activity");if(!panel)return;
const $=id=>document.getElementById(id),status=$("whatsapp-activity-status"),list=$("whatsapp-activity-list");
const client=()=>window.swiftHaulSupabase;let messages=[],loaded=false,inFlight=null;
const style=document.createElement("style");style.textContent=".wa-activity-toolbar{display:grid;grid-template-columns:minmax(220px,1fr) minmax(150px,220px) auto;gap:10px;align-items:end;margin:16px 0}.wa-activity-toolbar label{display:grid;gap:6px;color:var(--muted,#aab0ba);font-size:11px;font-weight:700}.wa-activity-toolbar input,.wa-activity-toolbar select{width:100%;min-height:43px;padding:9px 12px;border:1px solid var(--line,#46515e);border-radius:9px;background:#111923;color:inherit}.wa-activity-card{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 16px;padding:16px;border:1px solid var(--line,#30343c);border-radius:15px;background:rgba(255,255,255,.025)}.wa-activity-card strong{overflow-wrap:anywhere}.wa-activity-card p{grid-column:1/-1;margin:0;color:var(--muted,#aab0ba);overflow-wrap:anywhere;white-space:pre-wrap}.wa-activity-card small{color:var(--muted,#aab0ba)}.wa-activity-card a{align-self:center;color:inherit;border:1px solid var(--line,#46515e);border-radius:9px;padding:8px 11px;text-decoration:none;font-size:12px;font-weight:700}.wa-activity-card.is-target{outline:2px solid #b9c5d1;background:rgba(185,197,209,.09)}.wa-activity-meta{display:flex;gap:8px;flex-wrap:wrap;grid-column:1/-1}.wa-activity-meta span{font-size:10px;color:var(--muted,#aab0ba)}.wa-activity-empty{padding:22px;border:1px dashed var(--line,#46515e);border-radius:12px;color:var(--muted,#aab0ba);text-align:center}@media(max-width:650px){.wa-activity-toolbar{grid-template-columns:1fr}.wa-activity-card{grid-template-columns:1fr}.wa-activity-card p,.wa-activity-meta{grid-column:1}}";document.head.append(style);
const toolbar=document.createElement("div");toolbar.className="wa-activity-toolbar";toolbar.innerHTML='<label>Search messages or senders<input id="wa-activity-search" type="search" placeholder="Name, phone number or message"></label><label>Message type<select id="wa-activity-type"><option value="">All message types</option></select></label><span class="subtle" id="wa-activity-count" aria-live="polite">Not loaded</span>';list.before(toolbar);
const search=$("wa-activity-search"),type=$("wa-activity-type"),count=$("wa-activity-count");
function phoneLink(phone){return "https://wa.me/"+String(phone||"").replace(/[^0-9]/g,"");}
function dateLabel(value){if(!value)return "Not supplied";const d=new Date(value);return Number.isNaN(d.getTime())?"Not supplied":d.toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg",dateStyle:"medium",timeStyle:"short"});}
function render(){
 const term=search.value.trim().toLowerCase(),kind=type.value;
 const rows=messages.filter(row=>(!kind||String(row.message_type||"message").toLowerCase()===kind)&&(!term||[row.sender_name,row.sender_phone,row.message_text,row.message_type].some(v=>String(v||"").toLowerCase().includes(term))));
 list.replaceChildren();count.textContent=rows.length+" shown · "+messages.length+" received";
 if(!rows.length){const empty=document.createElement("div");empty.className="wa-activity-empty";empty.textContent=messages.length?"No messages match these filters.":"No inbound WhatsApp messages have been received yet.";list.append(empty);return;}
 for(const row of rows){
  const card=document.createElement("article");card.className="wa-activity-card";card.dataset.providerMessageId=row.provider_message_id||"";
  const heading=document.createElement("strong");heading.textContent=row.sender_name||"WhatsApp sender";
  const kindNode=document.createElement("small");kindNode.textContent=String(row.message_type||"message").toUpperCase();
  const meta=document.createElement("div");meta.className="wa-activity-meta";
  const phone=document.createElement("span");phone.textContent=row.sender_phone||"Phone unavailable";
  const received=document.createElement("span");received.textContent="Received: "+dateLabel(row.received_at);
  const provider=document.createElement("span");provider.textContent="Provider time: "+dateLabel(row.provider_timestamp);
  meta.append(phone,received,provider);
  const preview=document.createElement("p");preview.textContent=row.message_text||("Inbound "+String(row.message_type||"message")+" received; no text preview available.");
  const open=document.createElement("a");open.href=phoneLink(row.sender_phone);open.target="_blank";open.rel="noopener noreferrer";open.textContent="Open WhatsApp Business ↗";
  card.append(heading,kindNode,meta,preview,open);list.append(card);
 }
 const target=new URLSearchParams(location.search).get("message");
 if(target){const card=Array.from(list.children).find(n=>n.dataset.providerMessageId===target);if(card){card.classList.add("is-target");card.scrollIntoView({behavior:"smooth",block:"center"});}}
}
search.addEventListener("input",render);type.addEventListener("change",render);
async function load(force=false){
 if(inFlight)return inFlight;if(loaded&&!force)return;
 const sb=client();if(!sb){status.textContent="Sign in as Company Admin to view WhatsApp activity.";return;}
 const button=$("whatsapp-activity-refresh");button.disabled=true;status.textContent="Loading inbound WhatsApp messages…";
 inFlight=(async()=>{try{const {data,error}=await sb.functions.invoke("whatsapp-inbox-admin",{body:{action:"list"}});if(error||!data?.success)throw new Error(data?.message||error?.message||"WhatsApp activity could not be loaded.");messages=data.messages||[];const kinds=[...new Set(messages.map(row=>String(row.message_type||"message").toLowerCase()))].sort();type.replaceChildren(new Option("All message types",""));for(const kind of kinds)type.add(new Option(kind.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase()),kind));loaded=true;render();status("Inbound WhatsApp activity is up to date. Replies remain in WhatsApp Business.");}catch(e){status(e.message||"WhatsApp activity could not be loaded.");}finally{button.disabled=false;inFlight=null;}})();return inFlight;
}
$("whatsapp-activity-refresh").addEventListener("click",()=>load(true));
document.addEventListener("account-ready",()=>{if(!panel.hidden)load(true);});
document.addEventListener("account-cleared",()=>{messages=[];loaded=false;list.replaceChildren();status.textContent="Sign in as Company Admin to view WhatsApp activity.";count.textContent="Not loaded";});
function waitForAccount(){if(new URLSearchParams(location.search).get("page")!=="whatsapp-activity")return;const start=Date.now();const tick=()=>{if(panel.hidden)return;if(client()&&document.body.dataset.authState==="authenticated"){load();return;}if(Date.now()-start<15000)window.setTimeout(tick,400);else status("Company Admin sign-in is still loading. Use Refresh after the workspace is ready.");};tick();}
waitForAccount();
})();