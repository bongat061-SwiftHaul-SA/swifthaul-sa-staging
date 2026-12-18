import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(s:number,b:Record<string,unknown>)=>new Response(JSON.stringify(b),{status:s,headers});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!service)return reply(500,{error:"server_configuration_error"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const id=crypto.randomUUID(),now=new Date(),expires=new Date(now.getTime()+10*60*1000);
 const {error}=await admin.from("driver_signup_intents").insert({id,created_at:now.toISOString(),expires_at:expires.toISOString()});
 if(error)return reply(500,{error:"driver_signup_intent_unavailable"});
 return reply(200,{success:true,intent_id:id,expires_at:expires.toISOString()});
});