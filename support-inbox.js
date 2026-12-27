(() => {
"use strict";
const SUPABASE_URL="https://tagkbropgzthsbjlhyvz.supabase.co";
const PUBLISHABLE_KEY="sb_publishable_QWOeGbSVs2nXECI-KsAmWQ_K_Rav892";
const SUPPORT_URL="https://swifthaul-contact-api.swifthaul-sa.workers.dev/support/inbox";
const WORKSPACE_URL=SUPABASE_URL+"/functions/v1/support-workspace";
const $=id=>document.getElementById(id);
let accessToken=sessionStorage.getItem("swiftSupportAgentToken")||"",currentId="",refreshTimer=null,sessionId=sessionStorage.getItem("swiftSupportSessionId")||"",agentInfo={};
let lastSection="inbox";
async function authLogin(email,password){
 const r=await fetch(SUPABASE_URL+"/auth/v1/token?grant_type=password",{method:"POST",headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY},body:JSON.stringify({email,password})});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.msg||d.message||d.error_description||"Sign-in failed.");return d;
}
async function call(action,extra={}){
 const r=await fetch(SUPPORT_URL,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+accessToken},body:JSON.stringify({action,...extra})});
 const d=await r.json().catch(()=>({}));if(!r.ok||!d.success)throw new Error(d.message||"Support inbox request failed.");return d;
}
async function workspace(action,extra={},keepalive=false){
 const r=await fetch(WORKSPACE_URL,{method:"POST",keepalive,headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY,"Authorization":"Bearer "+accessToken},body:JSON.stringify({action,...extra})});
 const d=await r.json().catch(()=>({}));if(!r.ok||!d.success)throw new Error(d.message||"Workspace request failed.");return d;
}
function showLogin(message=""){$("login-view").hidden=false;$("inbox-view").hidden=true;$("login-notice").textContent=message;}
function showInbox(email){$("login-view").hidden=true;$("inbox-view").hidden=false;$("agent-name").textContent=agentInfo.name||email||"Support agent";$("agent-role").textContent=agentInfo.role==="support_admin"?"· Support Administrator":"· Support Agent";}
function safeTime(value){try{return value?new Date(value).toLocaleString("en-ZA",{dateStyle:"medium",timeStyle:"short"}):"—";}catch{return "—";}}
function addText(parent,tag,cls,value){const n=document.createElement(tag);if(cls)n.className=cls;n.textContent=value??"";parent.append(n);return n;}
function renderList(items){
 const list=$("conversation-list");list.replaceChildren();
 if(!items.length){addText(list,"div","empty","No conversations are waiting right now.");return;}
 for(const item of items){const b=document.createElement("button");b.type="button";b.className="conversation-item"+(item.id===currentId?" active":"");addText(b,"strong","",item.customer_name||"Website visitor");addText(b,"small","",(item.status==="waiting"?"Waiting for agent":"Agent conversation")+" · "+safeTime(item.last_message_at));addText(b,"em","",item.customer_email||"No email provided");b.addEventListener("click",()=>openConversation(item.id));list.append(b);}
}
async function loadList(){const d=await call("agent_list");renderList(d.conversations||[]);if(d.agent){agentInfo={...agentInfo,name:d.agent.display_name||d.agent.email,role:d.agent.role};showInbox(d.agent.email);}}
function renderThread(items){const thread=$("thread");thread.replaceChildren();for(const item of items||[]){const box=document.createElement("div");box.className="msg "+(item.sender_type==="customer"?"customer":item.sender_type==="agent"?"agent":"system");box.textContent=item.body;addText(box,"time","",safeTime(item.created_at));thread.append(box);}thread.scrollTop=thread.scrollHeight;}
async function openConversation(id){currentId=id;$("attachment-case-id").value=id;await call("agent_claim",{conversationId:id});await workspace("agent_activity",{sessionId,section:"customer-cases",eventType:"case_open",caseId:id});await loadConversation();await loadList();}
async function loadConversation(){if(!currentId)return;const d=await call("agent_poll",{conversationId:currentId});$("chat-title").textContent=d.conversation.customer_name||"Website visitor";$("chat-status").textContent=d.conversation.status==="waiting"?"Waiting":"Human support";$("customer-details").textContent=(d.conversation.customer_email||"No email provided")+" · Conversation "+currentId.slice(0,8);renderThread(d.messages);const closed=d.conversation.status==="closed";$("reply-text").disabled=closed;$("send-reply").disabled=closed;$("close-conversation").disabled=closed;}
async function startSession(){
 if(sessionId){try{await workspace("session_heartbeat",{sessionId,section:lastSection});}catch{sessionId="";sessionStorage.removeItem("swiftSupportSessionId");}}
 if(!sessionId){const d=await workspace("session_start",{deviceLabel:/Android|iPhone|iPad/i.test(navigator.userAgent)?"mobile":"web"});sessionId=d.session.id;sessionStorage.setItem("swiftSupportSessionId",sessionId);agentInfo=d.agent||agentInfo;}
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
}
function showWorkspaceError(e){$("agent-session-meta").textContent=e.message||"Workspace update failed.";}
async function refreshTeam(){
 const d=await workspace("agent_presence");const team=$("team-list");team.replaceChildren();
 const online=d.online||[];$("team-online").textContent=online.length+" team member"+(online.length===1?"":"s")+" online";
 if(!online.length)addText(team,"p","subtle","No support agents are currently online.");
 for(const a of online){const c=document.createElement("div");c.className="presence-card";const title=addText(c,"strong","",(a.display_name||a.agent_email)+" · Online");title.className="good";addText(c,"small","",a.agent_email+" · "+(a.active_section||"Workspace"));addText(c,"small","","Last active "+safeTime(a.last_seen_at));team.append(c);}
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
$("login-form").addEventListener("submit",async e=>{
 e.preventDefault();const button=$("login-button");button.disabled=true;$("login-notice").textContent="Signing in…";
 try{const d=await authLogin($("email").value.trim(),$("password").value);accessToken=d.access_token;sessionStorage.setItem("swiftSupportAgentToken",accessToken);sessionStorage.setItem("swiftSupportAgentEmail",d.user.email||"");$("password").value="";await loadList();await startSession();showInbox(d.user.email);await refreshTeam();if(refreshTimer)clearInterval(refreshTimer);refreshTimer=setInterval(async()=>{try{await workspace("session_heartbeat",{sessionId,section:lastSection});await loadList();if(currentId)await loadConversation();if(lastSection==="team")await refreshTeam();if(lastSection==="admin-help")await refreshRequests();if(lastSection==="notifications")await refreshNotifications();}catch(err){showLogin("Your support session expired. Please sign in again.");clearInterval(refreshTimer);}},15000);
 }catch(err){accessToken="";sessionStorage.removeItem("swiftSupportAgentToken");showLogin(err.message);}finally{button.disabled=false;}
});
$("refresh-button").addEventListener("click",async()=>{try{await loadList();if(currentId)await loadConversation();}catch(e){showLogin(e.message);}});
$("reply-form").addEventListener("submit",async e=>{e.preventDefault();const message=$("reply-text").value.trim();if(!message||!currentId)return;$("send-reply").disabled=true;try{await call("agent_send",{conversationId:currentId,message});$("reply-text").value="";await loadConversation();await loadList();}catch(err){$("chat-status").textContent=err.message;}finally{$("send-reply").disabled=false;}});
$("close-conversation").addEventListener("click",async()=>{if(!currentId)return;try{await call("agent_close",{conversationId:currentId});await loadConversation();await loadList();}catch(e){$("chat-status").textContent=e.message;}});
$("logout-button").addEventListener("click",async()=>{
 try{if(sessionId)await workspace("session_end",{sessionId});}catch{}
 accessToken="";currentId="";sessionId="";sessionStorage.removeItem("swiftSupportAgentToken");sessionStorage.removeItem("swiftSupportSessionId");sessionStorage.removeItem("swiftSupportAgentEmail");if(refreshTimer)clearInterval(refreshTimer);showLogin("You have signed out. Your session end time has been recorded.");
});
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));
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
 try{await loadList();await startSession();showInbox(sessionStorage.getItem("swiftSupportAgentEmail")||"Authorised agent");await refreshTeam();refreshTimer=setInterval(async()=>{try{await workspace("session_heartbeat",{sessionId,section:lastSection});await loadList();if(currentId)await loadConversation();if(lastSection==="team")await refreshTeam();if(lastSection==="admin-help")await refreshRequests();if(lastSection==="notifications")await refreshNotifications();}catch(e){showLogin("Your support session expired. Please sign in again.");sessionStorage.removeItem("swiftSupportAgentToken");}},15000);
 }catch(e){accessToken="";sessionStorage.removeItem("swiftSupportAgentToken");showLogin("Please sign in to the support inbox. "+e.message);}
}
window.addEventListener("pagehide",()=>{if(accessToken&&sessionId)workspace("session_end",{sessionId},true).catch(()=>{});});
resume();
})();