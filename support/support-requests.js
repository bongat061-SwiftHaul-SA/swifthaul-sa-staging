(() => {
"use strict";
const API="https://swifthaul-contact-api.swifthaul-sa.workers.dev/support/inbox";
const form=document.getElementById("native-support-form"),status=document.getElementById("native-support-status"),historyEl=document.getElementById("native-support-history-list");
if(!form||!status||!historyEl)return;
const key="swifthaul_support_visitor_v1",refreshTimers=new Set();
const token=()=>{let t=localStorage.getItem(key);if(!t){const b=new Uint8Array(48);crypto.getRandomValues(b);t=Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");localStorage.setItem(key,t);}return t;};
const call=async p=>{const r=await fetch(API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...p,visitorToken:token()})}),d=await r.json().catch(()=>({}));if(!r.ok||!d.success)throw Error(d.message||"Support service is temporarily unavailable.");return d;};
const initials=name=>String(name||"SH").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"SH";
function avatar(label,url){const node=document.createElement("span");node.className="support-chat-avatar";node.textContent=initials(label);node.setAttribute("aria-label",(label||"SwiftHaul user")+" avatar");if(url){const img=document.createElement("img");img.src=url;img.alt=(label||"SwiftHaul user")+" profile photo";img.referrerPolicy="no-referrer";img.addEventListener("error",()=>{node.replaceChildren();node.textContent=initials(label);},{once:true});node.replaceChildren(img);}return node;}
function renderConversation(thread,data,conversation){
 const stayAtBottom=thread.scrollHeight-thread.scrollTop-thread.clientHeight<48;
 thread.replaceChildren();
 const profile=data.agent_profile;
 const header=document.createElement("div");header.className="support-agent-card";
 if(profile?.url)header.append(avatar(profile.name,profile.url));else header.append(avatar(profile?.name||"SwiftHaul Support",null));
 const identity=document.createElement("div");identity.className="support-agent-identity";
 const name=document.createElement("strong");name.textContent=profile?.name||"Waiting for a human support agent";
 const role=document.createElement("small");role.textContent=profile?(profile.role+" · "+(profile.status||"Away")):"Your conversation will appear here when a SwiftHaul agent accepts it.";
 identity.append(name,role);header.append(identity);thread.append(header);
 const live=document.createElement("p");live.className="support-live-note";live.textContent="Conversation updates automatically while this window is open.";thread.append(live);
 for(const m of data.messages||[]){
  const kind=m.sender_type==="agent"?"agent":m.sender_type==="customer"?"customer":"system";
  const row=document.createElement("div");row.className="support-chat-message "+kind;
  const person=(data.avatars||{})[m.sender_user_id||""]||{};
  const label=kind==="agent"?(person.name||profile?.name||"SwiftHaul Support"):kind==="customer"?"You":"SwiftHaul";
  if(kind!=="system")row.append(avatar(label,person.url||(kind==="agent"?profile?.url:null)));
  const body=document.createElement("div");body.className="support-chat-message-body";
  if(kind!=="system"){const who=document.createElement("small");who.textContent=kind==="agent"?(label+" · "+(person.role||profile?.role||"Human Support")):label;body.append(who);}
  const text=document.createElement("p");text.textContent=m.body||"";body.append(text);
  const time=document.createElement("time");time.textContent=m.created_at?new Date(m.created_at).toLocaleString("en-ZA",{dateStyle:"medium",timeStyle:"short"}):"";body.append(time);
  row.append(body);thread.append(row);
 }
 if(stayAtBottom)thread.scrollTop=thread.scrollHeight;
}
const showHistory=async()=>{
 try{
  const d=await call({action:"history"});historyEl.replaceChildren();
  if(!d.conversations?.length){historyEl.textContent="No support requests have been created from this browser yet.";return;}
  d.conversations.forEach(c=>{
   const card=document.createElement("article");card.className="support-history-card";
   const h=document.createElement("strong");h.textContent="Request "+c.id.slice(0,8).toUpperCase();
   const p=document.createElement("p");p.textContent="Status: "+c.status+" · Updated "+new Date(c.last_message_at).toLocaleString();
   const btn=document.createElement("button");btn.type="button";btn.textContent="View conversation";
   const thread=document.createElement("div");thread.hidden=true;thread.className="support-history-thread";thread.setAttribute("aria-live","polite");
   let refreshTimer=null,loading=false;
   const refresh=async()=>{if(loading||thread.hidden)return;loading=true;try{const t=await call({action:"poll",conversationId:c.id});renderConversation(thread,t,c);}catch(e){thread.textContent=e.message;}finally{loading=false;}};
   btn.addEventListener("click",async()=>{
    thread.hidden=!thread.hidden;
    if(!thread.hidden){btn.textContent="Hide conversation";await refresh();if(!refreshTimer){refreshTimer=window.setInterval(refresh,8000);refreshTimers.add(refreshTimer);}}
    else{btn.textContent="View conversation";if(refreshTimer){window.clearInterval(refreshTimer);refreshTimers.delete(refreshTimer);refreshTimer=null;}}
   });
   card.append(h,p,btn,thread);historyEl.append(card);
  });
 }catch(e){historyEl.textContent=e.message;}
};
form.addEventListener("submit",async e=>{
 e.preventDefault();const f=new FormData(form),name=String(f.get("name")||"").trim(),email=String(f.get("email")||"").trim(),topic=String(f.get("topic")||""),message=String(f.get("message")||"").trim();
 if(!name||!email||!topic||!message)return;
 const turnstileToken=window.turnstile?.getResponse?.();if(!turnstileToken){status.textContent="Please complete the human verification check before submitting your request.";return;}
 const btn=document.getElementById("native-support-submit");btn.disabled=true;status.textContent="Sending your request securely…";
 try{const c=await call({action:"start",name,email,turnstileToken});await call({action:"send",conversationId:c.conversationId,message:"Topic: "+topic+"\n\n"+message});await call({action:"request_human",conversationId:c.conversationId});status.textContent="Your request has been received. Reference: "+c.conversationId.slice(0,8).toUpperCase()+". A human agent can reply in this conversation.";form.reset();window.turnstile?.reset?.();await showHistory();document.getElementById("support-history").scrollIntoView({behavior:"smooth",block:"nearest"});}
 catch(e){status.textContent=e.message+" You can also contact SwiftHaul on WhatsApp: 061 508 3880.";window.turnstile?.reset?.();}
 finally{btn.disabled=false;}
});
window.addEventListener("pagehide",()=>{for(const timer of refreshTimers)window.clearInterval(timer);refreshTimers.clear();});
showHistory();
})();