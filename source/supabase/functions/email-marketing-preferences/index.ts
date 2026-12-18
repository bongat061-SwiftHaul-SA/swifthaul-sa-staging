import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2.49.1";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(s:number,b:Record<string,unknown>)=>new Response(JSON.stringify(b),{status:s,headers});
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)))).map(x=>x.toString(16).padStart(2,"0")).join("");
const randomToken=()=>{const b=new Uint8Array(32);crypto.getRandomValues(b);return btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
const esc=(v:unknown)=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]||c));
async function unsubscribeToken(id:string,secret:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode("swifthaul-marketing-unsubscribe:"+id)));const encoded=btoa(String.fromCharCode(...sig)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");return id+"."+encoded;}
async function validUnsubscribeToken(value:string,secret:string){const [id,sig]=value.split(".");if(!id||!sig)return null;const expected=await unsubscribeToken(id,secret);return expected===value?id:null;}
async function sendEmail(to:string,subject:string,html:string){const key=Deno.env.get("RESEND_API_KEY");if(!key)throw new Error("email_provider_not_configured");const from=Deno.env.get("AUTH_EMAIL_FROM")||Deno.env.get("CUSTOMER_EMAIL_FROM")||"SwiftHaul SA <onboarding@resend.dev>";const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({from,to:[to],subject,html})});if(!r.ok)throw new Error("email_provider_"+r.status);}
function optOutLink(value:string){return "https://swifthaul-sa.co.za/public/email-preferences.html?action=unsubscribe&token="+encodeURIComponent(value);}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(!["GET","POST"].includes(req.method))return reply(405,{error:"method_not_allowed"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return reply(500,{error:"server_configuration_error"});
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const body=req.method==="POST"?await req.json().catch(()=>({})):Object.fromEntries(new URL(req.url).searchParams);
 const bearer=(req.headers.get("Authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1]||"";
 let user:any=null,profile:any=null;
 if(bearer){const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});const {data,error}=await auth.auth.getUser(bearer);if(error||!data.user)return reply(401,{error:"invalid_or_expired_session"});user=data.user;const {data:p}=await db.from("user_profiles").select("role,account_status").eq("id",user.id).maybeSingle();profile=p;}
 const action=String(body.action||"get");
 if(action==="get"){
  if(!user||!profile||profile.account_status!=="active"||!["customer","driver"].includes(profile.role))return reply(403,{error:"active_customer_or_driver_required"});
  const email=String(user.email||"").trim().toLowerCase();if(!email)return reply(400,{error:"account_email_unavailable"});
  let {data}=await db.from("email_marketing_preferences").select("id,email,party_type,status,subscribed,consent_source,consent_version,consent_text,consented_at,unsubscribed_at,updated_at").eq("user_id",user.id).maybeSingle();
  if(!data){const {data:byEmail}=await db.from("email_marketing_preferences").select("id,email,party_type,status,subscribed,consent_source,consent_version,consent_text,consented_at,unsubscribed_at,updated_at").eq("email",email).maybeSingle();data=byEmail;if(data?.id)await db.from("email_marketing_preferences").update({user_id:user.id,party_type:profile.role}).eq("id",data.id);}
  return reply(200,{success:true,preference:data||{email,party_type:profile.role,status:"unsubscribed",subscribed:false}});
 }
 if(action==="save"){
  if(!user||!profile||profile.account_status!=="active"||!["customer","driver"].includes(profile.role))return reply(403,{error:"active_customer_or_driver_required"});
  const email=String(user.email||"").trim().toLowerCase(),subscribe=body.subscribed===true;
  let {data:old}=await db.from("email_marketing_preferences").select("id,status,consented_at,consent_text,consent_source,consent_version").eq("user_id",user.id).maybeSingle();if(!old){const {data:byEmail}=await db.from("email_marketing_preferences").select("id,status,consented_at,consent_text,consent_source,consent_version").eq("email",email).maybeSingle();old=byEmail;}
  const now=new Date().toISOString(),row={user_id:user.id,email,party_type:profile.role,subscribed,status:subscribe?"subscribed":"unsubscribed",consent_source:subscribe?"account_settings":(old?.consent_source||"account_settings"),consent_version:subscribe?"marketing-v1":(old?.consent_version||null),consent_text:subscribe?"I agree to receive optional SwiftHaul promotional and marketing emails.":(old?.consent_text||null),consented_at:subscribe?now:(old?.consented_at||null),unsubscribed_at:subscribe?null:now,confirmation_token_hash:null,confirmation_expires_at:null,updated_at:now};
  const {data:saved,error}=old?.id?await db.from("email_marketing_preferences").update(row).eq("id",old.id).select("id,email,party_type,status,subscribed,consent_source,consent_version,consent_text,consented_at,unsubscribed_at,updated_at").single():await db.from("email_marketing_preferences").insert(row).select("id,email,party_type,status,subscribed,consent_source,consent_version,consent_text,consented_at,unsubscribed_at,updated_at").single();
  if(error||!saved)return reply(500,{error:"preference_save_failed"});
  await db.from("email_marketing_consent_events").insert({preference_id:saved.id,user_id:user.id,email,party_type:profile.role,event_type:subscribe?(old?.status==="unsubscribed"?"resubscribed":"subscribe_confirmed"):"unsubscribed",event_source:"account_settings",consent_version:subscribe?"marketing-v1":null,consent_text:subscribe?row.consent_text:null,actor_user_id:user.id});
  if(subscribe){const link=optOutLink(await unsubscribeToken(saved.id,service));try{await sendEmail(email,"SwiftHaul promotional email subscription confirmed","<p>You are subscribed to optional SwiftHaul promotional and marketing emails.</p><p><a href='"+esc(link)+"'>Unsubscribe from promotional emails</a></p><p>Essential booking, delivery, payment, security and account-service messages remain active.</p>");}catch(e){console.error("Marketing preference confirmation email failed",String(e));}}
  return reply(200,{success:true,preference:saved});
 }
 if(action==="public_subscribe"){
  const email=String(body.email||"").trim().toLowerCase(),party=["customer","driver"].includes(String(body.party_type))?String(body.party_type):"visitor";
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||body.consent!==true)return reply(400,{error:"valid_email_and_explicit_consent_required"});
  const {data:existing}=await db.from("email_marketing_preferences").select("id,user_id,party_type,status").eq("email",email).maybeSingle();
  if(existing?.status==="subscribed")return reply(200,{success:true,message:"This email address is already subscribed."});
  const {count:recent}=await db.from("email_marketing_consent_events").select("id",{count:"exact",head:true}).eq("email",email).eq("event_type","subscribe_requested").gte("occurred_at",new Date(Date.now()-60*60*1000).toISOString());
  if((recent||0)>=3)return reply(429,{error:"too_many_requests_try_again_later"});
  const raw=randomToken(),now=new Date().toISOString(),expires=new Date(Date.now()+24*60*60*1000).toISOString();
  const {data:saved,error}=await db.from("email_marketing_preferences").upsert({user_id:existing?.user_id||null,email,party_type:existing?.party_type||party,subscribed:false,status:"pending",consent_source:"landing_page",consent_version:"marketing-v1",consent_text:"I agree to receive optional SwiftHaul promotional and marketing emails.",confirmation_token_hash:await hash(raw),confirmation_expires_at:expires,updated_at:now},{onConflict:"email"}).select("id").single();
  if(error||!saved)return reply(500,{error:"subscription_request_failed"});
  await db.from("email_marketing_consent_events").insert({preference_id:saved.id,email,party_type:party,event_type:"subscribe_requested",event_source:"landing_page",consent_version:"marketing-v1",consent_text:"I agree to receive optional SwiftHaul promotional and marketing emails."});
  const link="https://swifthaul-sa.co.za/public/email-preferences.html?action=confirm&token="+encodeURIComponent(raw);
  try{await sendEmail(email,"Confirm your SwiftHaul email subscription","<p>Confirm that you want to receive optional SwiftHaul promotional and marketing emails.</p><p><a href='"+esc(link)+"'>Confirm subscription</a></p><p>This does not affect essential delivery, payment or account-service messages.</p>");}catch(e){return reply(503,{error:"confirmation_email_unavailable"});}
  return reply(200,{success:true,message:"Check your inbox to confirm your subscription. You are not subscribed until you confirm."});
 }
 if(action==="confirm"){
  const raw=String(body.token||"");if(raw.length<30)return reply(400,{error:"invalid_confirmation_token"});
  const {data:old}=await db.from("email_marketing_preferences").select("id,email,user_id,party_type,status,confirmation_expires_at").eq("confirmation_token_hash",await hash(raw)).maybeSingle();
  if(!old||old.status!=="pending"||!old.confirmation_expires_at||Date.parse(old.confirmation_expires_at)<Date.now())return reply(400,{error:"confirmation_link_invalid_or_expired"});
  const now=new Date().toISOString(),{data:saved,error}=await db.from("email_marketing_preferences").update({status:"subscribed",subscribed:true,consented_at:now,unsubscribed_at:null,confirmation_token_hash:null,confirmation_expires_at:null,updated_at:now}).eq("id",old.id).select("id").single();
  if(error||!saved)return reply(500,{error:"confirmation_save_failed"});
  await db.from("email_marketing_consent_events").insert({preference_id:old.id,user_id:old.user_id,email:old.email,party_type:old.party_type,event_type:"subscribe_confirmed",event_source:"double_opt_in_email",consent_version:"marketing-v1",consent_text:"I agree to receive optional SwiftHaul promotional and marketing emails."});
  const link=optOutLink(await unsubscribeToken(old.id,service));try{await sendEmail(old.email,"Your SwiftHaul subscription is confirmed","<p>Your subscription to optional SwiftHaul promotional and marketing emails is confirmed.</p><p><a href='"+esc(link)+"'>Unsubscribe from promotional emails</a></p><p>Essential account and delivery messages remain active.</p>");}catch(e){console.error("Subscription confirmation email failed",String(e));}
  return reply(200,{success:true,message:"Your promotional email subscription is confirmed."});
 }
 if(action==="unsubscribe_token"){
  const id=await validUnsubscribeToken(String(body.token||""),service);if(!id)return reply(400,{error:"invalid_unsubscribe_token"});
  const {data:old}=await db.from("email_marketing_preferences").select("id,email,user_id,party_type,status").eq("id",id).maybeSingle();if(!old)return reply(404,{error:"unsubscribe_link_invalid"});
  if(old.status!=="unsubscribed"){const now=new Date().toISOString();const {error}=await db.from("email_marketing_preferences").update({status:"unsubscribed",subscribed:false,unsubscribed_at:now,updated_at:now}).eq("id",old.id);if(error)return reply(500,{error:"unsubscribe_failed"});await db.from("email_marketing_consent_events").insert({preference_id:old.id,user_id:old.user_id,email:old.email,party_type:old.party_type,event_type:"unsubscribed",event_source:"email_unsubscribe_link"});}
  return reply(200,{success:true,message:"You have been unsubscribed from optional promotional emails. Essential account and delivery messages remain active."});
 }
 return reply(400,{error:"unsupported_action"});
});