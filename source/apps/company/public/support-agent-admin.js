(() => {
"use strict";
const $=id=>document.getElementById(id);
const panel=$("support-agent-management");if(!panel)return;
let loaded=false,agentLoadPromise=null,opsTimer=null,agentMap=new Map();
const status=message=>{const n=$("support-agent-status");if(n)n.textContent=message;};
function client(){if(!window.swiftHaulSupabase)throw new Error("Company Admin connection is not ready. Sign in again.");return window.swiftHaulSupabase;}
async function invoke(action,extra={}){const {data,error}=await client().functions.invoke("support-agent-admin",{body:{action,...extra}});if(error||!data?.success)throw new Error(data?.message||error?.message||"Support-agent request failed.");return data;}
async function workspace(action,extra={}){const {data,error}=await client().functions.invoke("support-workspace",{body:{action,...extra}});if(error||!data?.success)throw new Error(data?.message||error?.message||"Support workspace request failed.");return data;}
async function employeeWorkspace(action,extra={}){const {data,error}=await client().functions.invoke("employee-workspace",{body:{action,...extra}});if(error||!data?.success)throw new Error(data?.message||error?.message||"Employee workspace request failed.");return data;}
const time=v=>{try{return v?new Date(v).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg",dateStyle:"short",timeStyle:"short"}):"—";}catch{return "—";}};
function el(tag,cls,value){const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;}
function render(agents){
 const list=$("support-agent-list");list.replaceChildren();
 const rows=agents||[],active=rows.filter(a=>a.is_active&&a.support_role==="agent").length,inactive=rows.filter(a=>!a.is_active&&a.support_role==="agent").length,admins=rows.filter(a=>a.support_role==="support_admin").length;
 let summary=$("support-agent-summary");
 if(!summary){summary=el("div","support-agent-summary");summary.id="support-agent-summary";list.before(summary);}
 summary.replaceChildren();
 for(const [label,value] of [["Support agents",rows.filter(a=>a.support_role==="agent").length],["Active",active],["Inactive",inactive],["Protected administrators",admins]]){const tile=el("div","support-agent-stat");tile.append(el("span","",label),el("strong","",String(value)));summary.append(tile);}

 for(const agent of agents||[]){
  const row=el("article","support-agent-row");
  const info=el("div","support-agent-identity");const name=el("strong","",agent.display_name||agent.email);const emp=agent.employee;const meta=el("div","subtle",agent.email+(emp?" · "+emp.employee_number+" · "+emp.job_title+" · "+emp.department:""));const role=el("span","support-agent-state",agent.support_role==="support_admin"?"Protected administrator":(agent.is_active?"Active agent":"Inactive agent"));info.append(name,meta,role);row.append(info);
  if(agent.support_role==="agent"){const button=el("button","quiet",agent.is_active?"Remove access":"Restore access");button.type="button";button.addEventListener("click",async()=>{if(agent.is_active&&!confirm("Remove SwiftHaul Human Support access for "+agent.email+"?"))return;button.disabled=true;try{await invoke(agent.is_active?"remove":"add",{email:agent.email,displayName:agent.display_name||""});status(agent.is_active?"Access removed for "+agent.email+".":"Access restored for "+agent.email+".");await load();}catch(e){status(e.message);button.disabled=false;}});row.append(button);}
  list.append(row);
 }
 if(!agents?.length)list.append(el("p","subtle","No support agents have been added."));
}
function tableRow(tbody,values){const tr=document.createElement("tr");for(const value of values){const td=document.createElement("td");td.textContent=value??"—";tr.append(td);}tbody.append(tr);}
async function loadOps(){
 const s=$("support-ops-status");s.textContent="Refreshing agent presence and audit history…";
 try{
  const d=await workspace("admin_presence");agentMap.clear();
  for(const row of d.recent||[])if(!agentMap.has(row.agent_email))agentMap.set(row.agent_email,row.agent_user_id);
  const online=$("support-ops-online");online.replaceChildren();
  if(!d.online?.length)online.append(el("p","subtle","No agents currently online."));
  for(const a of d.online||[]){const row=el("div");row.style.cssText="padding:10px 0;border-top:1px solid var(--line)";const strong=el("strong","", "● "+(a.display_name||a.agent_email)+" · Online");strong.style.color="#8bd3a8";row.append(strong,el("div","subtle",a.agent_email+" · Section: "+(a.active_section||"Workspace")+" · Last active "+time(a.last_seen_at)));online.append(row);}
  const sessions=$("support-ops-sessions");sessions.replaceChildren();
  for(const a of d.recent||[])tableRow(sessions,[a.display_name||a.agent_email,a.agent_email+" · "+time(a.login_at),a.logout_at?time(a.logout_at):"Last seen "+time(a.last_seen_at),a.session_status,a.active_section||"—"]);
  const activity=$("support-ops-activity");activity.replaceChildren();
  for(const a of d.activity||[])tableRow(activity,[a.agent_email,a.event_type,a.section_key,time(a.created_at)]);
  const select=$("support-ops-recipient"),current=select.value;select.replaceChildren();const opt=el("option","","Select an active support agent");opt.value="";select.append(opt);
  for(const a of d.agents||[]){if(a.support_role!=="agent"||!a.is_active)continue;const id=agentMap.get(a.email);if(!id)continue;const o=el("option","",a.display_name||a.email);o.value=id;o.dataset.email=a.email;select.append(o);}
  if(current)select.value=current;
  const [messages,requests,notices]=await Promise.all([workspace("admin_messages_list"),workspace("admin_access_requests"),workspace("admin_notifications")]);
  const noticeList=$("support-ops-notifications");noticeList.replaceChildren();
  for(const n of notices.notifications||[]){const card=el("div");card.style.cssText="padding:10px 0;border-top:1px solid var(--line)";card.append(el("strong","",n.title+(n.read_at?"":" · NEW")),el("div","subtle",time(n.created_at)),el("p","",n.body));if(!n.read_at){const b=el("button","quiet","Mark as read");b.type="button";b.addEventListener("click",async()=>{await workspace("admin_mark_notification",{notificationId:n.id});await loadOps();});card.append(b);}noticeList.append(card);}
  if(!notices.notifications?.length)noticeList.append(el("p","subtle","No workspace notifications."));
  const msgList=$("support-ops-messages");msgList.replaceChildren();
  for(const m of messages.messages||[]){const card=el("div");card.style.cssText="padding:10px 0;border-top:1px solid var(--line)";card.append(el("strong","",m.sender_email+" · "+m.sender_role),el("div","subtle",time(m.created_at)),el("p","",m.body));msgList.append(card);}
  if(!messages.messages?.length)msgList.append(el("p","subtle","No internal messages."));
  const reqList=$("support-ops-requests");reqList.replaceChildren();
  for(const r of requests.requests||[]){
   const card=el("div");card.style.cssText="padding:13px 0;border-top:1px solid var(--line)";
   card.append(el("strong","",r.requester_email+" · "+r.request_type.replaceAll("_"," ")+" · "+r.status.toUpperCase()),el("div","subtle",r.reference_value+" · "+time(r.created_at)),el("p","",r.reason));
   if(r.admin_note)card.append(el("p","subtle","Admin note: "+r.admin_note));
   if(r.approved_data){const pre=el("pre");pre.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto;background:#101923;padding:10px;border-radius:8px;font-size:11px";pre.textContent=JSON.stringify(r.approved_data,null,2);card.append(pre);}
   if(r.status==="pending"){const actions=el("div");actions.style.cssText="display:flex;gap:8px;flex-wrap:wrap";for(const decision of ["approve","decline"]){const b=el("button","quiet",decision==="approve"?"Approve and return requested details":"Decline");b.type="button";b.addEventListener("click",async()=>{b.disabled=true;const note=prompt("Optional note for the support agent:")||"";try{await workspace("admin_review_access",{requestId:r.id,decision,adminNote:note});s.textContent="Request "+decision+"d. The agent has been notified.";await loadOps();}catch(e){s.textContent=e.message;b.disabled=false;}});actions.append(b);}card.append(actions);}
   reqList.append(card);
  }
  if(!requests.requests?.length)reqList.append(el("p","subtle","No administrator assistance requests."));
  s.textContent="Updated "+time(new Date().toISOString())+". Online status expires after 90 seconds without a workspace heartbeat.";
 }catch(e){s.textContent=e.message;}
}
async function load(force=false){
 if(agentLoadPromise)return agentLoadPromise;
 if(loaded&&!force)return;
 agentLoadPromise=(async()=>{try{const d=await invoke("list");render(d.agents);loaded=true;status("Agent directory updated. Only active Company Admin accounts can change access.");await loadHrAccess();}catch(e){status(e.message);}})().finally(()=>{agentLoadPromise=null;});
 return agentLoadPromise;
}
$("support-agent-add-form")?.addEventListener("submit",async event=>{event.preventDefault();const email=$("support-agent-email").value.trim();const displayName=$("support-agent-name").value.trim();const button=$("support-agent-add");button.disabled=true;status("Checking account and preparing secure invitation…");try{const employment={department:$("support-agent-department").value.trim(),jobTitle:$("support-agent-job-title").value.trim(),employmentType:$("support-agent-employment-type").value,workArrangement:$("support-agent-work-arrangement").value,startDate:$("support-agent-start-date").value,managerName:$("support-agent-manager").value.trim(),workLocation:$("support-agent-location").value.trim()};const result=await invoke("add",{email,displayName,employment});$("support-agent-add-form").reset();status((result.invited?"Invitation email sent to ":"Employee profile and support access updated for ")+email+". Employee number: "+(result.employee?.employee_number||"assigned")+". "+(result.invited?"They must open the invitation and create their own password.":"Existing account password remains unchanged."));await load();await loadHrAccess();}catch(e){status(e.message);}finally{button.disabled=false;}});
async function loadHrAccess(){
 const statusNode=$("hr-staff-status"),list=$("hr-staff-list");
 try{
  const [staff,summary]=await Promise.all([employeeWorkspace("hr_staff_list"),employeeWorkspace("admin_summary")]);
  list.replaceChildren();
  for(const member of staff.staff||[]){const row=el("div","", "");row.style.cssText="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--line)";row.append(el("strong","",member.email+" · "+(member.hr_role==="hr_admin"?"HR Administrator":"HR Officer")+" · "+(member.is_active?"Active":"Inactive")));list.append(row);}
  if(!staff.staff?.length)list.append(el("p","subtle","No HR staff have been assigned."));
  $("hr-admin-summary").textContent=(summary.employee_count||0)+" employee profile(s) · "+(summary.active_employee_count||0)+" active · "+(summary.open_hr_requests||0)+" open HR request(s). Private request contents are not shown here.";
 }catch(e){statusNode.textContent=e.message;}
}
$("employee-invite-form")?.addEventListener("submit",async e=>{e.preventDefault();const button=$("employee-invite-submit");button.disabled=true;$("employee-invite-status").textContent="Creating employee profile and preparing secure invitation…";try{const employment={department:$("employee-invite-department").value.trim(),jobTitle:$("employee-invite-job-title").value.trim(),employmentType:$("employee-invite-employment-type").value,workArrangement:$("employee-invite-work-arrangement").value,startDate:$("employee-invite-start-date").value,managerName:$("employee-invite-manager").value.trim(),workLocation:$("employee-invite-location").value.trim()};const result=await employeeWorkspace("employee_invite",{email:$("employee-invite-email").value.trim(),fullName:$("employee-invite-name").value.trim(),employment});$("employee-invite-form").reset();$("employee-invite-status").textContent=(result.invited?"Welcome invitation sent. ":"Employee profile created or updated. ")+result.employee.full_name+" · "+result.employee.employee_number+". "+(result.invited?"They create their own password.":"They keep their existing password.");await loadHrAccess();}catch(err){$("employee-invite-status").textContent=err.message;}finally{button.disabled=false;}});
$("hr-staff-form")?.addEventListener("submit",async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{const result=await employeeWorkspace("hr_staff_set",{email:$("hr-staff-email").value.trim(),role:$("hr-staff-role").value,active:true});$("hr-staff-status").textContent=result.message; $("hr-staff-form").reset();await loadHrAccess();}catch(err){$("hr-staff-status").textContent=err.message;}finally{button.disabled=false;}});
$("hr-staff-remove")?.addEventListener("click",async()=>{const email=$("hr-staff-email").value.trim();if(!email){$("hr-staff-status").textContent="Enter the HR staff email to remove.";return;}if(!confirm("Remove HR access for "+email+"? This does not remove their employee or support account."))return;const button=$("hr-staff-remove");button.disabled=true;try{const result=await employeeWorkspace("hr_staff_set",{email,role:"hr_officer",active:false});$("hr-staff-status").textContent=result.message;await loadHrAccess();}catch(err){$("hr-staff-status").textContent=err.message;}finally{button.disabled=false;}});

window.swiftHaulLoadSupportAgents=()=>{if(!panel.hidden)load();};
document.addEventListener("account-ready",()=>{if(!panel.hidden)load(true);});
document.addEventListener("account-cleared",()=>{loaded=false;$("support-agent-list")?.replaceChildren();$("support-agent-summary")?.remove();status("Sign in as an active Company Admin to view authorised support agents.");});
window.swiftHaulLoadSupportOps=()=>{loadOps();if(!opsTimer)opsTimer=window.setInterval(()=>{const live=document.getElementById("human-support-admin");if(live&&!live.hidden)loadOps();},20000);};
window.swiftHaulStopSupportOps=()=>{if(opsTimer){window.clearInterval(opsTimer);opsTimer=null;}};
$("support-ops-refresh")?.addEventListener("click",loadOps);
$("support-ops-send")?.addEventListener("click",async()=>{const select=$("support-ops-recipient"),id=select.value,email=select.selectedOptions[0]?.dataset.email,body=$("support-ops-message").value.trim(),s=$("support-ops-message-status"),button=$("support-ops-send");if(!id||!email||!body){s.textContent="Select an active agent and enter a message.";return;}button.disabled=true;try{await workspace("admin_message_send",{recipientUserId:id,recipientEmail:email,body});$("support-ops-message").value="";s.textContent="Message sent to "+email+".";await loadOps();}catch(e){s.textContent=e.message;}finally{button.disabled=false;}});
function waitForWorkspace(page,callback){
 if(new URLSearchParams(location.search).get("page")!==page)return;
 const started=Date.now();
 const check=()=>{if(new URLSearchParams(location.search).get("page")!==page)return;
  if(window.swiftHaulSupabase&&document.body.dataset.authState==="authenticated"){callback();return;}
  if(Date.now()-started<15000)window.setTimeout(check,400);
  else if(page==="support-agents")status("Company Admin sign-in is taking longer than expected. Use Refresh or revisit this page after sign-in.");
  else $("support-ops-status").textContent="Company Admin sign-in is still loading. Refresh support activity after the workspace is ready.";
 };
 check();
}
waitForWorkspace("support-agents",()=>load());
waitForWorkspace("human-support",()=>window.swiftHaulLoadSupportOps?.());
document.addEventListener("account-ready",()=>{if(!panel.hidden&&new URLSearchParams(location.search).get("page")==="human-support")window.swiftHaulLoadSupportOps?.();});
function organiseSupportPanels(){
 const root=$("human-support-admin")?.querySelector(".support-operations-admin");if(!root||root.dataset.organised==="true")return;root.dataset.organised="true";
 const direct=Array.from(root.children).filter(n=>n.tagName==="H4");
 for(const heading of direct){const details=document.createElement("details");details.className="support-ops-collapsible";const summary=document.createElement("summary");summary.textContent=heading.textContent;details.append(summary);let node=heading.nextElementSibling;while(node&&node.tagName!=="H4"&&!(node.matches("div[style*='margin-top']"))){const next=node.nextElementSibling;details.append(node);node=next;}heading.replaceWith(details);if(/Agents online/i.test(summary.textContent))details.open=true;}
 root.querySelectorAll(":scope > div[style*='margin-top']").forEach(box=>{const heading=box.querySelector(":scope > h4");if(!heading)return;const details=document.createElement("details");details.className="support-ops-collapsible";const summary=document.createElement("summary");summary.textContent=heading.textContent;details.append(summary);Array.from(box.children).filter(n=>n!==heading).forEach(n=>details.append(n));box.replaceChildren(details);});
}
organiseSupportPanels();
})();