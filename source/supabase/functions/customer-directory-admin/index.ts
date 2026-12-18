import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { corsHeaders as sdkCorsHeaders } from "npm:@supabase/supabase-js@2.105.0/cors";

const headers={...sdkCorsHeaders,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f-]{36}$/i.test(v);

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(!["GET","POST"].includes(req.method))return reply(405,{error:"method_not_allowed"});
 const token=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return reply(401,{error:"missing_bearer_token"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return reply(500,{error:"server_configuration_error"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:authData,error:authError}=await auth.auth.getUser(token);
 if(authError||!authData.user)return reply(401,{error:"invalid_or_expired_session"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:actor,error:actorError}=await admin.from("user_profiles").select("role,account_status").eq("id",authData.user.id).maybeSingle();
 if(actorError)return reply(500,{error:"administrator_profile_lookup_failed"});
 if(!actor||actor.role!=="admin"||actor.account_status!=="active")return reply(403,{error:"administrator_access_required"});
 let body:Record<string,unknown>={};
 if(req.method==="POST"){try{body=await req.json();}catch{return reply(400,{error:"invalid_json"});}}
 const action=String(body.action||"list");
 if(action==="details"){
  const customerId=body.customer_id;
  if(!uuid(customerId))return reply(400,{error:"valid_customer_id_required"});
  const {data:profile,error:profileError}=await admin.from("user_profiles").select("id,full_name,phone,role,account_status,created_at,updated_at").eq("id",customerId).eq("role","customer").maybeSingle();
  if(profileError)return reply(500,{error:"customer_profile_lookup_failed"});
  if(!profile)return reply(404,{error:"customer_not_found"});
  const [{data:customer,error:customerError},{data:bookings,error:bookingError,count:bookingCount},{data:userResult,error:userError}]=await Promise.all([
   admin.from("customer_profiles").select("full_name,phone,updated_at").eq("owner_hash",customerId).maybeSingle(),
   admin.from("customer_bookings").select("waybill,pickup,dropoff,vehicle,price,customer_total_cents,voucher_discount_cents,voucher_code,payment_method,payment_source,paid_at,completed_at,scheduled_at,status,created_at,refunded_at,assigned_driver",{count:"exact"}).eq("owner_hash",customerId).order("created_at",{ascending:false}).limit(100),
   admin.auth.admin.getUserById(String(customerId))
  ]);
  if(customerError)return reply(500,{error:"customer_details_lookup_failed"});
  if(bookingError)return reply(500,{error:"customer_booking_history_lookup_failed"});
  if(userError)return reply(500,{error:"customer_auth_details_lookup_failed"});
  const rows=bookings||[];
  const totalSpend=rows.reduce((sum:any,row:any)=>sum+Number(row.customer_total_cents??Math.round(Number(row.price||0)*100)),0);
  const completed=rows.filter((row:any)=>row.status==="delivered").length;
  const active=rows.filter((row:any)=>["pending","assigned","accepted","picked_up","in_transit"].includes(String(row.status))).length;
  return reply(200,{customer:{
   id:profile.id,full_name:customer?.full_name||profile.full_name||"Customer",phone:customer?.phone||profile.phone||"",
   email:userResult.user?.email||"",account_status:profile.account_status,created_at:profile.created_at,
   updated_at:customer?.updated_at||profile.updated_at,last_sign_in_at:userResult.user?.last_sign_in_at||null,
   total_bookings:bookingCount||0,completed_bookings:completed,active_bookings:active,total_spend_cents:totalSpend,
   bookings:rows
  }});
 }
 if(action!=="list")return reply(400,{error:"unsupported_action"});
 const page=Math.max(1,Math.min(10000,Number(body.page)||1));
 const pageSize=Math.max(10,Math.min(100,Number(body.page_size)||25));
 const search=String(body.search||"").trim().slice(0,80);
 const status=String(body.status||"all");
 let query=admin.from("user_profiles").select("id,full_name,phone,account_status,created_at",{count:"exact"}).eq("role","customer").order("created_at",{ascending:false});
 if(status==="active"||status==="suspended"||status==="pending")query=query.eq("account_status",status);
 if(search){
  const term=search.replace(/[,%()]/g," ").trim();
  if(term.includes("@")){
   const matched:string[]=[];let authPage=1;
   while(authPage<=20){const {data,error}=await admin.auth.admin.listUsers({page:authPage,perPage:1000});if(error)return reply(500,{error:"customer_email_search_failed"});const users=data?.users||[];for(const user of users){if(String(user.email||"").toLowerCase().includes(term.toLowerCase()))matched.push(user.id);}if(users.length<1000)break;authPage++;}
   if(matched.length)query=query.in("id",matched);else query=query.eq("id","00000000-0000-0000-0000-000000000000");
  }else if(uuid(term))query=query.eq("id",term);
  else if(term)query=query.or("full_name.ilike.%"+term+"%,phone.ilike.%"+term+"%");
 }
 const start=(page-1)*pageSize;
 const {data:profiles,error:profilesError,count}=await query.range(start,start+pageSize-1);
 if(profilesError)return reply(500,{error:"customer_directory_lookup_failed"});
 const ids=(profiles||[]).map((row:any)=>row.id);
 const [{data:customerProfiles,error:customerProfilesError},{data:bookings,error:bookingsError}]=await Promise.all([
  ids.length?admin.from("customer_profiles").select("owner_hash,full_name,phone").in("owner_hash",ids):Promise.resolve({data:[],error:null}),
  ids.length?admin.from("customer_bookings").select("owner_hash,waybill,status,price,customer_total_cents,created_at,paid_at").in("owner_hash",ids).order("created_at",{ascending:false}).limit(5000):Promise.resolve({data:[],error:null})
 ]);
 if(customerProfilesError)return reply(500,{error:"customer_contact_lookup_failed"});
 if(bookingsError)return reply(500,{error:"customer_booking_summary_lookup_failed"});
 const customerMap=new Map((customerProfiles||[]).map((row:any)=>[row.owner_hash,row]));
 const bookingMap=new Map<string,any[]>();
 for(const row of bookings||[]){const key=String(row.owner_hash);const list=bookingMap.get(key)||[];list.push(row);bookingMap.set(key,list);}
 const authUsers=await Promise.all(ids.map(async(id:string)=>{const {data,error}=await admin.auth.admin.getUserById(id);return {id,email:error?"":data.user?.email||""};}));
 const emailMap=new Map(authUsers.map((row:any)=>[row.id,row.email]));
 const rows=(profiles||[]).map((profile:any)=>{
  const contact:any=customerMap.get(profile.id)||{};
  const history=bookingMap.get(profile.id)||[];
  const last=history[0]||null;
  return {id:profile.id,full_name:contact.full_name||profile.full_name||"Customer",phone:contact.phone||profile.phone||"",email:emailMap.get(profile.id)||"",
   account_status:profile.account_status,created_at:profile.created_at,total_bookings:history.length,
   active_bookings:history.filter((x:any)=>["pending","assigned","accepted","picked_up","in_transit"].includes(String(x.status))).length,
   last_booking_at:last?.created_at||null,last_booking_status:last?.status||null,
   total_spend_cents:history.reduce((sum:number,x:any)=>sum+Number(x.customer_total_cents??Math.round(Number(x.price||0)*100)),0)};
 });
 const [{count:allCount,error:allCountError},{count:activeCount,error:activeCountError}]=await Promise.all([
  admin.from("user_profiles").select("id",{count:"exact",head:true}).eq("role","customer"),
  admin.from("user_profiles").select("id",{count:"exact",head:true}).eq("role","customer").eq("account_status","active")
 ]);
 if(allCountError||activeCountError)return reply(500,{error:"customer_directory_summary_failed"});
 return reply(200,{customers:rows,total_count:count||0,page,page_size:pageSize,total_pages:Math.ceil((count||0)/pageSize),summary:{total_customers:allCount||0,active_customers:activeCount||0}});
});