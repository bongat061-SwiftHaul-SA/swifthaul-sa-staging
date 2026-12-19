import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status:number, body:Record<string,unknown>) =>
  new Response(JSON.stringify(body), { status, headers });
const settingKeys = new Set([
  "push_critical","push_attention","push_info","automation_daily_digest","automation_weekly_digest",
]);
const categories = new Set(["driver","cargo","dispatch","payments","support","system"]);
const severities = new Set(["critical","attention","info"]);
const clean = (value:unknown,max=180) => typeof value === "string" ? value.trim().slice(0,max) : "";

Deno.serve(async (req:Request) => {
  if (req.method === "OPTIONS") return new Response("ok",{headers});
  if (req.method !== "POST") return reply(405,{error:"method_not_allowed"});
  const url=Deno.env.get("SUPABASE_URL"), anon=Deno.env.get("SUPABASE_ANON_KEY");
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service) return reply(500,{error:"server_configuration_error"});
  const token=(req.headers.get("Authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1]||"";
  let body:Record<string,any>;
  try{body=await req.json();}catch{return reply(400,{error:"invalid_json"});}
  const signedPush=body.action==="dispatch_event_push";
  if(!token&&!signedPush)return reply(401,{error:"missing_bearer_token"});
  const internal=token===service;
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});

  if(signedPush){
    const eventId=clean(body.event_id,60);
    const signature=clean(req.headers.get("x-swifthaul-signature"),128);
    if(!/^[0-9a-f-]{36}$/i.test(eventId)||!signature)return reply(400,{error:"invalid_signed_event"});
    const verifier=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:verified,error:verifyError}=await verifier.rpc("verify_swifthaul_ops_event_signature",{
      p_event_id:eventId,p_signature:signature
    });
    if(verifyError||verified!==true)return reply(401,{error:"invalid_internal_signature"});
    const now=new Date().toISOString();
    const {data:event,error:claimError}=await db.from("admin_operations_events")
      .update({push_status:"processing",push_last_attempt_at:now,push_last_error:null})
      .eq("id",eventId).eq("push_status","queued")
      .select("id,severity,title,message,push_status").maybeSingle();
    if(claimError)return reply(500,{error:"event_push_claim_failed"});
    if(!event)return reply(200,{success:true,skipped:true,reason:"already_claimed_or_dispatched"});
    const prefKey=event.severity==="critical"?"push_critical":event.severity==="attention"?"push_attention":"push_info";
    const {data:preference}=await db.from("admin_automation_settings").select("enabled")
      .eq("setting_key",prefKey).maybeSingle();
    if(!preference?.enabled){
      await db.from("admin_operations_events").update({push_status:"skipped",push_last_error:null,updated_at:now}).eq("id",eventId);
      return reply(200,{success:true,skipped:true,reason:"push_preference_disabled"});
    }
    const {data:admins,error:adminError}=await db.from("user_profiles").select("id")
      .in("role",["admin","company_admin"]).eq("account_status","active");
    if(adminError)return reply(500,{error:"admin_recipient_lookup_failed"});
    let sent=0,failed=0;
    for(const admin of admins||[]){
      try{
        const response=await fetch(url+"/functions/v1/push-notifications",{
          method:"POST",
          headers:{"Authorization":"Bearer "+service,"apikey":service,"Content-Type":"application/json"},
          body:JSON.stringify({action:"send",user_id:admin.id,title:"SwiftHaul · "+event.title,body:event.message,
            url:"./index.html?page=automation",tag:"ops-"+event.id})
        });
        if(response.ok){const result=await response.json();sent+=Number(result.sent||0);if(!Number(result.sent||0))failed++;}
        else failed++;
      }catch(error){failed++;console.error("Admin push delivery failed",String(error).slice(0,160));}
    }
    const finalStatus=sent>0?"sent":"failed";
    await db.from("admin_operations_events").update({
      push_status:finalStatus,push_sent_at:sent>0?new Date().toISOString():null,
      push_last_error:sent>0?null:(failed?"No active Admin push subscription accepted the event":"No active Company Admin accounts found"),
      updated_at:new Date().toISOString()
    }).eq("id",eventId);
    return reply(200,{success:true,push_status:finalStatus,sent,failed});
  }

  if(!internal){
    const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await auth.auth.getUser(token);
    if(error||!data.user)return reply(401,{error:"invalid_or_expired_session"});
    const userId=data.user.id;
    const {data:profile,error:profileError}=await db.from("user_profiles")
      .select("role,account_status").eq("id",userId).maybeSingle();
    if(profileError||!profile||profile.account_status!=="active"||
      !["admin","company_admin"].includes(profile.role))
      return reply(403,{error:"company_admin_required"});
    body.__actor=userId;
  }
  const userId=internal?"":String(body.__actor||"");

  if(body.action==="record_event"){
    if(!internal)return reply(403,{error:"trusted_backend_call_required"});
    const eventKey=clean(body.event_key,180), category=clean(body.category,30);
    const severity=clean(body.severity,20), source=clean(body.source,80);
    const title=clean(body.title,140), message=clean(body.message,1000);
    const waybill=clean(body.related_waybill,100);
    if(eventKey.length<6||!categories.has(category)||!severities.has(severity)||
      source.length<2||title.length<2||message.length<2)
      return reply(400,{error:"invalid_event_payload"});
    const payload=body.payload&&typeof body.payload==="object"&&!Array.isArray(body.payload)?body.payload:{};
    const {data:inserted,error:insertError}=await db.from("admin_operations_events").insert({
      event_key:eventKey,category,severity,source,title,message,
      related_waybill:waybill||null,payload
    }).select("id,event_key,category,severity,status,source,title,message,related_waybill,created_at,push_status").maybeSingle();
    if(insertError&&insertError.code!=="23505")return reply(500,{error:"event_record_failed"});
    const {data:event,error:eventError}=await db.from("admin_operations_events")
      .select("id,event_key,category,severity,status,source,title,message,related_waybill,created_at,push_status")
      .eq("event_key",eventKey).single();
    if(eventError||!event)return reply(500,{error:"event_lookup_failed"});
    return reply(200,{success:true,event,created:Boolean(inserted)});
  }
  if(internal)return reply(403,{error:"admin_session_required"});

  if(body.action==="list"){
    const status=clean(body.status,20), category=clean(body.category,30);
    let query=db.from("admin_operations_events")
      .select("id,event_key,category,severity,status,source,title,message,related_waybill,created_at,acknowledged_at,resolved_at,push_status,push_sent_at,push_last_error")
      .order("created_at",{ascending:false}).limit(100);
    if(["new","acknowledged","resolved"].includes(status))query=query.eq("status",status);
    if(categories.has(category))query=query.eq("category",category);
    const {data,error}=await query;
    if(error)return reply(500,{error:"operations_events_unavailable"});
    return reply(200,{success:true,events:data||[]});
  }

  if(body.action==="get_settings"){
    const {data,error}=await db.from("admin_automation_settings")
      .select("setting_key,enabled,label,description,updated_at").order("setting_key");
    if(error)return reply(500,{error:"automation_settings_unavailable"});
    return reply(200,{success:true,settings:data||[]});
  }

  if(body.action==="set_setting"){
    const key=clean(body.setting_key,80);
    if(!settingKeys.has(key)||typeof body.enabled!=="boolean")
      return reply(400,{error:"invalid_setting"});
    const {data,error}=await db.from("admin_automation_settings")
      .update({enabled:body.enabled,updated_at:new Date().toISOString(),updated_by:userId})
      .eq("setting_key",key).select("setting_key,enabled,label,description").single();
    if(error||!data)return reply(500,{error:"setting_update_failed"});
    return reply(200,{success:true,setting:data});
  }

  if(body.action==="acknowledge"||body.action==="resolve"){
    const id=clean(body.id,60);
    if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"invalid_event_id"});
    const now=new Date().toISOString();
    const update=body.action==="resolve"
      ?{status:"resolved",resolved_at:now,resolved_by:userId,updated_at:now}
      :{status:"acknowledged",acknowledged_at:now,acknowledged_by:userId,updated_at:now};
    const {data,error}=await db.from("admin_operations_events").update(update)
      .eq("id",id).neq("status","resolved")
      .select("id,status,acknowledged_at,resolved_at").maybeSingle();
    if(error)return reply(500,{error:"event_update_failed"});
    if(!data)return reply(404,{error:"event_not_found_or_already_resolved"});
    return reply(200,{success:true,event:data});
  }

  return reply(400,{error:"unknown_action"});
});
