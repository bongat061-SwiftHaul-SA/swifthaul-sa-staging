import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(s:number,b:Record<string,unknown>)=>new Response(JSON.stringify(b),{status:s,headers});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(!["GET","POST"].includes(req.method))return reply(405,{error:"method_not_allowed"});
 const token=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return reply(401,{error:"missing_bearer_token"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!secret)return reply(500,{error:"server_configuration_error"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:u,error:ue}=await auth.auth.getUser(token);if(ue||!u.user)return reply(401,{error:"invalid_session"});
 const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
 const id=u.user.id;
 const {data:p,error:pe}=await db.from("user_profiles").select("role,account_status").eq("id",id).maybeSingle();
 if(pe)return reply(500,{error:"profile_lookup_failed"});
 if(!p||p.account_status!=="active"||!["driver","admin"].includes(p.role))return reply(403,{error:"payout_access_required"});
 if(p.role==="driver"){
  if(req.method==="GET"){
   const [{data:ledger,error:le},{data:rewards,error:rewardError},{data:requests,error:re},{data:balanceCents,error:balanceError}]=await Promise.all([
    db.from("driver_earnings_ledger").select("event_type,amount_cents,description,created_at").eq("driver_user_id",id).order("created_at",{ascending:false}).limit(100),
    db.from("driver_reward_ledger").select("event_type,amount_cents,description,created_at").eq("driver_user_id",id).order("created_at",{ascending:false}).limit(100),
    db.from("driver_payout_requests").select("id,amount_cents,status,bank_name,account_holder,account_type,branch_code,created_at,reviewed_at,paid_at").eq("driver_user_id",id).order("created_at",{ascending:false}).limit(30),
    db.rpc("get_driver_payout_available_balance",{p_driver_id:id})
   ]);
   if(le||rewardError||re||balanceError)return reply(500,{error:"payout_history_failed"});
   const history=[...(ledger??[]),...(rewards??[])].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,100);
   const requestIds=(requests??[]).map(x=>x.id);
   const {data:transfers,error:transferError}=requestIds.length
    ? await db.from("paystack_driver_payout_records").select("payout_request_id,reference,status,transfer_code,failure_message,created_at").in("payout_request_id",requestIds).order("created_at",{ascending:false})
    : {data:[],error:null};
   if(transferError)return reply(500,{error:"payout_transfer_history_failed"});
   const latest=new Map<string,any>();
   for(const transfer of transfers??[])if(!latest.has(transfer.payout_request_id))latest.set(transfer.payout_request_id,transfer);
   return reply(200,{available_cents:Number(balanceCents??0),ledger:history,requests:(requests??[]).map(x=>({...x,paystack_transfer:latest.get(x.id)||null}))});
  }
  const raw=await req.text();if(raw.length>4096)return reply(413,{error:"request_too_large"});
  let b:Record<string,unknown>;try{b=JSON.parse(raw)}catch{return reply(400,{error:"invalid_json"})}
  if(b.action!=="request"||typeof b.amount_cents!=="number"||!Number.isSafeInteger(b.amount_cents))return reply(400,{error:"invalid_payout_request"});
  const accountNumber=typeof b.account_number==="string"?b.account_number.trim():"";
  if(!/^[0-9]{6,20}$/.test(accountNumber))return reply(400,{error:"invalid_amount_or_bank_details"});
  const {data:keyText,error:keyError}=await db.rpc("get_driver_pii_aes256_gcm_key");
  if(keyError||typeof keyText!=="string")return reply(500,{error:"payout_encryption_unavailable"});
  const fromB64=(v:string)=>Uint8Array.from(atob(v),c=>c.charCodeAt(0));
  const toB64=(v:Uint8Array)=>btoa(Array.from(v,c=>String.fromCharCode(c)).join(""));
  const key=await crypto.subtle.importKey("raw",fromB64(keyText),{name:"AES-GCM"},false,["encrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv,tagLength:128},key,new TextEncoder().encode(accountNumber));
  const ciphertext="v1:"+toB64(iv)+":"+toB64(new Uint8Array(encrypted));
  const {data,error}=await db.rpc("request_driver_payout",{p_driver_id:id,p_amount_cents:b.amount_cents,p_bank_name:b.bank_name,p_account_holder:b.account_holder,p_account_number_aesgcm:ciphertext,p_account_number_last4:accountNumber.slice(-4),p_account_type:b.account_type,p_branch_code:b.branch_code||null});
  if(error){const m=error.message||"";if(/Outstanding cash held|cash.*reconciled/i.test(m))return reply(409,{error:"cash_reconciliation_required",detail:"Outstanding customer cash must be reconciled by Company Admin before a payout can be requested."});if(/Insufficient|Invalid payout/i.test(m))return reply(400,{error:"invalid_amount_or_bank_details"});if(/open payout/i.test(m))return reply(409,{error:"open_payout_already_exists"});if(/Approved active driver/i.test(m))return reply(403,{error:"driver_not_approved"});return reply(500,{error:"payout_request_failed"})}
  return reply(201,data);
 }
 if(req.method==="GET"){
  const {data,error}=await db.from("driver_payout_requests").select("id,driver_user_id,amount_cents,bank_name,account_holder,account_number_last4,account_type,branch_code,status,admin_reference,created_at,reviewed_at,paid_at").order("created_at",{ascending:false}).limit(200);
  if(error)return reply(500,{error:"payout_list_failed"});
  const ids=(data??[]).map(x=>x.id);
  const {data:records,error:recordsError}=ids.length?await db.from("paystack_driver_payout_records").select("payout_request_id,reference,status,transfer_code,failure_message,created_at").in("payout_request_id",ids).order("created_at",{ascending:false}):{data:[],error:null};
  if(recordsError)return reply(500,{error:"payout_transfer_history_failed"});
  const latest=new Map<string,any>();for(const item of records??[])if(!latest.has(item.payout_request_id))latest.set(item.payout_request_id,item);
  return reply(200,{requests:(data??[]).map(x=>({...x,paystack_transfer:latest.get(x.id)||null,account_number_masked:x.account_number_last4?"••••"+x.account_number_last4:null,account_number_last4:undefined}))});
 }
 const raw=await req.text();if(raw.length>4096)return reply(413,{error:"request_too_large"});
 let b:Record<string,unknown>;try{b=JSON.parse(raw)}catch{return reply(400,{error:"invalid_json"})}
 if(typeof b.request_id!=="string"||!["approve","reject","paid"].includes(String(b.action)))return reply(400,{error:"invalid_review_action"});
 if(["paid","reject"].includes(String(b.action))){
  const {data:latest,error:transferError}=await db.from("paystack_driver_payout_records").select("status,reference").eq("payout_request_id",b.request_id).order("created_at",{ascending:false}).limit(1);
  if(transferError)return reply(503,{error:"payout_transfer_history_failed"});
  if(latest?.[0]&&["initiating","pending","success"].includes(String(latest[0].status)))
   return reply(409,{error:"paystack_transfer_must_finish_before_manual_payment",detail:"A Paystack transfer is already in progress or has succeeded. Do not reject or mark it paid manually; wait for its signed webhook."});
 }
 const {data,error}=await db.rpc("review_driver_payout",{p_admin_id:id,p_request_id:b.request_id,p_action:b.action,p_reference:typeof b.reference==="string"?b.reference:null});
 if(error){if(/Outstanding cash held|cash.*reconciled/i.test(error.message))return reply(409,{error:"cash_reconciliation_required",detail:"Outstanding customer cash must be reconciled by Company Admin before approving or paying this payout."});if(/not found/i.test(error.message))return reply(404,{error:"payout_not_found"});if(/not pending|Approved payout/i.test(error.message))return reply(409,{error:"payout_state_conflict"});return reply(500,{error:"payout_review_failed"})}
 return reply(200,data??{updated:true});
});