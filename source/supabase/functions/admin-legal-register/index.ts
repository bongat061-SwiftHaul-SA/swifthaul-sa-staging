import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { corsHeaders as sdkCorsHeaders } from "npm:@supabase/supabase-js@2.105.0/cors";
const headers={...sdkCorsHeaders,"Access-Control-Allow-Methods":"GET, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="GET")return reply(405,{error:"method_not_allowed"});
 const token=(req.headers.get("Authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return reply(401,{error:"missing_bearer_token"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return reply(500,{error:"server_configuration_error"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error}=await auth.auth.getUser(token);
 if(error||!user)return reply(401,{error:"invalid_or_expired_session"});
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:profile,error:profileError}=await db.from("user_profiles").select("role,account_status").eq("id",user.id).maybeSingle();
 if(profileError||profile?.role!=="admin"||profile?.account_status!=="active")return reply(403,{error:"active_admin_required"});
 const params=new URL(req.url).searchParams,limit=Math.min(200,Math.max(1,Number(params.get("limit")||100))),offset=Math.max(0,Number(params.get("offset")||0));
 const [{data:registerRows,error:registerError,count:registerCount},{data:rewardRows,error:rewardError,count:rewardCount}]=await Promise.all([
  db.from("legal_acceptance_register").select("id,party_type,user_id,reference_type,reference_id,document_type,terms_version,accepted_at,acceptance_method,source_table,created_at",{count:"exact"}).order("accepted_at",{ascending:false}).range(0,999),
  db.from("customer_dash_reward_terms_acceptances").select("id,user_id,action,terms_version,accepted_at",{count:"exact"}).order("accepted_at",{ascending:false}).range(0,999)
 ]);
 if(registerError||rewardError)return reply(500,{error:"legal_register_unavailable"});
 const rewards=(rewardRows||[]).map((row:any)=>({id:row.id,party_type:"customer",user_id:row.user_id,reference_type:"dash_reward",reference_id:null,document_type:"terms",terms_version:row.terms_version,accepted_at:row.accepted_at,acceptance_method:row.action||"checkbox",source_table:"customer_dash_reward_terms_acceptances",created_at:row.accepted_at}));
 const allRecords=[...(registerRows||[]),...rewards].sort((a:any,b:any)=>new Date(b.accepted_at).getTime()-new Date(a.accepted_at).getTime());
 const records=allRecords.slice(offset,offset+limit);
 return reply(200,{records,count:(registerCount||0)+(rewardCount||0),limit,offset});
});