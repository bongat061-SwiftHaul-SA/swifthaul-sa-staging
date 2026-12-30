(() => {
"use strict";
const SUPABASE_URL="https://tagkbropgzthsbjlhyvz.supabase.co";
const PUBLISHABLE_KEY="sb_publishable_QWOeGbSVs2nXECI-KsAmWQ_K_Rav892";
const SUPPORT_URL="https://swifthaul-contact-api.swifthaul-sa.workers.dev/support/inbox";
const COPILOT_URL="https://swifthaul-contact-api.swifthaul-sa.workers.dev/support/agent-assist";
const WORKSPACE_URL=SUPABASE_URL+"/functions/v1/support-workspace";
const $=id=>document.getElementById(id);
let accessToken=sessionStorage.getItem("swiftSupportAgentToken")||"",currentId="",refreshTimer=null,sessionId=sessionStorage.getItem("swiftSupportSessionId")||"",agentInfo={},pendingReplyKey="",pendingReplyText="",approvedTemplates=[],pendingTemplateKey="",pendingTemplateSignature="",templateSent=false;
let lastSection="inbox",copilotMessages=[],copilotDraft="",copilotRunId=0;
async function authLogin(email,password){
 const r=await fetch(SUPABASE_URL+"/auth/v1/token?grant_type=password",{method:"POST",headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY},body:JSON.stringify({email,password})});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.msg||d.message||d.error_description||"Sign-in failed.");return d;
}
async function call(action,extra={}){
 const r=await fetch(SUPPORT_URL,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+accessToken},body:JSON.stringify({action,sessionId,...extra})});
 const d=await r.json().catch(()=>({}));if(!r.ok||!d.success)throw new Error(d.message||"Support inbox request failed.");return d;
}
async function workspace(action,extra={},keepalive=false){
 const r=await fetch(WORKSPACE_URL,{method:"POST",keepalive,headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY,"Authorization":"Bearer "+accessToken},body:JSON.stringify({action,sessionId,...extra})});
 const d=await r.json().catch(()=>({}));if(!r.ok||!d.success)throw new Error(d.message||"Workspace request failed.");return d;
}
function showLogin(message=""){$("login-view").hidden=false;$("inbox-view").hidden=true;$("login-notice").textContent=message;}
function initials(name){return String(name||"SH").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"SH";}
function setAvatar(node,url,name){node.replaceChildren();node.setAttribute("aria-label",(name||"SwiftHaul user")+" avatar");if(url){const img=document.createElement("img");img.src=url;img.alt=(name||"SwiftHaul user")+" profile photo";img.referrerPolicy="no-referrer";img.addEventListener("error",()=>{node.replaceChildren();node.textContent=initials(name);},{once:true});node.append(img);}else node.textContent=initials(name);}
function showInbox(email){$("login-view").hidden=true;$("inbox-view").hidden=false;$("agent-name").textContent=agentInfo.name||email||"Support agent";$("agent-role").textContent=agentInfo.role==="support_admin"?"· Support Administrator":"· Support Agent";setAvatar($("agent-avatar"),agentInfo.avatarUrl,agentInfo.name||email);setAvatar($("profile-avatar-preview"),agentInfo.avatarUrl,agentInfo.name||email);}
function safeTime(value){try{return value?new Date(value).toLocaleString("en-ZA",{dateStyle:"medium",timeStyle:"short"}):"—";}catch{return "—";}}
function addText(parent,tag,cls,value){const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=value??"";parent.append(n);return n;}
function renderList(items){
 const list=$("conversation-list");list.replaceChildren();
 if(!items.length){addText(list,"div","empty","No conversations are waiting right now.");return;}
 for(const item of items){const b=document.createElement("button");b.type="button";b.className="conversation-item"+(item.id===currentId?" active":"");addText(b,"strong","",item.customer_name||"Website visitor");addText(b,"small","",(item.status==="waiting"?"Waiting for agent":"Agent conversation")+" · "+safeTime(item.last_message_at));addText(b,"em","","Open case to view contact details");b.addEventListener("click",()=>openConversation(item.id));list.append(b);}
}
async function loadList(){const d=await call("agent_list");renderList(d.conversations||[]);if(d.agent){agentInfo={...agentInfo,name:d.agent.display_name||d.agent.email,role:d.agent.role};showInbox(d.agent.email);}}
function renderThread(items,avatars={}){const thread=$("thread");thread.replaceChildren();for(const item of items||[]){const kind=item.sender_type==="customer"?"customer":item.sender_type==="agent"?"agent":"system";const row=document.createElement("div");row.className="msg-row "+kind;const senderId=item.sender_user_id||"";const person=avatars[senderId]||{};const label=person.name||(kind==="agent"?(agentInfo.name||"SwiftHaul Support"):"Customer");if(kind!=="system"){const avatar=document.createElement("span");avatar.className="avatar";setAvatar(avatar,person.url||(kind==="agent"?agentInfo.avatarUrl:null),label);row.append(avatar);}const wrap=document.createElement("div");const bubble=document.createElement("div");bubble.className="msg "+kind;if(kind!=="system")addText(wrap,"div","msg-person",label+(person.role?" · "+person.role:""));bubble.textContent=item.body;addText(bubble,"time","",safeTime(item.created_at));wrap.append(bubble);if(kind==="agent"&&item.channel==="whatsapp"&&item.delivery_status){const labels={queued:"Sending…",sent:"Sent",delivered:"Delivered",read:"Read",failed:"Not delivered"};addText(wrap,"small","msg-delivery-status",labels[item.delivery_status]||item.delivery_status);}row.append(wrap);thread.append(row);}thread.scrollTop=thread.scrollHeight;}
async function openConversation(id){currentId=id;copilotRunId++;copilotDraft="";$("copilot-output").textContent="Choose an action above to analyse this case.";$("copilot-status").textContent="Human review required · No actions are taken by AI.";$("copilot-use-draft").disabled=true;approvedTemplates=[];pendingTemplateKey="";pendingTemplateSignature="";templateSent=false;$("approved-template-select").replaceChildren();$("template-parameters").replaceChildren();$("template-status").textContent="Load approved templates to check the current Meta approval status."; $("send-template").disabled=true;$("attachment-case-id").value=id;await call("agent_claim",{conversationId:id});await workspace("agent_activity",{sessionId,section:"customer-cases",eventType:"case_open",caseId:id});await loadConversation();await loadList();}
async function loadConversation(){if(!currentId)return;const d=await call("agent_poll",{conversationId:currentId});copilotMessages=d.messages||[];document.querySelectorAll("[data-copilot]").forEach(b=>b.disabled=d.conversation.status==="closed"||!copilotMessages.some(m=>m.sender_type==="customer"));$("chat-title").textContent=d.conversation.customer_name||"Website visitor";$("chat-status").textContent=d.conversation.status==="waiting"?"Waiting":"Human support";$("customer-details").textContent=(d.conversation.customer_email||"No email provided")+" · Conversation "+currentId.slice(0,8);let avatars={};try{const a=await workspace("agent_case_avatars",{conversationId:currentId});avatars=a.avatars||{};}catch{}renderThread(d.messages,avatars);const closed=d.conversation.status==="closed";$("reply-text").disabled=closed;$("send-reply").disabled=closed;$("close-conversation").disabled=closed;$("template-tools").hidden=closed||d.conversation.channel!=="whatsapp";if(d.conversation.channel!=="whatsapp"){approvedTemplates=[];$("template-status").textContent="Approved templates are available for WhatsApp conversations only.";$("approved-template-select").replaceChildren();} }

async function loadApprovedTemplates(){
 if(!currentId)return;
 $("load-templates").disabled=true;$("template-status").textContent="Checking Meta for currently approved Utility templates…";
 try{
  const d=await call("agent_templates",{conversationId:currentId});
  approvedTemplates=d.templates||[];
  const select=$("approved-template-select");select.replaceChildren();
  const first=document.createElement("option");first.value="";first.textContent=approvedTemplates.length?"Choose an approved template":"No eligible approved Utility templates are available";select.append(first);
  for(const t of approvedTemplates){const option=document.createElement("option");option.value=t.name+"|"+t.language;option.textContent=t.name+" ("+t.language+") · "+t.parameterCount+" parameter(s)";select.append(option);}
  select.disabled=!approvedTemplates.length;$("template-status").textContent=approvedTemplates.length?approvedTemplates.length+" approved Utility template(s) verified directly with Meta.":"No eligible templates found. Confirm the WhatsApp Business Account ID and approved Utility templates in Meta.";
  renderTemplateParameters();
 }catch(e){approvedTemplates=[];$("approved-template-select").replaceChildren();$("send-template").disabled=true;$("template-status").textContent=e.message;}finally{$("load-templates").disabled=false;}
}
function selectedApprovedTemplate(){const key=$("approved-template-select").value;return approvedTemplates.find(t=>t.name+"|"+t.language===key)||null;}
function renderTemplateParameters(){
 const target=$("template-parameters");target.replaceChildren();const selected=selectedApprovedTemplate();
 if(selected){for(let i=0;i<selected.parameterCount;i++){const label=document.createElement("label");label.textContent="Template parameter "+(i+1);const input=document.createElement("input");input.type="text";input.maxLength=1024;input.required=true;input.dataset.parameter=String(i);input.placeholder="Enter the approved template value";label.append(input);target.append(label);}}
 $("send-template").disabled=!selected;
 pendingTemplateKey="";pendingTemplateSignature="";
}
async function sendApprovedTemplate(){
 const selected=selectedApprovedTemplate();if(!selected||!currentId)return;
 const parameters=[...$("template-parameters").querySelectorAll("input[data-parameter]")].map(input=>input.value.trim());
 if(parameters.some(value=>!value)){ $("template-status").textContent="Complete every required template parameter.";return; }
 const signature=JSON.stringify({conversationId:currentId,name:selected.name,language:selected.language,parameters});
 if(signature!==pendingTemplateSignature||!pendingTemplateKey){pendingTemplateSignature=signature;pendingTemplateKey=crypto.randomUUID();}
 $("send-template").disabled=true;$("template-status").textContent="Sending approved Utility template…";
 try{
  const result=await call("agent_send_template",{conversationId:currentId,templateName:selected.name,language:selected.language,parameters,idempotencyKey:pendingTemplateKey});
  pendingTemplateKey="";pendingTemplateSignature="";templateSent=true;
  $("template-status").textContent=result.deliveryStatus==="queued"?"Template accepted; delivery receipt pending.":"Approved template sent.";
  await loadConversation();await loadList();
 }catch(e){$("template-status").textContent=e.message+" Retry without changing the template or parameters to avoid duplicate sends.";}
 finally{$("send-template").disabled=templateSent||!selectedApprovedTemplate();}
}

async function startSession(){
 if(sessionId){try{await workspace("session_heartbeat",{sessionId,section:lastSection});}catch{sessionId="";sessionStorage.removeItem("swiftSupportSessionId");}}
 if(!sessionId){const d=await workspace("session_start",{deviceLabel:/Android|iPhone|iPad/i.test(navigator.userAgent)?"mobile":"web"});sessionId=d.session.id;sessionStorage.setItem("swiftSupportSessionId",sessionId);agentInfo=d.agent||agentInfo;}
 try{const p=await workspace("profile_get");agentInfo={...agentInfo,name:p.profile.display_name||agentInfo.name,role:p.profile.role||agentInfo.role,avatarUrl:p.profile.avatar_url||null};showInbox(agentInfo.email||sessionStorage.getItem("swiftSupportAgentEmail")||"Support agent");}catch{}
 $("agent-session-meta").textContent="Signed in "+safeTime(new Date().toISOString())+" · Session active";
}
function setTab(tab){
 lastSection=tab;
 document.querySelectorAll(".tab").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.tab===tab)));
 document.querySelectorAll(".tab-view").forEach(v=>v.hidden=v.id!=="tab-"+tab);
 if(sessionId)workspace("session_heartbeat",{sessionId,section:tab}).catch(()=>{});
 if(tab==="team")refreshTeam().catch(showWorkspaceError);
 if(tab==="admin-help")refreshRequests().catch(showWorkspaceError);
 if(tab==="files")$("attachment-case-id").value=currentId||$("attachment-case-id").value;
 if(tab==="notifications")refreshNotifications().catch(showWorkspaceError);
 if(tab==="profile")workspace("profile_get").then(p=>{agentInfo.avatarUrl=p.profile.avatar_url||null;agentInfo.name=p.profile.display_name||agentInfo.name;showInbox(sessionStorage.getItem("swiftSupportAgentEmail")||"Support agent");}).catch(showWorkspaceError);
}
function showWorkspaceError(e){$("agent-session-meta").textContent=e.message||"Workspace update failed.";}
async function refreshTeam(){
 const d=await workspace("agent_presence");const team=$("team-list");team.replaceChildren();
 const online=d.online||[];$("team-online").textContent=online.length+" team member"+(online.length===1?"":"s")+" online";
 if(!online.length)addText(team,"p","subtle","No support agents are currently online.");
 for(const a of online){const c=document.createElement("div");c.className="presence-card";const line=document.createElement("div");line.className="presence-line";const avatar=document.createElement("span");avatar.className="avatar";setAvatar(avatar,a.avatar_url,a.display_name||a.agent_email);line.append(avatar);const details=document.createElement("div");const title=addText(details,"strong","",""+(a.display_name||a.agent_email)+" · Online");title.className="good";addText(details,"small","",a.agent_email+" · "+(a.active_section||"Workspace"));addText(details,"small","","Last active "+safeTime(a.last_seen_at));line.append(details);c.append(line);team.append(c);}
 const messages=$("internal-messages");messages.replaceChildren();
 const msgs=d.messages||[];if(!msgs.length)addText(messages,"p","subtle","No internal messages yet.");
 for(const m of msgs.slice().reverse()){const c=document.createElement("div");c.className="message-card";addText(c,"strong","",m.sender_email+(m.sender_role==="company_admin"?" · Company Admin":m.sender_user_id===null?" · Team message":""));addText(c,"small","",safeTime(m.created_at));addText(c,"p","",m.body);messages.append(c);}
 const notices=d.notifications||[];if(notices.length){$("team-online").textContent=online.length+" online · "+notices.filter(n=>!n.read_at).length+" unread notice(s)";}
}
async function refreshRequests(){
 const d=await workspace("agent_presence");const list=$("my-requests");list.replaceChildren();const rows=d.requests||[];
 if(!rows.length)addText(list,"p","subtle","No administrator requests submitted yet.");
 for(const r of rows){const c=document.createElement("div");c.className="request-card";addText(c,"strong","",r.request_type.replaceAll("_"," ")+" · "+r.status.toUpperCase());addText(c,"small","",r.reference_value+" · "+safeTime(r.created_at));addText(c,"p","",r.reason);if(r.admin_note)addText(c,"p","", "Company Admin: "+r.admin_note);if(r.approved_data){const pre=document.createElement("pre");pre.textContent=JSON.stringify(r.approved_data,null,2);c.append(pre);}list.append(c);}
}
async function refreshNotifications(){
 const d=await workspace("agent_presence");const list=$("notification-list");list.replaceChildren();const rows=d.notifications||[];
 if(!rows.length)addText(list,"p","subtle","No notifications.");
 for(const n of rows){const c=document.createElement("div");c.className="message-card";addText(c,"strong","",n.title+(n.read_at?"":" · NEW"));addText(c,"small","",safeTime(n.created_at));addText(c,"p","",n.body);if(!n.read_at){const b=addText(c,"button","secondary","Mark as read");b.type="button";b.addEventListener("click",async()=>{await workspace("agent_mark_notification",{notificationId:n.id});await refreshNotifications();});}list.append(c);}
}
async function authMfa(path,method="GET",body=null){
 const response=await fetch(SUPABASE_URL+"/auth/v1"+path,{method,headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY,"Authorization":"Bearer "+accessToken},...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.msg||data.message||data.error_description||"Authenticator request failed.");return data;
}
function tokenAal(token){try{const part=token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");return JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,"="))).aal||"aal1";}catch{return "aal1";}}
function showMfa(mode,message=""){
 const enrolling=mode==="enrol",resuming=mode==="resume-enrol";
 $("login-form").hidden=true;$("mfa-view").hidden=false;$("mfa-title").textContent=enrolling?"Set up staff authenticator":resuming?"Finish authenticator setup":"Two-step verification";
 $("mfa-description").textContent=enrolling?"Scan this QR code with an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password. Enter the current 6-digit code to confirm setup.":resuming?"A previous setup is waiting for verification. Open the same authenticator app you scanned earlier and enter its current 6-digit code. If you no longer have that setup, choose Not now and ask the Support Administrator to reset the pending setup.":"Enter the current 6-digit code from your registered authenticator app to continue to the staff workspace.";
 $("mfa-qr").hidden=!enrolling;$("mfa-secret-wrap").hidden=!enrolling;$("mfa-defer").hidden=!(enrolling||resuming);$("mfa-code").value="";$("mfa-notice").textContent=message;
}
async function continueWorkspace(email){
 $("mfa-view").hidden=true;$("login-form").hidden=false;
 await startSession();await loadList();showInbox(email||sessionStorage.getItem("swiftSupportAgentEmail")||"Authorised agent");await refreshTeam();
 if(refreshTimer)clearInterval(refreshTimer);
 refreshTimer=setInterval(async()=>{try{await workspace("session_heartbeat",{sessionId,section:lastSection});await loadList();if(currentId)await loadConversation();if(lastSection==="team")await refreshTeam();if(lastSection==="admin-help")await refreshRequests();if(lastSection==="notifications")await refreshNotifications();}catch(err){showLogin("Your support session expired. Please sign in again.");clearInterval(refreshTimer);}},15000);
}
let mfaFactorId="",mfaChallengeId="",mfaMode="";
async function beginMfaGate(isResume=false){
 const factors=await authMfa("/factors");const verified=(factors.totp||[]).filter(f=>f.status==="verified");
 if(!verified.length){
  if(isResume){await continueWorkspace(sessionStorage.getItem("swiftSupportAgentEmail")||"Authorised agent");return;}
  const pending=(factors.totp||[]).filter(f=>f.status!=="verified");
  if(pending.length){
   // Reuse an unverified factor when enrolment was interrupted; do not
   // create another TOTP factor for the same agent on every new login.
   mfaFactorId=pending[0].id;mfaMode="enrol";
   const challenge=await authMfa("/factors/"+encodeURIComponent(mfaFactorId)+"/challenge","POST",{});
   mfaChallengeId=challenge.id;showMfa("resume-enrol");return;
  }
  const factor=await authMfa("/factors","POST",{factor_type:"totp",friendly_name:"SwiftHaul Support Workspace"});
  mfaFactorId=factor.id;mfaMode="enrol";showMfa("enrol");
  $("mfa-qr").src=factor.totp?.qr_code||"";$("mfa-secret").textContent=factor.totp?.secret||"";
  if(!factor.totp?.qr_code)throw new Error("Supabase did not return an authenticator QR code. Please try again.");
  return;
 }
 if(tokenAal(accessToken)==="aal2"){await continueWorkspace(sessionStorage.getItem("swiftSupportAgentEmail")||"Authorised agent");return;}
 mfaFactorId=verified[0].id;mfaMode="challenge";
 const challenge=await authMfa("/factors/"+encodeURIComponent(mfaFactorId)+"/challenge","POST",{});
 mfaChallengeId=challenge.id;showMfa("challenge");
}
async function verifyMfaCode(){
 const code=$("mfa-code").value.replace(/\s/g,"");
 if(!/^\d{6}$/.test(code))throw new Error("Enter the 6-digit code from your authenticator app.");
 if(mfaMode==="challenge"&&!mfaChallengeId){const c=await authMfa("/factors/"+encodeURIComponent(mfaFactorId)+"/challenge","POST",{});mfaChallengeId=c.id;}
 if(mfaMode==="enrol"&&!mfaChallengeId){const c=await authMfa("/factors/"+encodeURIComponent(mfaFactorId)+"/challenge","POST",{});mfaChallengeId=c.id;}
 const result=await authMfa("/factors/"+encodeURIComponent(mfaFactorId)+"/verify","POST",{challenge_id:mfaChallengeId,code});
 if(!result.access_token)throw new Error("Authenticator verification did not return a refreshed session. Please sign in again.");
 accessToken=result.access_token;sessionStorage.setItem("swiftSupportAgentToken",accessToken);
 if(result.refresh_token)sessionStorage.setItem("swiftSupportAgentRefreshToken",result.refresh_token);
 mfaChallengeId="";mfaFactorId="";mfaMode="";
 await continueWorkspace(sessionStorage.getItem("swiftSupportAgentEmail")||"Authorised agent");
}
$("mfa-verify").addEventListener("click",async()=>{const b=$("mfa-verify");b.disabled=true;$("mfa-notice").textContent="Verifying authenticator…";try{await verifyMfaCode();}catch(err){$("mfa-notice").textContent=err.message;}finally{b.disabled=false;}});
$("mfa-defer").addEventListener("click",async()=>{try{mfaFactorId="";mfaChallengeId="";mfaMode="";await continueWorkspace(sessionStorage.getItem("swiftSupportAgentEmail")||"Authorised agent");}catch(err){$("mfa-notice").textContent=err.message;}});
$("login-form").addEventListener("submit",async e=>{
 e.preventDefault();const button=$("login-button");button.disabled=true;$("login-notice").textContent="Signing in…";
 try{const d=await authLogin($("email").value.trim(),$("password").value);accessToken=d.access_token;sessionStorage.setItem("swiftSupportAgentToken",accessToken);if(d.refresh_token)sessionStorage.setItem("swiftSupportAgentRefreshToken",d.refresh_token);sessionStorage.setItem("swiftSupportAgentEmail",d.user.email||"");$("password").value="";await beginMfaGate(false);}
 catch(err){accessToken="";sessionStorage.removeItem("swiftSupportAgentToken");sessionStorage.removeItem("swiftSupportAgentRefreshToken");showLogin(err.message);}
 finally{button.disabled=false;}
});
$("refresh-button").addEventListener("click",async()=>{try{await loadList();if(currentId)await loadConversation();}catch(e){showLogin(e.message);}});
async function runCopilot(intent){
 if(!currentId||!copilotMessages.length)return;
 const requestCaseId=currentId,requestSessionId=sessionId,requestRunId=++copilotRunId;
 const output=$("copilot-output"),status=$("copilot-status"),buttons=[...document.querySelectorAll("[data-copilot]")];
 buttons.forEach(b=>b.disabled=true);$("copilot-use-draft").disabled=true;copilotDraft="";
 output.textContent="SwiftHaul AI is reviewing the selected case…";status.textContent="Generating a staff-only suggestion…";
 try{
  const r=await fetch(COPILOT_URL,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+accessToken},body:JSON.stringify({intent,conversationId:requestCaseId,sessionId:requestSessionId,messages:copilotMessages.slice(-16).map(m=>({role:m.sender_type,content:m.body}))})});
  const d=await r.json().catch(()=>({}));
  if(requestRunId!==copilotRunId||currentId!==requestCaseId)return;
  if(!r.ok||!d.success)throw new Error(d.message||"SwiftHaul AI could not prepare a suggestion.");
  output.textContent=d.output||"No suggestion was returned.";
  copilotDraft=intent==="draft"?(d.output||""):"";
  $("copilot-use-draft").disabled=!copilotDraft||$("reply-text").disabled;
  status.textContent="AI suggestion only · Review accuracy and edit before sending.";
 }catch(err){
  if(requestRunId!==copilotRunId||currentId!==requestCaseId)return;
  output.textContent=err.message||"SwiftHaul AI is temporarily unavailable.";
  status.textContent="No suggestion generated.";
 }finally{
  if(requestRunId===copilotRunId&&currentId===requestCaseId)buttons.forEach(b=>b.disabled=!currentId||!copilotMessages.some(m=>m.sender_type==="customer"));
 }
}
document.querySelectorAll("[data-copilot]").forEach(b=>b.addEventListener("click",()=>runCopilot(b.dataset.copilot)));
$("load-templates").addEventListener("click",()=>loadApprovedTemplates());$("approved-template-select").addEventListener("change",renderTemplateParameters);$("send-template").addEventListener("click",()=>sendApprovedTemplate());
$("copilot-use-draft").addEventListener("click",()=>{if(!copilotDraft||$("reply-text").disabled)return;$("reply-text").value=copilotDraft;$("reply-text").focus();$("copilot-status").textContent="Draft copied into the reply editor. Review and send manually when ready.";});
$("reply-form").addEventListener("submit",async e=>{e.preventDefault();const message=$("reply-text").value.trim();if(!message||!currentId)return;if(pendingReplyText!==message||!pendingReplyKey){pendingReplyText=message;pendingReplyKey=crypto.randomUUID();}$("send-reply").disabled=true;try{const result=await call("agent_send",{conversationId:currentId,message,idempotencyKey:pendingReplyKey});$("reply-text").value="";pendingReplyKey="";pendingReplyText="";$("chat-status").textContent=result.deliveryStatus==="queued"?"Reply accepted by WhatsApp; delivery receipt is still pending.":(result.deliveryStatus==="sent"?"WhatsApp reply sent.":"Reply sent.");await loadConversation();await loadList();}catch(err){$("chat-status").textContent=err.message+" Retry without changing the message to avoid duplicate sends.";}finally{$("send-reply").disabled=false;}});
$("close-conversation").addEventListener("click",async()=>{if(!currentId)return;try{await call("agent_close",{conversationId:currentId});await loadConversation();await loadList();}catch(e){$("chat-status").textContent=e.message;}});
$("logout-button").addEventListener("click",async()=>{
 try{if(sessionId)await workspace("session_end",{sessionId});}catch{}
 accessToken="";currentId="";sessionId="";sessionStorage.removeItem("swiftSupportAgentToken");sessionStorage.removeItem("swiftSupportSessionId");sessionStorage.removeItem("swiftSupportAgentEmail");if(refreshTimer)clearInterval(refreshTimer);showLogin("You have signed out. Your session end time has been recorded.");
});
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));
$("agent-profile-form").addEventListener("submit",async e=>{e.preventDefault();const file=$("agent-profile-photo").files[0];if(!file){$("agent-profile-status").textContent="Choose a photo first.";return;}if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>8*1024*1024){$("agent-profile-status").textContent="Choose a JPEG, PNG or WebP image smaller than 8 MB.";return;}const button=$("agent-profile-save");button.disabled=true;$("agent-profile-status").textContent="Preparing your photo…";try{const bmp=await createImageBitmap(file);const scale=Math.min(1,640/Math.max(bmp.width,bmp.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale));const ctx=canvas.getContext("2d");ctx.drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close();const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.86));if(!blob||blob.size>2*1024*1024)throw new Error("The resized profile photo must be smaller than 2 MB.");const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error("Could not read the photo."));reader.readAsDataURL(blob);});const result=await workspace("profile_upload",{mimeType:"image/jpeg",base64:String(dataUrl).split(",")[1]});agentInfo.avatarUrl=result.avatar_url||null;setAvatar($("agent-avatar"),agentInfo.avatarUrl,agentInfo.name);setAvatar($("profile-avatar-preview"),agentInfo.avatarUrl,agentInfo.name);$("agent-profile-photo").value="";$("agent-profile-status").textContent="Your profile photo has been saved.";}catch(err){$("agent-profile-status").textContent=err.message;}finally{button.disabled=false;}});
$("agent-profile-remove").addEventListener("click",async()=>{const button=$("agent-profile-remove");button.disabled=true;try{await workspace("profile_remove");agentInfo.avatarUrl=null;setAvatar($("agent-avatar"),null,agentInfo.name);setAvatar($("profile-avatar-preview"),null,agentInfo.name);$("agent-profile-status").textContent="Profile photo removed. Your initials avatar is now shown.";}catch(err){$("agent-profile-status").textContent=err.message;}finally{button.disabled=false;}});
$("team-refresh").addEventListener("click",()=>refreshTeam().catch(showWorkspaceError));
$("internal-message-form").addEventListener("submit",async e=>{e.preventDefault();const body=$("internal-message").value.trim();if(!body)return;const button=e.submitter;button.disabled=true;try{await workspace("agent_message_send",{body,caseId:currentId||null,sessionId});$("internal-message").value="";$("internal-message-status").textContent="Message sent to Company Admin.";await refreshTeam();}catch(err){$("internal-message-status").textContent=err.message;}finally{button.disabled=false;}});
$("access-request-form").addEventListener("submit",async e=>{e.preventDefault();const button=$("request-submit");button.disabled=true;$("request-status").textContent="Submitting request…";try{await workspace("agent_access_request",{requestType:$("request-type").value,referenceValue:$("request-reference").value.trim(),reason:$("request-reason").value.trim(),caseId:currentId||null,sessionId});$("request-reason").value="";$("request-status").textContent="Request sent to Company Admin. You will be notified when it is reviewed.";await refreshRequests();}catch(err){$("request-status").textContent=err.message;}finally{button.disabled=false;}});
$("requests-refresh").addEventListener("click",()=>refreshRequests().catch(showWorkspaceError));
$("notifications-refresh").addEventListener("click",()=>refreshNotifications().catch(showWorkspaceError));
$("attachment-form").addEventListener("submit",async e=>{
 e.preventDefault();const file=$("attachment-file").files[0];if(!file)return;if(file.size>10*1024*1024){$("attachment-status").textContent="Choose a file smaller than 10 MB.";return;}
 const button=$("attachment-upload");button.disabled=true;$("attachment-status").textContent="Uploading securely…";
 try{const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error("Could not read the selected file."));reader.readAsDataURL(file);});const base64=String(dataUrl).split(",")[1];const d=await workspace("agent_attachment_upload",{fileName:file.name,mimeType:file.type||"application/octet-stream",base64,caseId:$("attachment-case-id").value.trim()||null,waybill:$("attachment-waybill").value.trim()||null,sessionId});$("attachment-file").value="";$("attachment-status").textContent="Uploaded "+d.attachment.file_name+".";await loadAttachments();}catch(err){$("attachment-status").textContent=err.message;}finally{button.disabled=false;}
});
async function loadAttachments(){
 const caseId=$("attachment-case-id").value.trim(),waybill=$("attachment-waybill").value.trim();if(!caseId&&!waybill){$("attachment-status").textContent="Select a conversation or enter a waybill first.";return;}
 const d=await workspace("agent_attachment_list",{caseId:caseId||null,waybill:waybill||null});const list=$("attachment-list");list.replaceChildren();
 if(!d.attachments?.length){addText(list,"p","subtle","No files attached to this case or waybill yet.");return;}
 for(const f of d.attachments){const row=document.createElement("div");row.className="file-card file-row";const info=document.createElement("div");addText(info,"strong","",f.file_name);addText(info,"small","",f.mime_type+" · "+Math.ceil(f.size_bytes/1024)+" KB · "+f.uploader_email+" · "+safeTime(f.created_at));const b=addText(row,"button","secondary","Open secure link");b.type="button";b.addEventListener("click",async()=>{b.disabled=true;try{const link=await workspace("agent_attachment_link",{attachmentId:f.id});window.open(link.url,"_blank","noopener,noreferrer");}catch(e){$("attachment-status").textContent=e.message;}finally{b.disabled=false;}});row.append(info,b);list.append(row);}
}
$("attachments-refresh").addEventListener("click",()=>loadAttachments().catch(e=>$("attachment-status").textContent=e.message));
async function resume(){
 if(!accessToken){showLogin();return;}
 try{await beginMfaGate(true);}
 catch(e){accessToken="";sessionStorage.removeItem("swiftSupportAgentToken");sessionStorage.removeItem("swiftSupportAgentRefreshToken");showLogin("Please sign in to the support inbox. "+e.message);}
}
window.addEventListener("pagehide",()=>{if(accessToken&&sessionId)workspace("session_end",{sessionId},true).catch(()=>{});});
resume();
})();