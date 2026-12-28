import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2.49.1";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(s:number,b:Record<string,unknown>)=>new Response(JSON.stringify(b),{status:s,headers});
async function ps(path:string,key:string,init:RequestInit={}){const r=await fetch("https://api.paystack.co"+path,{...init,headers:{Authorization:"Bearer "+key,Accept:"application/json","Content-Type":"application/json",...(init.headers||{})},signal:AbortSignal.timeout(15000)});const j=await r.json().catch(()=>null);return {ok:r.ok&&j?.status===true,status:r.status,data:j?.data,message:String(j?.message||"Paystack request failed")};}
const norm=(v:string)=>v.toLowerCase().replace(/\b(bank|limited|ltd)\b/g,"").replace(/[^a-z0-9]/g,"");
async function decryptGcm(cipher:string,keyText:string){const parts=cipher.split(":");if(parts.length!==3||parts[0]!=="v1")throw new Error("encrypted_pii_invalid");const fromB64=(v:string)=>Uint8Array.from(atob(v),c=>c.charCodeAt(0));const key=await crypto.subtle.importKey("raw",fromB64(keyText),{name:"AES-GCM"},false,["decrypt"]);const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(parts[1]),tagLength:128},key,fromB64(parts[2]));return new TextDecoder().decode(plain);}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 const token=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];if(!token)return reply(401,{error:"missing_bearer_token"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),secret=Deno.env.get("PAYSTACK_SECRET_KEY");
 if(!url||!anon||!service||!secret)return reply(503,{error:"server_configuration_error"});
 // Staging must never initiate live transfers.
 const configuredMode=Deno.env.get("PAYSTACK_MODE");if(!secret.startsWith("sk_test_")||(configuredMode&&configuredMode!=="sandbox"))return reply(403,{error:"staging_test_key_required"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});const {data:user,error:authError}=await auth.auth.getUser(token);if(authError||!user.user)return reply(401,{error:"invalid_session"});
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:profile,error:pe}=await db.from("user_profiles").select("role,account_status").eq("id",user.user.id).maybeSingle();
 if(pe)return reply(503,{error:"profile_lookup_failed"});if(!profile||profile.role!=="admin"||profile.account_status!=="active")return reply(403,{error:"administrator_access_required"});
 const raw=await req.text();if(raw.length>4096)return reply(413,{error:"request_too_large"});let b:any;try{b=JSON.parse(raw)}catch{return reply(400,{error:"invalid_json"})}
 const id=String(b.request_id||"");if(!/^[0-9a-f-]{36}$/i.test(id))return reply(400,{error:"invalid_payout_request"});
 const {data:request,error:re}=await db.from("driver_payout_requests").select("id,driver_user_id,amount_cents,bank_name,account_holder,account_number_aesgcm,account_type,status").eq("id",id).maybeSingle();
 if(re)return reply(503,{error:"payout_request_lookup_failed"});if(!request)return reply(404,{error:"payout_request_not_found"});if(request.status!=="approved")return reply(409,{error:"payout_must_be_approved_first"});
 const {data:prior,error:priorError}=await db.from("paystack_driver_payout_records").select("*").eq("payout_request_id",id).order("attempt_number",{ascending:false}).limit(1);
 if(priorError)return reply(503,{error:"payout_history_lookup_failed"});
 if(String(b.action||"")==="verify"){
  const existing=prior?.[0];
  if(!existing)return reply(404,{error:"paystack_transfer_record_not_found"});
  if(!["initiating","pending"].includes(String(existing.status)))return reply(200,{status:existing.status,reference:existing.reference,already_final:true});
  let verified:any;
  try{verified=await ps("/transfer/verify/"+encodeURIComponent(String(existing.reference)),secret);}
  catch{return reply(202,{status:existing.status,reference:existing.reference,verification:"temporarily_unavailable",detail:"Paystack could not be reached. No payout state was changed; check again later."});}
  if(!verified.ok||!verified.data)return reply(202,{status:existing.status,reference:existing.reference,verification:"not_yet_available",detail:"Paystack has not made this transfer available for verification yet. No payout state was changed; check again later."});
  const provider=verified.data;
  if(String(provider.reference||"")!==String(existing.reference)||Number(provider.amount)!==Number(existing.amount_cents)||String(provider.currency||"")!=="ZAR")
   return reply(409,{error:"paystack_transfer_verification_mismatch",detail:"The verified transfer does not match this payout's reference, amount and currency. No payout state was changed."});
  const providerStatus=String(provider.status||"").toLowerCase();
  if(!["success","failed","reversed"].includes(providerStatus))
   return reply(202,{status:existing.status,provider_status:providerStatus||"unknown",reference:existing.reference,detail:"Paystack still reports this transfer as processing. No payout state was changed."});
  const eventName=providerStatus==="success"?"transfer.success":providerStatus==="reversed"?"transfer.reversed":"transfer.failed";
  const eventBody=JSON.stringify({event:eventName,data:{reference:existing.reference,transfer_code:provider.transfer_code||null,reason:provider.failures||provider.reason||provider.message||null}});
  const hmacKey=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);
  const digest=await crypto.subtle.sign("HMAC",hmacKey,new TextEncoder().encode(eventBody));
  const signature=[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,"0")).join("");
  let webhookResponse:Response;
  try{webhookResponse=await fetch(url+"/functions/v1/paystack-webhook",{method:"POST",headers:{"Content-Type":"application/json","x-paystack-signature":signature},body:eventBody,signal:AbortSignal.timeout(15000)});}
  catch{return reply(503,{error:"verified_transfer_webhook_delivery_uncertain",reference:existing.reference,detail:"Paystack status was verified, but SwiftHaul could not confirm that the reconciliation was saved. Refresh the payout before taking further action."});}
  if(!webhookResponse.ok)return reply(503,{error:"verified_transfer_reconciliation_failed",reference:existing.reference,detail:"Paystack status was verified, but SwiftHaul did not confirm the reconciliation. Refresh before taking further action."});
  return reply(200,{status:providerStatus,reference:existing.reference,transfer_code:provider.transfer_code||null,reconciled:true});
 }
 if(prior?.[0]&&["initiating","pending","success"].includes(prior[0].status))return reply(200,{status:prior[0].status,reference:prior[0].reference,already_submitted:true});
 const {data:cashRows,error:cashError}=await db.from("driver_cash_clearing_ledger").select("amount_cents").eq("driver_user_id",request.driver_user_id);
 if(cashError)return reply(503,{error:"driver_cash_liability_lookup_failed"});
 const outstandingCash=(cashRows??[]).reduce((sum,row)=>sum+Number(row.amount_cents||0),0);
 if(outstandingCash>0)return reply(409,{error:"cash_reconciliation_required",outstanding_cash_cents:outstandingCash,detail:"Outstanding customer cash must be reconciled by Company Admin before a Paystack driver transfer can be sent."});
 if(typeof request.account_number_aesgcm!=="string"||!request.account_number_aesgcm.startsWith("v1:"))return reply(409,{error:"encrypted_payout_bank_details_unavailable"});
 const {data:keyText,error:keyError}=await db.rpc("get_driver_pii_aes256_gcm_key");
 if(keyError||typeof keyText!=="string")return reply(503,{error:"payout_encryption_key_unavailable"});
 let accountNumber:string;
 try{accountNumber=await decryptGcm(request.account_number_aesgcm,keyText);}
 catch{return reply(409,{error:"encrypted_payout_bank_details_invalid"});}
 if(!/^[0-9]{6,20}$/.test(accountNumber))return reply(409,{error:"decrypted_payout_bank_details_invalid"});
 const {data:driver,error:driverError}=await db.from("driver_profiles").select("user_id,identity_type,sa_id_number_aesgcm,passport_number_aesgcm").eq("user_id",request.driver_user_id).maybeSingle();
 if(driverError||!driver)return reply(503,{error:"driver_profile_lookup_failed"});
 const documentType=driver.identity_type==="sa_citizen"?"identityNumber":driver.identity_type==="foreign_national"?"passportNumber":null;
 const encryptedDocument=driver.identity_type==="sa_citizen"?driver.sa_id_number_aesgcm:driver.identity_type==="foreign_national"?driver.passport_number_aesgcm:null;
 if(!documentType||typeof encryptedDocument!=="string"||!encryptedDocument.startsWith("v1:"))return reply(409,{error:"verified_identity_for_bank_validation_required",detail:"Payout held for administrator review because verified identity details are unavailable."});
 let documentNumber:string;
 try{documentNumber=await decryptGcm(encryptedDocument,keyText);}catch{return reply(409,{error:"verified_identity_for_bank_validation_unavailable"});}
 if(!documentNumber||documentNumber.length>32)return reply(409,{error:"verified_identity_for_bank_validation_unavailable"});
 const banks=await ps("/bank?country=south%20africa&currency=ZAR&enabled_for_verification=true&perPage=100",secret);
 if(!banks.ok||!Array.isArray(banks.data))return reply(502,{error:"paystack_verifiable_bank_list_unavailable"});
 const bank=banks.data.find((x:any)=>norm(String(x.name||""))===norm(String(request.bank_name||""))&&String(x.code||"").length>0);
 if(!bank||!Array.isArray(bank.supported_types)||!bank.supported_types.some((v:any)=>String(v).toLowerCase()==="personal"))return reply(409,{error:"south_african_bank_validation_unsupported",detail:"Payout held for administrator review; this bank does not support Paystack personal-account validation."});
 let validation:any;
 try{validation=await ps("/bank/validate",secret,{method:"POST",body:JSON.stringify({bank_code:String(bank.code),country_code:"ZA",account_number:accountNumber,account_name:String(request.account_holder),account_type:"personal",document_type:documentType,document_number:documentNumber})});}
 catch{return reply(503,{error:"paystack_bank_validation_unavailable",detail:"No recipient or transfer was created. Retry after the validation service is available."});}
 if(!validation.ok||!validation.data)return reply(503,{error:"paystack_bank_validation_unavailable",detail:"No recipient or transfer was created. Retry after the validation service is available."});
 if(validation.data.verified!==true||validation.data.accountHolderMatch!==true||validation.data.accountOpen!==true||validation.data.accountAcceptsCredits!==true)return reply(409,{error:"bank_account_verification_failed",detail:"Payout held for administrator review; Paystack did not confirm a valid account holder and open credit-capable account."});
 // Reuse a recipient only for a retry of this exact payout request. Revalidate before every attempt.
 let recipient=prior?.[0]?.recipient_code||null;
 if(!recipient){
  const created=await ps("/transferrecipient",secret,{method:"POST",body:JSON.stringify({type:"basa",name:request.account_holder,account_number:accountNumber,bank_code:String(bank.code),currency:"ZAR",description:"SwiftHaul driver "+request.driver_user_id})});
  if(!created.ok||!created.data?.recipient_code)return reply(502,{error:"paystack_recipient_creation_failed",detail:created.message.slice(0,180)});
  recipient=String(created.data.recipient_code);
  const {error:saveError}=await db.from("driver_profiles").update({paystack_recipient_code:recipient,paystack_recipient_created_at:new Date().toISOString()}).eq("user_id",request.driver_user_id);
  if(saveError)return reply(503,{error:"recipient_created_but_not_saved_contact_admin"});
 }
 const attempt=(prior?.[0]?.attempt_number||0)+1;const reference="shp_"+id.replaceAll("-","").slice(0,24)+"_"+attempt;
 const amount=Number(request.amount_cents);if(!Number.isSafeInteger(amount)||amount<1000)return reply(400,{error:"invalid_payout_amount"});
 const {data:record,error:recordError}=await db.from("paystack_driver_payout_records").insert({payout_request_id:id,attempt_number:attempt,driver_user_id:request.driver_user_id,reference,recipient_code:recipient,amount_cents:amount,currency:"ZAR",status:"initiating",initiated_by:user.user.id}).select("*").single();
 if(recordError)return reply(409,{error:"payout_attempt_already_created"});
 const {data:requestLedger,error:ledgerError}=await db.from("driver_earnings_ledger").select("amount_cents").eq("driver_user_id",request.driver_user_id).eq("payout_request_id",id);
 if(ledgerError){await db.from("paystack_driver_payout_records").update({status:"failed",failure_message:"Payout reserve lookup failed",updated_at:new Date().toISOString()}).eq("id",record.id);return reply(503,{error:"payout_reserve_lookup_failed"});}
 const requestLedgerNet=(requestLedger??[]).reduce((sum,row)=>sum+Number(row.amount_cents||0),0);
 if(requestLedgerNet===0){
  const {error:reserveError}=await db.from("driver_earnings_ledger").insert({driver_user_id:request.driver_user_id,event_key:"paystack-payout-reserve:"+reference,event_type:"payout_reserved",amount_cents:-amount,payout_request_id:id,description:"Reserved earnings for Paystack transfer attempt "+attempt});
  if(reserveError){await db.from("paystack_driver_payout_records").update({status:"failed",failure_message:"Payout reserve could not be saved",updated_at:new Date().toISOString()}).eq("id",record.id);return reply(503,{error:"payout_reserve_failed"});}
 }else if(requestLedgerNet!==-amount){
  await db.from("paystack_driver_payout_records").update({status:"failed",failure_message:"Payout ledger balance does not match the reserved request",updated_at:new Date().toISOString()}).eq("id",record.id);
  return reply(409,{error:"payout_ledger_state_conflict"});
 }
 const transfer=await ps("/transfer",secret,{method:"POST",body:JSON.stringify({source:"balance",amount,recipient,reference,reason:"SwiftHaul completed delivery driver payout",currency:"ZAR"})});
 if(!transfer.ok){
  await db.from("paystack_driver_payout_records").update({status:"failed",failure_message:transfer.message.slice(0,500),updated_at:new Date().toISOString()}).eq("id",record.id).eq("status","initiating");
  return reply(502,{error:"paystack_transfer_failed",detail:transfer.message.slice(0,180)});
 }
 const data=transfer.data||{};const status=String(data.status||"pending").toLowerCase();
 if(status==="failed"){
  await db.from("paystack_driver_payout_records").update({status:"failed",transfer_code:data.transfer_code||null,failure_message:String(data.reason||data.message||"Paystack returned a failed transfer").slice(0,500),updated_at:new Date().toISOString()}).eq("id",record.id);
  return reply(502,{error:"paystack_transfer_failed",detail:String(data.reason||data.message||"Paystack returned a failed transfer").slice(0,180)});
 }
 // The API response only acknowledges initiation. A signed webhook is the authority for final success.
 const {error:saveTransferError}=await db.from("paystack_driver_payout_records").update({status:"pending",transfer_code:data.transfer_code||null,updated_at:new Date().toISOString()}).eq("id",record.id).eq("status","initiating");
 if(saveTransferError)return reply(503,{error:"paystack_transfer_started_but_status_save_failed",reference});
 const {data:finalRecord,error:finalRecordError}=await db.from("paystack_driver_payout_records").select("status").eq("id",record.id).maybeSingle();
 if(finalRecordError||!finalRecord)return reply(503,{error:"paystack_transfer_status_lookup_failed",reference});
 return reply(200,{status:finalRecord.status,provider_status:status,reference,transfer_code:data.transfer_code||null,amount_cents:amount});
});
