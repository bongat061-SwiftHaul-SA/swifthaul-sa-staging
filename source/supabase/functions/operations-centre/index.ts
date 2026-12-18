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
  "push_critical","push_attention","push_info",
  "automation_driver_eligibility","automation_cargo_validation",
  "automation_dispatch_offers","automation_cash_reconciliation",
  "automation_delivery_payouts","automation_support_triage",
  "automation_daily_digest",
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
  const token=(req.headers.get("Authorization")||"").match(/^Bearer\\s+(.+)$/i)?.[1];
  if(!token) return reply(401,{error:"missing_bearer_token"});
  let body:Record<string,any>;
  try{body=await req.json();}catch{return reply(400,{error:"invalid_json"});}
  const internal=token===service;
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  let userId="";
  if(!internal){
    const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await auth.auth.getUser(token);
    if(error||!data.user)return reply(401,{error:"invalid_or_expired_session"});
    userId=data.user.id;
    const {data:profile,error:profileError}=await db.from("user_profiles")
      .select("role,account_status").eq("id",userId).maybeSingle();
    if(profileError||!profile||profile.account_status!=="active"||
      !["admin","company_admin"].includes(profile.role))
      return reply(403,{error:"company_admin_required"});
  }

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
    }).select("id,event_key,category,severity,status,source,title,message,related_waybill,created_at").maybeSingle();
    if(insertError&&insertError.code!=="23505")return reply(500,{error:"event_record_failed"});
    const {data:event,error:eventError}=await db.from("admin_operations_events")
      .select("id,event_key,category,severity,status,source,title,message,related_waybill,created_at")
      .eq("event_key",eventKey).single();
    if(eventError||!event)return reply(500,{error:"event_lookup_failed"});
    let pushSent=0;
    if(inserted&&(severity==="critical"||severity==="attention"||severity==="info")){
      const pushKey=severity==="critical"?"push_critical":severity==="attention"?"push_attention":"push_info";
      const {data:pref}=await db.from("admin_automation_settings").select("enabled")
        .eq("setting_key",pushKey).maybeSingle();
      if(pref?.enabled){
        const {data:admins}=await db.from("user_profiles").select("id")
          .in("role",["admin","company_admin"]).eq("account_status","active");
        for(const admin of admins||[]){
          try{
            const response=await fetch(url+"/functions/v1/push-notifications",{
              method:"POST",
              headers:{"Authorization":"Bearer "+service,"apikey":service,"Content-Type":"application/json"},
              body:JSON.stringify({action:"send",user_id:admin.id,title:"SwiftHaul · "+title,body:message,
                url:"./index.html?page=automation",tag:"ops-"+event.id})
            });
            if(response.ok){const result=await response.json();pushSent+=Number(result.sent||0);}
          }catch(error){console.error("Admin push delivery failed",String(error).slice(0,160));}
        }
      }
    }
    return reply(200,{success:true,event,created:Boolean(inserted),push_sent:pushSent});
  }

  if(internal)return reply(403,{error:"admin_session_required"});

  if(body.action==="list"){
    const status=clean(body.status,20), category=clean(body.category,30);
    let query=db.from("admin_operations_events")
      .select("id,event_key,category,severity,status,source,title,message,related_waybill,created_at,acknowledged_at,resolved_at")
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
