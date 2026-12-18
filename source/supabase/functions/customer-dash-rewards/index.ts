import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(!["GET","POST"].includes(req.method))return reply(405,{error:"method_not_allowed"});
 const token=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return reply(401,{error:"sign_in_required"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return reply(500,{error:"server_configuration_error"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authError}=await auth.auth.getUser(token);
 if(authError||!user)return reply(401,{error:"session_invalid"});
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:profile,error:profileError}=await db.from("user_profiles").select("role,account_status,full_name").eq("id",user.id).maybeSingle();
 if(profileError)return reply(500,{error:"account_check_failed"});
 if(!profile||profile.account_status!=="active"||!["customer","admin"].includes(profile.role))return reply(403,{error:"active_customer_account_required"});
 const admin=profile.role==="admin";
 const pending=async()=>{
  const {data:rows,error}=await db.from("customer_dash_rounds").select("id,user_id,score,cycle_number,started_at,submitted_at,status").eq("status","submitted").order("submitted_at",{ascending:true}).limit(200);
  if(error)throw error;
  return await Promise.all((rows??[]).map(async row=>{
   const [{data:customer},{data:authUser}]=await Promise.all([
    db.from("user_profiles").select("full_name").eq("id",row.user_id).maybeSingle(),
    db.auth.admin.getUserById(row.user_id)
   ]);
   return {...row,customer_name:customer?.full_name||authUser?.user?.email||"Customer",customer_email:authUser?.user?.email||""};
  }));
 };
 try{
  if(req.method==="GET"){
   if(admin)return reply(403,{error:"customer_account_required"});
   const {data:summary,error:summaryError}=await db.from("customer_dash_rewards").select("lifetime_points,cycle_points,cycle_number,best_score,available_points,points_spent,game_boost_points,updated_at").eq("user_id",user.id).maybeSingle();
   if(summaryError)throw summaryError;
   const {data:cashouts,error:cashoutError}=await db.from("customer_dash_cashouts").select("id,points_snapshot,amount_cents,status,requested_at,reviewed_at,admin_note").eq("user_id",user.id).order("requested_at",{ascending:false}).limit(10);
   if(cashoutError)throw cashoutError;
   const {data:milestones,error:milestoneError}=await db.from("customer_dash_milestones").select("id,cycle_number,milestone_points,reward_cents,status,claim_status,claim_requested_at,claim_reviewed_at,claim_admin_note,voucher_code,voucher_applied_booking_waybill,voucher_applied_at,created_at,reviewed_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(30);
   if(milestoneError)throw milestoneError;
   return reply(200,{summary:summary??{lifetime_points:0,cycle_points:0,cycle_number:1,best_score:0,available_points:0,points_spent:0,game_boost_points:0},milestones:milestones??[],cashouts:cashouts??[]});
  }
  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=="object")return reply(400,{error:"invalid_json"});
  const action=String(body.action??"");
  if(action==="list_pending"){
   if(!admin)return reply(403,{error:"administrator_access_required"});
   return reply(200,{pending:await pending()});
  }
  if(action==="start_round"){
   if(admin)return reply(403,{error:"customer_account_required"});
   const {data:rewards,error:rewardsError}=await db.from("customer_dash_rewards").select("lifetime_points").eq("user_id",user.id).maybeSingle();
   if(rewardsError)throw rewardsError;
   const lifetime=Number(rewards?.lifetime_points||0);
   const stage=lifetime>=15000?4:lifetime>=10000?3:lifetime>=5000?2:1;
   await db.from("customer_dash_rounds").update({status:"expired"}).eq("user_id",user.id).eq("status","started");
   const {data:round,error}=await db.from("customer_dash_rounds").insert({user_id:user.id,stage,expires_at:new Date(Date.now()+3*60*1000).toISOString()}).select("id,stage,started_at,expires_at").single();
   if(error)throw error;
   return reply(201,{round_id:round.id,stage:round.stage,started_at:round.started_at,expires_at:round.expires_at});
  }
  if(action==="ad_reward_daily_status"){
   if(admin)return reply(403,{error:"customer_account_required"});
   const dateParts=new Intl.DateTimeFormat("en-US",{timeZone:"Africa/Johannesburg",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
   const datePart=(type:string)=>dateParts.find(part=>part.type===type)?.value??"";
   const date=datePart("year")+"-"+datePart("month")+"-"+datePart("day");
   const dayStart=new Date(date+"T00:00:00+02:00").toISOString();
   const dayEnd=new Date(new Date(dayStart).getTime()+24*60*60*1000).toISOString();
   const {data:rows,error}=await db.from("customer_dash_ad_reward_sessions").select("status,expires_at").eq("user_id",user.id).gte("created_at",dayStart).lt("created_at",dayEnd);
   if(error)throw error;
   const active=(rows??[]).filter(row=>row.status==="verified"||(row.status==="pending"&&new Date(row.expires_at).getTime()>Date.now())).length;
   const verified=(rows??[]).filter(row=>row.status==="verified").length;
   return reply(200,{daily_limit:3,used_today:active,verified_today:verified,remaining_today:Math.max(0,3-active),points_earned_today:verified*300});
  }
  if(action==="check_ad_reward"){
   if(admin)return reply(403,{error:"customer_account_required"});
   const id=String(body.session_id??"");
   if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"invalid_ad_reward_session"});
   const {data:session,error}=await db.from("customer_dash_ad_reward_sessions").select("status,expires_at,verified_at").eq("id",id).eq("user_id",user.id).maybeSingle();
   if(error)throw error;
   if(!session)return reply(404,{error:"ad_reward_session_not_found"});
   return reply(200,{status:session.status,credited:session.status==="verified",verified_at:session.verified_at,expired:session.status==="expired"||new Date(session.expires_at).getTime()<Date.now()});
  }
  if(action==="cancel_ad_reward"){
   if(admin)return reply(403,{error:"customer_account_required"});
   const id=String(body.session_id??"");
   if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"invalid_ad_reward_session"});
   const {error}=await db.from("customer_dash_ad_reward_sessions").update({status:"expired"}).eq("id",id).eq("user_id",user.id).eq("status","pending");
   if(error)throw error;
   return reply(200,{ok:true,cancelled:true});
  }
  if(action==="start_ad_reward"){
   const adUnitId=String(body.ad_unit_id??"ca-app-pub-3147406245010207/3903796306");
   if(!["ca-app-pub-3147406245010207/3903796306","ca-app-pub-3147406245010207/6387479095"].includes(adUnitId))return reply(400,{error:"invalid_ad_unit"});
   if(admin)return reply(403,{error:"customer_account_required"});
   const {data,error}=await db.rpc("customer_dash_start_ad_reward_session",{
    p_user_id:user.id,
    p_ad_unit_id:adUnitId
   });
   if(error){
    const code=String(error.message??"");
    if(code==="daily_ad_reward_limit_reached")return reply(429,{error:"daily_ad_reward_limit_reached",daily_limit:3});
    if(code==="cashout_pending")return reply(409,{error:"cashout_pending"});
    return reply(400,{error:"ad_reward_session_unavailable"});
   }
   return reply(201,{ok:true,...data});
  }
  if(action==="spend_game_boost"){
   if(admin)return reply(403,{error:"customer_account_required"});
   const benefit=String(body.benefit??"");
   const requestId=String(body.request_id??"");
   if(!["extra_life","continue_run","bonus_score","skip_stage"].includes(benefit)||!/^[0-9a-f-]{36}$/i.test(requestId))return reply(400,{error:"invalid_game_boost_spend"});
   const {data,error}=await db.rpc("customer_dash_spend_game_boost",{p_user_id:user.id,p_benefit:benefit,p_request_id:requestId});
   if(error){
    const code=String(error.message??"");
    if(code.includes("insufficient_game_boost_points"))return reply(409,{error:"insufficient_game_boost_points"});
    if(code.includes("unknown_game_boost_benefit"))return reply(400,{error:"unknown_game_boost_benefit"});
    return reply(400,{error:"game_boost_spend_failed"});
   }
   return reply(200,{ok:true,result:data});
  }
  if(action==="submit_round"){
   if(admin)return reply(403,{error:"customer_account_required"});
   const roundId=String(body.round_id??""),score=Number(body.score);
   if(!/^[0-9a-f-]{36}$/i.test(roundId)||!Number.isInteger(score)||score<0||score>3200)return reply(400,{error:"invalid_round_score"});
   const {data,error}=await db.rpc("customer_dash_submit_round",{p_user_id:user.id,p_round_id:roundId,p_score:score});
   if(error)return reply(400,{error:"round_not_eligible_or_already_submitted"});
   return reply(200,{ok:true,summary:data});
  }
  if(action==="redeem_coupon"){
   if(admin)return reply(403,{error:"customer_account_required"});
   const id=String(body.milestone_id??"");
   const termsVersion=String(body.terms_version??"");
   if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"invalid_milestone"});
   if(body.terms_accepted!==true||termsVersion!=="2026-12-06-v2")return reply(400,{error:"reward_terms_acceptance_required"});
   const {error:termsError}=await db.from("customer_dash_reward_terms_acceptances").insert({user_id:user.id,action:"voucher_claim",terms_version:termsVersion});
   if(termsError)throw termsError;
   const {data,error}=await db.rpc("customer_dash_request_voucher_claim",{p_user_id:user.id,p_milestone_id:id});
   if(error)return reply(400,{error:"claim_not_available_or_insufficient_points"});
   return reply(200,{ok:true,result:data});
  }
  if(action==="request_cashout"){
   if(admin)return reply(403,{error:"customer_account_required"});
   const termsVersion=String(body.terms_version??"");
   if(body.terms_accepted!==true||termsVersion!=="2026-12-05-v1")return reply(400,{error:"reward_terms_acceptance_required"});
   const {error:termsError}=await db.from("customer_dash_reward_terms_acceptances").insert({user_id:user.id,action:"cashout_request",terms_version:termsVersion});
   if(termsError)throw termsError;
   const {data,error}=await db.rpc("customer_dash_request_cashout",{p_user_id:user.id});
   if(error)return reply(400,{error:"cashout_threshold_not_met_or_request_pending"});
   return reply(201,{ok:true,result:data});
  }
  if(action==="review_round"){
   if(!admin)return reply(403,{error:"administrator_access_required"});
   const id=String(body.round_id??""),decision=String(body.decision??""),note=String(body.note??"").slice(0,500);
   if(!/^[0-9a-f-]{36}$/i.test(id)||!["approve","reject"].includes(decision))return reply(400,{error:"invalid_round_review"});
   const {data,error}=await db.rpc("customer_dash_review_round",{p_round_id:id,p_admin_id:user.id,p_decision:decision,p_note:note});
   if(error)return reply(400,{error:"round_review_failed"});
   return reply(200,{ok:true,result:data});
  }
  if(action==="list_pending_voucher_claims"){
   if(!admin)return reply(403,{error:"administrator_access_required"});
   const {data,error}=await db.from("customer_dash_milestones").select("id,user_id,cycle_number,milestone_points,reward_cents,claim_status,claim_requested_at").eq("claim_status","pending").order("claim_requested_at",{ascending:true}).limit(200);
   if(error)throw error;
   const enriched=await Promise.all((data??[]).map(async row=>{
    const [{data:customer},{data:authUser}]=await Promise.all([
     db.from("user_profiles").select("full_name").eq("id",row.user_id).maybeSingle(),
     db.auth.admin.getUserById(row.user_id)
    ]);
    return {...row,customer_name:customer?.full_name||authUser?.user?.email||"Customer",customer_email:authUser?.user?.email||""};
   }));
   return reply(200,{pending_voucher_claims:enriched});
  }
  if(action==="review_voucher_claim"){
   if(!admin)return reply(403,{error:"administrator_access_required"});
   const id=String(body.milestone_id??""),decision=String(body.decision??""),note=String(body.note??"").slice(0,500);
   if(!/^[0-9a-f-]{36}$/i.test(id)||!["approve","reject"].includes(decision))return reply(400,{error:"invalid_voucher_claim_review"});
   const {data,error}=await db.rpc("customer_dash_review_voucher_claim",{p_milestone_id:id,p_admin_id:user.id,p_decision:decision,p_note:note});
   if(error){
    console.error("voucher claim review RPC failed",JSON.stringify({message:error.message,code:error.code,details:error.details,hint:error.hint}));
    const known:Record<string,{status:number;code:string}>={
     claim_not_pending:{status:409,code:"claim_not_pending"},
     active_administrator_required:{status:403,code:"active_administrator_required"},
     insufficient_available_points:{status:409,code:"insufficient_available_points"},
     cashout_pending:{status:409,code:"cashout_pending"},
     invalid_decision:{status:400,code:"invalid_decision"}
    };
    const mapped=known[String(error.message??"")];
    return reply(mapped?.status??500,{error:mapped?.code??"voucher_claim_review_failed"});
   }
   return reply(200,{ok:true,result:data});
  }
  if(action==="list_admin_notifications"){
   if(!admin)return reply(403,{error:"administrator_access_required"});
   const {data,error}=await db.from("customer_dash_admin_notifications").select("id,notification_type,title,message,customer_user_id,related_id,created_at,read_at,resolved_at").is("resolved_at",null).order("created_at",{ascending:false}).limit(100);
   if(error)throw error;
   const enriched=await Promise.all((data??[]).map(async row=>{
    const [{data:customer},{data:authUser}]=await Promise.all([
     db.from("user_profiles").select("full_name").eq("id",row.customer_user_id).maybeSingle(),
     db.auth.admin.getUserById(row.customer_user_id)
    ]);
    return {...row,customer_name:customer?.full_name||authUser?.user?.email||"Customer",customer_email:authUser?.user?.email||""};
   }));
   return reply(200,{notifications:enriched});
  }
  if(action==="mark_admin_notification_read"){
   if(!admin)return reply(403,{error:"administrator_access_required"});
   const id=String(body.notification_id??"");
   if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"invalid_notification"});
   const {error}=await db.from("customer_dash_admin_notifications").update({read_at:new Date().toISOString()}).eq("id",id).is("resolved_at",null);
   if(error)throw error;
   return reply(200,{ok:true});
  }
  if(action==="list_cashouts"){
   if(!admin)return reply(403,{error:"administrator_access_required"});
   const {data,error}=await db.from("customer_dash_cashouts").select("id,user_id,points_snapshot,amount_cents,status,requested_at").eq("status","pending").order("requested_at",{ascending:true}).limit(200);
   if(error)throw error;
   const enriched=await Promise.all((data??[]).map(async row=>{
    const [{data:customer},{data:authUser}]=await Promise.all([
     db.from("user_profiles").select("full_name").eq("id",row.user_id).maybeSingle(),
     db.auth.admin.getUserById(row.user_id)
    ]);
    return {...row,customer_name:customer?.full_name||authUser?.user?.email||"Customer",customer_email:authUser?.user?.email||""};
   }));
   return reply(200,{pending_cashouts:enriched});
  }
  if(action==="review_cashout"){
   if(!admin)return reply(403,{error:"administrator_access_required"});
   const id=String(body.cashout_id??""),decision=String(body.decision??""),reference=String(body.payout_reference??"").slice(0,120),note=String(body.note??"").slice(0,500);
   if(!/^[0-9a-f-]{36}$/i.test(id)||!["paid","reject"].includes(decision))return reply(400,{error:"invalid_cashout_review"});
   const {data,error}=await db.rpc("customer_dash_review_cashout",{p_cashout_id:id,p_admin_id:user.id,p_decision:decision,p_payout_reference:reference,p_note:note});
   if(error)return reply(400,{error:"cashout_review_failed"});
   await db.from("customer_dash_admin_notifications").update({resolved_at:new Date().toISOString()}).eq("related_id",id).eq("notification_type","cashout_request").is("resolved_at",null);
   return reply(200,{ok:true,result:data});
  }
  return reply(400,{error:"unknown_action"});
 }catch(error){console.error("customer dash rewards error",error instanceof Error?error.message:String(error));return reply(503,{error:"rewards_service_unavailable"});}
});