(()=>{"use strict";
const root=document.getElementById("marketing-centre");
if(!root)return;
const $=id=>root.querySelector("#"+id);
let records=[],lastDraft=null;
const status=$("marketing-centre-status"),count=$("marketing-centre-eligible"),preview=$("marketing-centre-preview"),send=$("marketing-centre-send");
const escapeText=v=>String(v||"").trim();
function eligible(){const party=$("marketing-centre-audience").value;return records.filter(r=>r.status==="subscribed"&&r.subscribed===true&&r.consented_at&&(!party||r.party_type===party));}
async function load(){status.textContent="Checking explicit marketing consent…";try{const client=window.swiftHaulSupabase;if(!client)throw Error("Secure Company Admin session unavailable.");const {data,error}=await client.functions.invoke("admin-marketing-consent?limit=500",{method:"GET"});if(error||data?.error)throw Error(data?.error||error?.message||"Consent register unavailable.");records=data.records||[];count.textContent=eligible().length+" eligible recipient(s)";status.textContent="Consent check complete. Only records with subscribed=true, status=subscribed and a consent timestamp qualify. Unsubscribed and pending records are excluded."; }catch(e){records=[];count.textContent="Not verified";status.textContent=e.message||"Could not verify eligible recipients.";}}
function buildPreview(){const subject=escapeText($("marketing-centre-subject").value),message=escapeText($("marketing-centre-message").value),link=escapeText($("marketing-centre-link").value);if(!subject||!message){status.textContent="Enter a subject and message before previewing.";return;}const recipients=eligible();const channel=$("marketing-centre-channel").value;lastDraft={subject,message,link,channel,audience:$("marketing-centre-audience").value,eligible:recipients.length,createdAt:new Date().toISOString()};preview.replaceChildren();const h=document.createElement("h3");h.textContent=subject;const p=document.createElement("p");p.textContent=message;preview.append(h,p);if(link){const a=document.createElement("p");a.textContent="Campaign link: "+link;preview.append(a);}const audience=document.createElement("p");audience.textContent="Audience: "+$("marketing-centre-audience").selectedOptions[0].text+" · Eligible by explicit consent: "+recipients.length;preview.append(audience);const channelNote=document.createElement("p");channelNote.textContent="Channel: "+$("marketing-centre-channel").selectedOptions[0].text;preview.append(channelNote);status.textContent="Preview generated. This is a draft only; no email, push or in-app message has been sent.";send.disabled=true;}
$("marketing-centre-refresh").addEventListener("click",load);
$("marketing-centre-audience").addEventListener("change",()=>{count.textContent=eligible().length+" eligible recipient(s)";lastDraft=null;send.disabled=true;});
$("marketing-centre-preview-button").addEventListener("click",buildPreview);
send.disabled=true;
document.addEventListener("account-ready",event=>{if(["admin","company_admin"].includes(event.detail?.role))void load();});
window.swiftHaulMarketingCentreLoad=load;
})();