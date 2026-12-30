import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { corsHeaders as sdkCorsHeaders } from "npm:@supabase/supabase-js@2.105.0/cors";
import webpush from "npm:web-push@3.6.7";

const cors={...sdkCorsHeaders,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:cors});
const APP_IDS=new Set(["za.co.swifthaul.customer","za.co.swifthaul.driver","za.co.swifthaul.company"]);
const safeEndpoint=(value:unknown)=>{
  if(typeof value!=="string"||value.length>3000)return null;
  try{const u=new URL(value);if(u.protocol!=="https:")return null;const h=u.hostname.toLowerCase();return h==="fcm.googleapis.com"||h.endsWith(".fcm.googleapis.com")||h==="updates.push.services.mozilla.com"||h.endsWith(".push.apple.com")||h.endsWith(".notify.windows.com")?u.toString():null;}catch{return null;}
};
const b64url=(value:string|Uint8Array)=>{
  const bytes=typeof value==="string"?new TextEncoder().encode(value):value;
  let binary="";for(const b of bytes)binary+=String.fromCharCode(b);
  return btoa(binary).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
};
function parseServiceAccount(raw:string){
  const docs:any[]=[];let start=-1,depth=0,quoted=false,escaped=false;
  for(let i=0;i<raw.length;i++){
    const ch=raw[i];
    if(start<0){if(/\s/.test(ch))continue;if(ch!=="{")throw new Error("fcm_service_account_invalid_json");start=i;depth=1;continue;}
    if(quoted){if(escaped)escaped=false;else if(ch==="\\")escaped=true;else if(ch==='"')quoted=false;continue;}
    if(ch==='"'){quoted=true;continue;}
    if(ch==="{")depth++;else if(ch==="}"){depth--;if(depth===0){try{docs.push(JSON.parse(raw.slice(start,i+1)));}catch{throw new Error("fcm_service_account_invalid_json");}start=-1;}}
  }
  if(start>=0||quoted||depth!==0||!docs.length)throw new Error("fcm_service_account_invalid_json");
  const first=docs[0];
  if(docs.some(doc=>doc.project_id!==first.project_id||doc.client_email!==first.client_email||doc.private_key!==first.private_key))throw new Error("fcm_service_account_conflicting_documents");
  return first;
}
let cachedAccessToken="",cachedAccessTokenExpiry=0;
async function fcmAccessToken(){
  const now=Math.floor(Date.now()/1000);
  if(cachedAccessToken&&cachedAccessTokenExpiry>now+60)return cachedAccessToken;
  const raw=Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if(!raw)throw new Error("fcm_service_account_not_configured");
  let sa:any;try{sa=parseServiceAccount(raw);}catch{throw new Error("fcm_service_account_invalid_json");}
  if(!sa.client_email||!sa.private_key||!sa.project_id)throw new Error("fcm_service_account_missing_fields");
  const pem=String(sa.private_key).replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
  const der=Uint8Array.from(atob(pem),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("pkcs8",der,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const header=b64url(JSON.stringify({alg:"RS256",typ:"JWT"}));
  const claims=b64url(JSON.stringify({iss:sa.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600}));
  const unsigned=header+"."+claims;
  const signature=new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned)));
  const assertion=unsigned+"."+b64url(signature);
  const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});
  const tokenBody=await response.json();
  if(!response.ok||!tokenBody.access_token)throw new Error("fcm_oauth_token_failed");
  cachedAccessToken=String(tokenBody.access_token);cachedAccessTokenExpiry=now+Number(tokenBody.expires_in||3600);
  return cachedAccessToken;
}
async function sendFcmToken(token:string,payload:{title:string;body:string;url:string;tag?:string;type?:string;category?:string},appId:string){
  const raw=Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if(!raw)throw new Error("fcm_service_account_not_configured");
  const sa=parseServiceAccount(raw),access=await fcmAccessToken();
  const response=await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,{
    method:"POST",headers:{Authorization:`Bearer ${access}`,"Content-Type":"application/json"},
    body:JSON.stringify({message:{token,notification:{title:payload.title,body:payload.body},data:{url:payload.url,tag:payload.tag||"swifthaul-update",app_id:appId,type:payload.type||"",category:payload.category||""},android:{priority:"HIGH"}}})
  });
  const result=await response.json().catch(()=>({}));
  return {ok:response.ok,status:response.status,result};
}
const safeTarget=(value:unknown)=>{
  const requested=String(value||"./"),path=requested.split(/[?#]/)[0];
  return (requested.startsWith("./")||(requested.startsWith("/")&&!requested.startsWith("//")))&&!path.split("/").includes("..")?requested:"./";
};

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service)return reply(500,{error:"server_configuration_error"});
  const bearer=(req.headers.get("Authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1];
  if(!bearer)return reply(401,{error:"missing_bearer_token"});
  let body:Record<string,any>;try{body=await req.json();}catch{return reply(400,{error:"invalid_json"});}
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const internal=bearer===service;
  if(body.action==="send"){
    if(!internal)return reply(403,{error:"trusted_backend_call_required"});
    const userId=String(body.user_id||"");
    if(!/^[0-9a-f-]{36}$/i.test(userId))return reply(400,{error:"invalid_user_id"});
    const title=String(body.title||"SwiftHaul SA").slice(0,100),message=String(body.body||"").slice(0,300),target=safeTarget(body.url),pushType=String(body.type||"").slice(0,50),pushCategory=String(body.category||"").slice(0,30);
    if(!message)return reply(400,{error:"notification_body_required"});
    // Mirror outgoing push alerts into the signed-in user's persistent in-app inbox.
    try {
      const {data:profile}=await admin.from("user_profiles").select("role").eq("id",userId).maybeSingle();
      const appId=profile?.role==="driver"?"za.co.swifthaul.driver"
        :profile?.role==="customer"?"za.co.swifthaul.customer"
        :["admin","company_admin","dispatcher"].includes(String(profile?.role||""))?"za.co.swifthaul.company":null;
      if(appId) {
        const signal=(title+" "+message+" "+String(body.tag||"")).toLowerCase();
        const inferredCategory=/payment|payout|earning|refund|settlement/.test(signal)?"payments"
          :/dispatch|offer|assigned|assignment|route/.test(signal)?"dispatch"
          :/pickup|drop.?off|delivery|tracking|delivered|collected/.test(signal)?"delivery"
          :/booking|booked|waybill/.test(signal)?"booking"
          :/verification|document|prdp|licence|license|application/.test(signal)?"verification"
          :/account|password|sign.?in|security/.test(signal)?"account"
          :/operation|system|service/.test(signal)?"operations":/whatsapp|support|message/.test(signal)?"support":"system";
        const category=["booking","dispatch","delivery","payments","account","verification","operations","support","system"].includes(String(body.category||""))
          ?String(body.category):inferredCategory;
        const {error:inboxError}=await admin.from("user_notifications").insert({
          user_id:userId,app_id:appId,category,title,message,deep_link:target,
          metadata:{source:"push",tag:String(body.tag||"swifthaul-update").slice(0,80),type:pushType}
        });
        if(inboxError)console.error("Persistent inbox insert failed",inboxError.message);
      }
    } catch(error) { console.error("Persistent inbox mirror failed",String(error).slice(0,180)); }
    let webSent=0,webFailed=0,webRemoved=0,fcmSent=0,fcmFailed=0,fcmRemoved=0;
    const {data:config}=await admin.rpc("get_swifthaul_vapid_config");
    if(config?.public_key&&config?.private_key){
      webpush.setVapidDetails("mailto:notifications@swifthaul-sa.co.za",config.public_key,config.private_key);
      const {data:subs,error}=await admin.from("web_push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id",userId);
      if(error)return reply(500,{error:"push_subscription_lookup_failed"});
      for(const sub of subs||[]){try{await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},JSON.stringify({title,body:message,url:target,tag:String(body.tag||"swifthaul-update").slice(0,80),type:pushType,category:pushCategory}),{TTL:3600});webSent++;}catch(error){const status=Number((error as any)?.statusCode||0);if(status===404||status===410){await admin.from("web_push_subscriptions").delete().eq("id",sub.id);webRemoved++;}else{webFailed++;console.error("Web push delivery failed",status,String(error).slice(0,180));}}}
    }
    const {data:tokens,error:tokenError}=await admin.from("fcm_device_tokens").select("id,token,app_id").eq("user_id",userId);
    if(tokenError)return reply(500,{error:"fcm_token_lookup_failed"});
    if((tokens||[]).length&&Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON")){
      for(const row of tokens||[]){try{const sent=await sendFcmToken(row.token,{title,body:message,url:target,tag:String(body.tag||"swifthaul-update"),type:pushType,category:pushCategory},row.app_id);if(sent.ok)fcmSent++;else if(sent.status===404||JSON.stringify(sent.result).includes("UNREGISTERED")){await admin.from("fcm_device_tokens").delete().eq("id",row.id);fcmRemoved++;}else{fcmFailed++;console.error("FCM delivery failed",sent.status);}}catch(error){fcmFailed++;console.error("FCM send failed",String(error).slice(0,180));}}
    }
    return reply(200,{success:true,sent:webSent+fcmSent,failed:webFailed+fcmFailed,removed:webRemoved+fcmRemoved,web:{sent:webSent,removed:webRemoved,failed:webFailed},fcm:{sent:fcmSent,removed:fcmRemoved,failed:fcmFailed}});
  }
  const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authData,error:authError}=await auth.auth.getUser(bearer);
  if(authError||!authData.user)return reply(401,{error:"invalid_or_expired_session"});
  const userId=authData.user.id;
  if(body.action==="register"){
    const appId=String(body.app_id||""),deviceToken=String(body.token||"");
    if(!APP_IDS.has(appId)||deviceToken.length<20||deviceToken.length>4096)return reply(400,{error:"invalid_fcm_registration"});
    const {data:profile,error:profileError}=await admin.from("user_profiles").select("role").eq("id",userId).maybeSingle();
    if(profileError)return reply(500,{error:"profile_lookup_failed"});
    const role=String(profile?.role||"");
    const roleMatches=(appId==="za.co.swifthaul.customer"&&role==="customer")
      ||(appId==="za.co.swifthaul.driver"&&role==="driver")
      ||(appId==="za.co.swifthaul.company"&&["admin","company_admin","dispatcher"].includes(role));
    if(!roleMatches)return reply(403,{error:"app_role_mismatch"});
    // A token belongs to one signed-in account at a time on shared Android devices.
    const {error:ownershipError}=await admin.from("fcm_device_tokens").delete().eq("token",deviceToken).neq("user_id",userId);
    if(ownershipError)return reply(500,{error:"fcm_token_ownership_update_failed"});
    const {error}=await admin.from("fcm_device_tokens").upsert({user_id:userId,token:deviceToken,app_id:appId,platform:"android",user_agent:String(req.headers.get("user-agent")||"").slice(0,500),updated_at:new Date().toISOString(),last_seen_at:new Date().toISOString()},{onConflict:"token"});
    if(error){console.error("FCM token save failed",error.message);return reply(500,{error:"fcm_token_save_failed"});}
    return reply(200,{success:true,registered:true});
  }
  if(body.action==="unregister"){
    const appId=String(body.app_id||""),deviceToken=String(body.token||"");
    if(!APP_IDS.has(appId)||deviceToken.length<20||deviceToken.length>4096)return reply(400,{error:"invalid_fcm_registration"});
    const {error}=await admin.from("fcm_device_tokens").delete().eq("user_id",userId).eq("app_id",appId).eq("token",deviceToken);
    if(error)return reply(500,{error:"fcm_token_delete_failed"});
    return reply(200,{success:true,unregistered:true});
  }
  if(body.action==="test"&&body.app_id){
    const appId=String(body.app_id);
    if(!APP_IDS.has(appId))return reply(400,{error:"invalid_app_id"});
    if(!Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON"))return reply(503,{error:"fcm_service_account_not_configured"});
    const {data:tokens,error}=await admin.from("fcm_device_tokens").select("id,token").eq("user_id",userId).eq("app_id",appId);
    if(error)return reply(500,{error:"fcm_token_lookup_failed"});
    let sent=0,failed=0,removed=0;
    for(const row of tokens||[]){try{const result=await sendFcmToken(row.token,{title:"SwiftHaul alerts are working",body:"This Android app is ready to receive booking and delivery updates.",url:"./",tag:"swifthaul-test-alert"},appId);if(result.ok)sent++;else if(result.status===404||JSON.stringify(result.result).includes("UNREGISTERED")){await admin.from("fcm_device_tokens").delete().eq("id",row.id);removed++;}else failed++;}catch{failed++;}}
    return reply(200,{success:sent>0,sent,failed,removed});
  }
  const {data:config,error:configError}=await admin.rpc("get_swifthaul_vapid_config");
  if(configError||!config?.public_key)return reply(503,{error:"web_push_not_configured"});
  if(body.action==="public_key")return reply(200,{public_key:config.public_key});
  if(body.action==="subscribe"){
    const endpoint=safeEndpoint(body.subscription?.endpoint),p256dh=String(body.subscription?.keys?.p256dh||""),authKey=String(body.subscription?.keys?.auth||"");
    if(!endpoint||p256dh.length<20||p256dh.length>200||authKey.length<8||authKey.length>100)return reply(400,{error:"invalid_push_subscription"});
    const {error}=await admin.from("web_push_subscriptions").upsert({user_id:userId,endpoint,p256dh,auth:authKey,user_agent:String(req.headers.get("user-agent")||"").slice(0,500),updated_at:new Date().toISOString(),last_seen_at:new Date().toISOString()},{onConflict:"endpoint"});
    if(error)return reply(500,{error:"push_subscription_save_failed"});
    return reply(200,{success:true,subscribed:true});
  }
  if(body.action==="test"){
    if(!config.private_key)return reply(503,{error:"web_push_not_configured"});
    const {data:subs,error}=await admin.from("web_push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id",userId);
    if(error)return reply(500,{error:"push_subscription_lookup_failed"});
    const {data:profile}=await admin.from("user_profiles").select("role").eq("id",userId).maybeSingle();
    const testTarget=profile?.role==="driver"?"./index.html?page=deliveries":"./customer.html?page=activity";
    webpush.setVapidDetails("mailto:notifications@swifthaul-sa.co.za",config.public_key,config.private_key);
    let sent=0,removed=0,failed=0;
    for(const sub of subs||[]){try{await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},JSON.stringify({title:"SwiftHaul alerts are working",body:"This phone is ready to receive booking and delivery updates.",url:testTarget,tag:"swifthaul-test-alert"}),{TTL:300});sent++;}catch(error){const status=Number((error as any)?.statusCode||0);if(status===404||status===410){await admin.from("web_push_subscriptions").delete().eq("id",sub.id);removed++;}else{failed++;console.error("Web push test failed",status,String(error).slice(0,180));}}}
    return reply(200,{success:sent>0,sent,removed,failed});
  }
  if(body.action==="unsubscribe"){
    const endpoint=safeEndpoint(body.endpoint);if(!endpoint)return reply(400,{error:"invalid_push_endpoint"});
    const {error}=await admin.from("web_push_subscriptions").delete().eq("user_id",userId).eq("endpoint",endpoint);
    if(error)return reply(500,{error:"push_subscription_delete_failed"});
    return reply(200,{success:true,unsubscribed:true});
  }
  return reply(400,{error:"unknown_action"});
});
