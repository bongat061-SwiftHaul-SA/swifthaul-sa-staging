import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUBLIC_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const BUCKET = "support-case-files";
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "application/pdf","image/jpeg","image/png","image/webp","text/plain",
  "application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
]);
const ALLOWED_ORIGINS = new Set(["https://swifthaul-sa.co.za","https://bongat061-swifthaul-sa.github.io","https://localhost"]);

function json(status:number, body:Record<string,unknown>, origin:string|null) {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://swifthaul-sa.co.za";
  return new Response(JSON.stringify(body), {status, headers:{
    "Content-Type":"application/json","Cache-Control":"no-store",
    "Access-Control-Allow-Origin":allowed,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"
  }});
}
async function db(path:string, method="GET", body?:unknown) {
  const r=await fetch(`${SUPABASE_URL}/rest/v1/${path}`,{method,headers:{
    apikey:SERVICE_KEY,Authorization:`Bearer ${SERVICE_KEY}`,"Content-Type":"application/json",
    Prefer:"return=representation"
  },body:body===undefined?undefined:JSON.stringify(body)});
  const raw=await r.text();let data:any=null;try{data=raw?JSON.parse(raw):null;}catch{}
  if(!r.ok)throw new Error(data?.message||data?.details||`Database request failed (${r.status})`);
  return data;
}
async function authUser(req:Request) {
  const auth=req.headers.get("Authorization")||"";
  if(!auth.startsWith("Bearer ")||!PUBLIC_KEY)throw new Error("Please sign in again.");
  const r=await fetch(`${SUPABASE_URL}/auth/v1/user`,{headers:{apikey:PUBLIC_KEY,Authorization:auth}});
  if(!r.ok)throw new Error("Your SwiftHaul session has expired. Sign in again.");
  const user=await r.json();
  if(!user?.id||!user?.email)throw new Error("A verified SwiftHaul account is required.");
  return user;
}
async function supportUser(req:Request) {
  const user=await authUser(req);const email=String(user.email).trim().toLowerCase();
  const [agents,profiles]=await Promise.all([
    db(`support_agents?email=eq.${encodeURIComponent(email)}&is_active=eq.true&select=email,display_name,support_role,user_id&limit=1`),
    db(`user_profiles?id=eq.${user.id}&select=id,full_name,role,account_status&limit=1`)
  ]);
  const profile=profiles?.[0],access=agents?.[0];
  if(!access||!profile||profile.account_status!=="active")throw new Error("This active SwiftHaul account is not authorised for Human Support.");
  if(!access.user_id){
    await db(`support_agents?email=eq.${encodeURIComponent(email)}&is_active=eq.true`,"PATCH",{user_id:user.id,updated_at:new Date().toISOString()});
    access.user_id=user.id;
  } else if(access.user_id!==user.id) {
    throw new Error("This support profile is linked to a different SwiftHaul account. Contact Company Admin.");
  }
  return {...user,email,profile,access};
}
async function adminUser(req:Request) {
  const user=await authUser(req);
  const profiles=await db(`user_profiles?id=eq.${user.id}&select=id,full_name,role,account_status&limit=1`);
  const profile=profiles?.[0];
  if(!profile||profile.role!=="admin"||profile.account_status!=="active")throw new Error("Only an active Company Admin can perform this action.");
  return {...user,profile,email:String(user.email).toLowerCase()};
}
async function adminsNotify(type:string,title:string,body:string,relatedId?:string) {
  const admins=await db("user_profiles?role=eq.admin&account_status=eq.active&select=id");
  if(admins?.length)await db("support_workspace_notifications","POST",admins.map((a:any)=>({
    recipient_user_id:a.id,notification_type:type,title,body,related_id:relatedId||null
  })));
}
async function notify(userId:string,type:string,title:string,body:string,relatedId?:string,caseId?:string) {
  await db("support_workspace_notifications","POST",[{
    recipient_user_id:userId,notification_type:type,title,body,related_id:relatedId||null,case_id:caseId||null
  }]);
}
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f-]{36}$/i.test(v);
function safeFileName(v:string){return v.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120)||"attachment";}
async function storageUpload(path:string,mime:string,bytes:Uint8Array,bucket=BUCKET) {
  const r=await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`,{
    method:"POST",headers:{apikey:SERVICE_KEY,Authorization:`Bearer ${SERVICE_KEY}`,"Content-Type":mime,"x-upsert":"true"},body:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer
  });
  if(!r.ok)throw new Error(`File upload failed (${r.status}).`);
}
async function signedUrl(path:string,bucket=BUCKET,expiresIn=900) {
  const r=await fetch(`${SUPABASE_URL}/storage/v1/object/sign/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`,{
    method:"POST",headers:{apikey:SERVICE_KEY,Authorization:`Bearer ${SERVICE_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({expiresIn})
  });
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error("Could not create a secure file link.");
  const u=d.signedURL||d.signedUrl||"";
  return u.startsWith("http")?u:`${SUPABASE_URL}${u.startsWith("/")?u:"/"+u}`;
}
async function storageDelete(path:string,bucket:string) {
  const r=await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`,{
    method:"DELETE",headers:{apikey:SERVICE_KEY,Authorization:`Bearer ${SERVICE_KEY}`,"Content-Type":"application/json"}
  });
  if(!r.ok&&r.status!==404)throw new Error("Could not remove the profile photo.");
}
async function agentAvatarUrl(userId:string) {
  try{return await signedUrl(`agents/${userId}.jpg`,"support-agent-photos",1800);}catch{return null;}
}
async function addAgentAvatars(items:any[]) {
  if(!items?.length)return items||[];
  const staff=await db("support_agents?is_active=eq.true&user_id=not.is.null&select=user_id");
  const byId=new Set((staff||[]).map((x:any)=>x.user_id));
  return await Promise.all(items.map(async(item:any)=>({...item,avatar_url:item.agent_user_id&&byId.has(item.agent_user_id)?await agentAvatarUrl(item.agent_user_id):null})));
}
function validJpeg(bytes:Uint8Array) {
  return bytes.length>3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
}
async function accessData(row:any) {
  const ref=String(row.reference_value||"").trim();
  if(row.request_type==="booking_lookup") {
    const x=await db(`customer_bookings?waybill=eq.${encodeURIComponent(ref)}&select=waybill,pickup,dropoff,recipient,vehicle,price,status,created_at,scheduled_at,assigned_driver,completed_at,paid_at,payment_method,platform_fee_cents,customer_total_cents&limit=1`);
    if(!x?.length)throw new Error("No booking was found for that waybill.");
    return {type:"booking",record:x[0]};
  }
  if(row.request_type==="payment_lookup") {
    const x=await db(`payment_transactions?booking_waybill=eq.${encodeURIComponent(ref)}&select=id,booking_waybill,provider,amount,currency,status,payment_mode,created_at,updated_at,completed_at,refunded_at,refund_reference,provider_reference&order=created_at.desc&limit=20`);
    return {type:"payments",records:x||[]};
  }
  if(row.request_type==="driver_ledger_lookup") {
    const [earnings,cash]=await Promise.all([
      db(`driver_earnings_ledger?waybill=eq.${encodeURIComponent(ref)}&select=id,driver_user_id,event_type,amount_cents,description,created_at&order=created_at.desc&limit=50`),
      db(`driver_cash_clearing_ledger?waybill=eq.${encodeURIComponent(ref)}&select=id,driver_user_id,event_type,amount_cents,description,created_at&order=created_at.desc&limit=50`)
    ]);
    return {type:"driver_ledger",earnings:earnings||[],cash_clearing:cash||[]};
  }
  if(row.request_type==="cash_reconciliation_lookup") {
    const [receipts,ledger]=await Promise.all([
      db(`driver_cash_receipts?waybill=eq.${encodeURIComponent(ref)}&select=id,waybill,driver_user_id,amount_cents,currency,receipt_reference,driver_confirmed_at,created_at&order=created_at.desc&limit=20`),
      db(`driver_cash_clearing_ledger?waybill=eq.${encodeURIComponent(ref)}&select=id,driver_user_id,event_type,amount_cents,description,created_at&order=created_at.desc&limit=50`)
    ]);
    return {type:"cash_reconciliation",receipts:receipts||[],ledger:ledger||[]};
  }
  if(row.request_type==="customer_account_lookup") {
    const x=await db(`customer_bookings?waybill=eq.${encodeURIComponent(ref)}&select=waybill,status,created_at,vehicle,price,payment_method&limit=1`);
    if(!x?.length)throw new Error("Use a booking waybill for the available account-support lookup.");
    return {type:"customer_account_reference",record:x[0]};
  }
  return {type:"manual_admin_assistance",message:"Company Admin approved this request for direct assistance. Use the admin note and linked workspace context; no additional records were automatically exposed."};
}

Deno.serve(async(req:Request)=>{
  const origin=req.headers.get("Origin");
  if(req.method==="OPTIONS"){
    if(origin&&!ALLOWED_ORIGINS.has(origin))return new Response("Origin not allowed",{status:403});
    return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin||"https://swifthaul-sa.co.za","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}});
  }
  if(req.method!=="POST")return json(405,{success:false,message:"Method not allowed."},origin);
  if(origin&&!ALLOWED_ORIGINS.has(origin))return json(403,{success:false,message:"Origin not allowed."},origin);
  if(!SUPABASE_URL||!SERVICE_KEY||!PUBLIC_KEY)return json(503,{success:false,message:"Support workspace service is not configured."},origin);
  try{
    const input=await req.json();const action=String(input?.action||"");
    const adminActions=new Set(["admin_presence","admin_messages_list","admin_message_send","admin_access_requests","admin_review_access","admin_notifications","admin_mark_notification"]);
    if(adminActions.has(action)){
      const admin=await adminUser(req);
      if(action==="admin_presence"){
        const expired=await db("support_agent_sessions?session_status=eq.online&last_seen_at=lt."+encodeURIComponent(new Date(Date.now()-90000).toISOString())+"&select=id,agent_user_id,agent_email,active_section","PATCH",{session_status:"expired",logout_at:new Date().toISOString()});
        for(const s of expired||[]){
          await db("support_agent_activity","POST",[{session_id:s.id,agent_user_id:s.agent_user_id,agent_email:s.agent_email,section_key:s.active_section||"workspace",event_type:"logout",metadata:{reason:"heartbeat_timeout"}}]);
          await adminsNotify("agent_logout","Support agent session expired",s.agent_email+" went offline after the workspace heartbeat stopped.",s.id);
        }
        const [online,recent,agents,activity]=await Promise.all([
          db("support_agent_sessions?session_status=eq.online&select=id,agent_user_id,agent_email,display_name,login_at,last_seen_at,active_section,device_label&order=last_seen_at.desc&limit=100"),
          db("support_agent_sessions?select=id,agent_user_id,agent_email,display_name,login_at,last_seen_at,logout_at,session_status,active_section&order=login_at.desc&limit=100"),
          db("support_agents?select=email,display_name,support_role,is_active&order=email.asc"),
          db("support_agent_activity?select=id,session_id,agent_user_id,agent_email,section_key,event_type,metadata,created_at&order=created_at.desc&limit=250")
        ]);
        return json(200,{success:true,online:await addAgentAvatars(online||[]),recent:recent||[],agents:agents||[],activity:activity||[]},origin);
      }
      if(action==="admin_messages_list"){
        const messages=await db("support_internal_messages?select=id,sender_user_id,sender_email,sender_role,recipient_user_id,case_id,body,read_at,created_at&order=created_at.desc&limit=150");
        return json(200,{success:true,messages:messages||[]},origin);
      }
      if(action==="admin_message_send"){
        const recipient=String(input?.recipientUserId||"");const body=String(input?.body||"").trim();
        if(!uuid(recipient)||!body||body.length>4000)throw new Error("Choose an agent and enter a message of up to 4,000 characters.");
        const target=await db(`support_agents?email=eq.${encodeURIComponent(String(input?.recipientEmail||"").toLowerCase())}&is_active=eq.true&select=email&limit=1`);
        if(!target?.length)throw new Error("That support agent is not active.");
        await db("support_internal_messages","POST",[{sender_user_id:admin.id,sender_email:admin.email,sender_role:"company_admin",recipient_user_id:recipient,case_id:uuid(input?.caseId)?input.caseId:null,body}]);
        await notify(recipient,"admin_message","Message from Company Admin",body.slice(0,180),undefined,uuid(input?.caseId)?input.caseId:undefined);
        return json(200,{success:true},origin);
      }
      if(action==="admin_access_requests"){
        const rows=await db("support_access_requests?select=*&order=created_at.desc&limit=100");
        return json(200,{success:true,requests:rows||[]},origin);
      }
      if(action==="admin_review_access"){
        const id=String(input?.requestId||"");const decision=String(input?.decision||"");
        if(!uuid(id)||!["approve","decline"].includes(decision))throw new Error("A valid request and decision are required.");
        const rows=await db(`support_access_requests?id=eq.${id}&status=eq.pending&select=*&limit=1`);
        if(!rows?.length)throw new Error("This request has already been reviewed or no longer exists.");
        const row=rows[0];let data=null;
        if(decision==="approve")data=await accessData(row);
        const updated=await db(`support_access_requests?id=eq.${id}`,"PATCH",{
          status:decision==="approve"?"approved":"declined",reviewed_by:admin.id,reviewed_at:new Date().toISOString(),
          admin_note:String(input?.adminNote||"").trim().slice(0,1500)||null,approved_data:data
        });
        await notify(row.requested_by,"access_request_reviewed",decision==="approve"?"Company Admin approved your information request":"Company Admin declined your information request",
          String(input?.adminNote|| (decision==="approve"?"The requested case information is now available in your workspace.":"Please contact Company Admin for further assistance.")).slice(0,220),id,row.case_id||undefined);
        return json(200,{success:true,request:updated?.[0]||null},origin);
      }
      if(action==="admin_notifications"){
        const rows=await db(`support_workspace_notifications?recipient_user_id=eq.${admin.id}&select=*&order=created_at.desc&limit=50`);
        return json(200,{success:true,notifications:rows||[]},origin);
      }
      if(action==="admin_mark_notification"){
        if(!uuid(input?.notificationId))throw new Error("Notification not found.");
        await db(`support_workspace_notifications?id=eq.${input.notificationId}&recipient_user_id=eq.${admin.id}`,"PATCH",{read_at:new Date().toISOString()});
        return json(200,{success:true},origin);
      }
    }

    const agent=await supportUser(req);
    if(action==="agent_copilot_audit"){
      const caseId=String(input?.caseId||"");const session=String(input?.sessionId||"");const intent=String(input?.intent||"");
      if(!uuid(caseId)||!uuid(session)||!["summary","draft","next_steps","procedure"].includes(intent))throw new Error("A valid case, session and Copilot action are required.");
      const [activeSession,assignedCase]=await Promise.all([
        db("support_agent_sessions?id=eq."+session+"&agent_user_id=eq."+agent.id+"&session_status=eq.online&select=id&limit=1"),
        db("support_conversations?id=eq."+caseId+"&assigned_agent=eq."+agent.id+"&status=neq.closed&select=id&limit=1")
      ]);
      if(!activeSession?.length)throw new Error("Your support session has ended. Sign in again.");
      if(!assignedCase?.length)throw new Error("You must be assigned to this active case to record Copilot activity.");
      await db("support_agent_activity","POST",[{session_id:session,agent_user_id:agent.id,agent_email:agent.email,section_key:"customer-cases",event_type:"ai_copilot_"+intent,metadata:{case_id:caseId,model:"@cf/zai-org/glm-4.7-flash",draft_only:true}}]);
      return json(200,{success:true},origin);
    }
    if(action==="profile_get"){
      const rows=await db(`support_agents?user_id=eq.${agent.id}&is_active=eq.true&select=display_name,support_role&limit=1`);
      if(!rows?.length)throw new Error("Your support profile is not active.");
      return json(200,{success:true,profile:{display_name:rows[0].display_name||agent.profile.full_name||agent.email,role:rows[0].support_role,avatar_url:await agentAvatarUrl(agent.id)}},origin);
    }
    if(action==="profile_upload"){
      const mime=String(input?.mimeType||""),base64=String(input?.base64||"");
      if(mime!=="image/jpeg"||!base64||base64.length>Math.ceil(2*1024*1024*4/3)+8)throw new Error("Upload a resized JPEG profile photo smaller than 2 MB.");
      const binary=atob(base64.replace(/^data:[^,]+,/,""));const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
      if(!validJpeg(bytes)||bytes.length>2*1024*1024)throw new Error("The profile photo must be a valid JPEG smaller than 2 MB.");
      const objectPath=`agents/${agent.id}.jpg`;
      await storageUpload(objectPath,"image/jpeg",bytes,"support-agent-photos");
      return json(200,{success:true,avatar_url:await agentAvatarUrl(agent.id)},origin);
    }
    if(action==="profile_remove"){
      await storageDelete(`agents/${agent.id}.jpg`,"support-agent-photos");
      return json(200,{success:true,avatar_url:null},origin);
    }
    if(action==="agent_case_avatars"){
      const caseId=String(input?.conversationId||"");if(!uuid(caseId))throw new Error("Choose a valid support conversation.");
      const ownedCase=await db(`support_conversations?id=eq.${caseId}&assigned_agent=eq.${agent.id}&select=id&limit=1`);
      if(!ownedCase?.length)throw new Error("You must be assigned to this support conversation before viewing participant photos.");
      const messages=await db(`support_messages?conversation_id=eq.${caseId}&sender_user_id=not.is.null&select=sender_user_id,sender_type`);
      const ids=[...new Set((messages||[]).map((m:any)=>m.sender_user_id).filter((id:string)=>uuid(id)))];
      if(!ids.length)return json(200,{success:true,avatars:{}},origin);
      const list=ids.join(",");
      const [profiles,staff]=await Promise.all([
        db(`user_profiles?id=in.(${list})&select=id,full_name,role,account_status`),
        db(`support_agents?user_id=in.(${list})&is_active=eq.true&select=user_id,display_name,support_role`)
      ]);
      const staffById=new Map<string,any>((staff||[]).map((x:any)=>[String(x.user_id),x] as [string,any]));
      const avatars:Record<string,unknown>={};
      for(const p of profiles||[]){
        if(p.account_status!=="active")continue;
        const staffProfile=staffById.get(p.id);
        let bucket="",path="";
        if(staffProfile){bucket="support-agent-photos";path=`agents/${p.id}.jpg`;}
        else if(p.role==="customer"){bucket="customer-photos";path=p.id+".jpg";}
        else if(p.role==="driver"){bucket="driver-profile-photos";path=p.id+".jpg";}
        if(!bucket)continue;
        let url=null;try{url=await signedUrl(path,bucket,900);}catch{}
        avatars[p.id]={url,name:staffProfile?.display_name||p.full_name||"SwiftHaul user",role:staffProfile?(staffProfile.support_role==="support_admin"?"Support Administrator":"Support Agent"):(p.role==="customer"?"Customer":"Driver")};
      }
      return json(200,{success:true,avatars},origin);
    }
    if(action==="session_start"){
      const rows=await db("support_agent_sessions","POST",[{
        agent_user_id:agent.id,agent_email:agent.email,display_name:agent.access.display_name||agent.profile.full_name||null,
        session_status:"online",last_seen_at:new Date().toISOString(),active_section:"inbox",device_label:String(input?.deviceLabel||"web").slice(0,80)
      }]);
      const session=rows?.[0];if(!session?.id)throw new Error("Could not start the support session.");
      await db("support_agent_activity","POST",[{session_id:session.id,agent_user_id:agent.id,agent_email:agent.email,section_key:"inbox",event_type:"login"}]);
      await adminsNotify("agent_login","Support agent signed in",agent.email+" signed in to the Human Support Workspace.",session.id);
      return json(200,{success:true,session,agent:{email:agent.email,name:agent.access.display_name||agent.profile.full_name||agent.email,role:agent.access.support_role}},origin);
    }
    if(action==="session_heartbeat"){
      if(!uuid(input?.sessionId))throw new Error("Support session not found.");
      const section=String(input?.section||"inbox").slice(0,80);
      const existing=await db(`support_agent_sessions?id=eq.${input.sessionId}&agent_user_id=eq.${agent.id}&session_status=eq.online&select=id,active_section&limit=1`);
      if(!existing?.length)throw new Error("Your support session has ended. Sign in again.");
      await db(`support_agent_sessions?id=eq.${input.sessionId}&agent_user_id=eq.${agent.id}`,"PATCH",{last_seen_at:new Date().toISOString(),active_section:section});
      if(existing[0].active_section!==section)await db("support_agent_activity","POST",[{session_id:input.sessionId,agent_user_id:agent.id,agent_email:agent.email,section_key:section,event_type:"section_view"}]);
      return json(200,{success:true},origin);
    }
    if(action==="session_end"){
      if(!uuid(input?.sessionId))return json(200,{success:true},origin);
      const rows=await db(`support_agent_sessions?id=eq.${input.sessionId}&agent_user_id=eq.${agent.id}&session_status=eq.online&select=id,active_section&limit=1`);
      if(rows?.length){
        await db(`support_agent_sessions?id=eq.${input.sessionId}&agent_user_id=eq.${agent.id}`,"PATCH",{session_status:"offline",logout_at:new Date().toISOString(),last_seen_at:new Date().toISOString()});
        await db("support_agent_activity","POST",[{session_id:input.sessionId,agent_user_id:agent.id,agent_email:agent.email,section_key:rows[0].active_section||"inbox",event_type:"logout"}]);
        await adminsNotify("agent_logout","Support agent signed out",agent.email+" signed out of the Human Support Workspace.",input.sessionId);
      }
      return json(200,{success:true},origin);
    }
    if(action==="agent_presence"){
      const [online,messages,requests,notifications]=await Promise.all([
        db("support_agent_sessions?session_status=eq.online&last_seen_at=gte."+encodeURIComponent(new Date(Date.now()-90000).toISOString())+"&select=agent_email,display_name,last_seen_at,active_section&order=last_seen_at.desc&limit=100"),
        db(`support_internal_messages?or=(sender_user_id.eq.${agent.id},recipient_user_id.eq.${agent.id},recipient_user_id.is.null)&select=id,sender_user_id,sender_email,sender_role,recipient_user_id,case_id,body,read_at,created_at&order=created_at.desc&limit=50`),
        db(`support_access_requests?requested_by=eq.${agent.id}&select=id,request_type,reference_value,reason,status,admin_note,approved_data,created_at,reviewed_at&order=created_at.desc&limit=30`),
        db(`support_workspace_notifications?recipient_user_id=eq.${agent.id}&select=*&order=created_at.desc&limit=30`)
      ]);
      return json(200,{success:true,online:await addAgentAvatars(online||[]),messages:messages||[],requests:requests||[],notifications:notifications||[]},origin);
    }
    if(action==="agent_message_send"){
      const body=String(input?.body||"").trim();if(!body||body.length>4000)throw new Error("Enter a message of up to 4,000 characters.");
      await db("support_internal_messages","POST",[{sender_user_id:agent.id,sender_email:agent.email,sender_role:agent.access.support_role,recipient_user_id:uuid(input?.recipientUserId)?input.recipientUserId:null,case_id:uuid(input?.caseId)?input.caseId:null,body}]);
      if(uuid(input?.sessionId))await db("support_agent_activity","POST",[{session_id:input.sessionId,agent_user_id:agent.id,agent_email:agent.email,section_key:"team-messages",event_type:"message_sent",metadata:{case_id:uuid(input?.caseId)?input.caseId:null}}]);
      if(uuid(input?.recipientUserId))await notify(input.recipientUserId,"agent_message","Message from support agent",body.slice(0,180),undefined,uuid(input?.caseId)?input.caseId:undefined);
      else await adminsNotify("agent_message","Support agent needs Company Admin",agent.email+": "+body.slice(0,150),undefined);
      return json(200,{success:true},origin);
    }
    if(action==="agent_access_request"){
      const requestType=String(input?.requestType||"");const reference=String(input?.referenceValue||"").trim();const reason=String(input?.reason||"").trim();
      if(!["booking_lookup","payment_lookup","driver_ledger_lookup","cash_reconciliation_lookup","customer_account_lookup","other"].includes(requestType)||!reference||reference.length>160||reason.length<8||reason.length>1200)throw new Error("Choose a request type, provide its reference and explain why the information is needed.");
      const rows=await db("support_access_requests","POST",[{requested_by:agent.id,requester_email:agent.email,request_type:requestType,case_id:uuid(input?.caseId)?input.caseId:null,reference_value:reference,reason}]);
      const row=rows?.[0];await db("support_agent_activity","POST",[{session_id:uuid(input?.sessionId)?input.sessionId:null,agent_user_id:agent.id,agent_email:agent.email,section_key:"admin-assistance",event_type:"access_request",metadata:{request_type:requestType,reference_value:reference}}].filter((x:any)=>x.session_id));
      await adminsNotify("access_request","Support agent requested administrator assistance",agent.email+" requested "+requestType+" for "+reference+".",row?.id);
      return json(200,{success:true,request:row},origin);
    }
    if(action==="agent_attachment_upload"){
      const name=safeFileName(String(input?.fileName||"attachment"));const mime=String(input?.mimeType||"application/octet-stream");const base64=String(input?.base64||"");
      if(!ALLOWED_MIME.has(mime))throw new Error("This file type is not allowed. Upload PDF, image, Word, Excel or text files.");
      if(!base64||base64.length>Math.ceil(MAX_FILE_BYTES*4/3)+8)throw new Error("Choose a file smaller than 10 MB.");
      const binary=atob(base64.replace(/^data:[^,]+,/,""));const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
      if(!bytes.length||bytes.length>MAX_FILE_BYTES)throw new Error("Choose a file smaller than 10 MB.");
      const caseId=uuid(input?.caseId)?input.caseId:null;const waybill=String(input?.waybill||"").trim().slice(0,100)||null;
      if(caseId){const c=await db(`support_conversations?id=eq.${caseId}&select=id&limit=1`);if(!c?.length)throw new Error("The selected support case does not exist.");}
      const objectPath=`agents/${agent.id}/${crypto.randomUUID()}-${name}`;
      await storageUpload(objectPath,mime,bytes);
      const rows=await db("support_case_attachments","POST",[{uploaded_by:agent.id,uploader_email:agent.email,case_id:caseId,waybill,bucket_id:BUCKET,object_path:objectPath,file_name:name,mime_type:mime,size_bytes:bytes.length}]);
      if(uuid(input?.sessionId))await db("support_agent_activity","POST",[{session_id:input.sessionId,agent_user_id:agent.id,agent_email:agent.email,section_key:"case-files",event_type:"attachment_upload",metadata:{attachment_id:rows?.[0]?.id||null,waybill}}]);
      await adminsNotify("attachment_uploaded","Support evidence uploaded",agent.email+" uploaded "+name+(waybill?" for "+waybill:"")+"." ,rows?.[0]?.id);
      return json(200,{success:true,attachment:rows?.[0]},origin);
    }
    if(action==="agent_attachment_list"){
      const caseId=uuid(input?.caseId)?input.caseId:"";const waybill=String(input?.waybill||"").trim();
      if(!caseId&&!waybill)throw new Error("Choose a case or waybill to list attachments.");
      const filter=caseId?`case_id=eq.${caseId}`:`waybill=eq.${encodeURIComponent(waybill)}`;
      const rows=await db(`support_case_attachments?${filter}&select=id,uploader_email,file_name,mime_type,size_bytes,created_at,object_path&order=created_at.desc&limit=50`);
      return json(200,{success:true,attachments:rows||[]},origin);
    }
    if(action==="agent_attachment_link"){
      if(!uuid(input?.attachmentId))throw new Error("Attachment not found.");
      const rows=await db(`support_case_attachments?id=eq.${input.attachmentId}&select=*&limit=1`);
      if(!rows?.length)throw new Error("Attachment not found.");
      return json(200,{success:true,url:await signedUrl(rows[0].object_path),fileName:rows[0].file_name},origin);
    }
    if(action==="agent_mark_notification"){
      if(!uuid(input?.notificationId))throw new Error("Notification not found.");
      await db(`support_workspace_notifications?id=eq.${input.notificationId}&recipient_user_id=eq.${agent.id}`,"PATCH",{read_at:new Date().toISOString()});
      return json(200,{success:true},origin);
    }
    if(action==="agent_activity"){
      const sessionId=String(input?.sessionId||"");const section=String(input?.section||"workspace").slice(0,80);
      if(!uuid(sessionId))throw new Error("Session not found.");
      await db("support_agent_activity","POST",[{session_id:sessionId,agent_user_id:agent.id,agent_email:agent.email,section_key:section,event_type:String(input?.eventType||"section_view")==="case_open"?"case_open":"section_view",metadata:{case_id:uuid(input?.caseId)?input.caseId:null}}]);
      return json(200,{success:true},origin);
    }
    return json(400,{success:false,message:"Unknown support workspace action."},origin);
  }catch(error){
    const message=error instanceof Error?error.message:"Support workspace request failed.";
    const status=message.includes("Only an active Company Admin")?403:message.includes("sign in")||message.includes("authorised")||message.includes("not authorised")?401:400;
    console.error("support-workspace",message);
    return json(status,{success:false,message},origin);
  }
});