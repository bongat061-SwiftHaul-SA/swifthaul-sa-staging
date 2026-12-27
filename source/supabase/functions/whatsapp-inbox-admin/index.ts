import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const headers={
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Content-Type":"application/json",
  "Cache-Control":"no-store"
};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers});
  if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service)return reply(500,{error:"server_configuration_error"});
  const token=(req.headers.get("Authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1];
  if(!token)return reply(401,{error:"missing_bearer_token"});
  const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authData,error:authError}=await auth.auth.getUser(token);
  if(authError||!authData.user)return reply(401,{error:"invalid_or_expired_session"});
  const {data:profile,error:profileError}=await admin.from("user_profiles")
    .select("role,account_status").eq("id",authData.user.id).maybeSingle();
  if(profileError||!profile||profile.account_status!=="active"||!["admin","company_admin"].includes(profile.role))
    return reply(403,{error:"company_admin_required"});
  const {data:messages,error}=await admin.from("whatsapp_inbound_messages")
    .select("id,sender_phone,sender_name,message_type,message_text,provider_timestamp,received_at")
    .order("received_at",{ascending:false}).limit(50);
  if(error)return reply(500,{error:"whatsapp_inbox_unavailable"});
  return reply(200,{success:true,messages:messages||[]});
});
