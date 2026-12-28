import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-swifthaul-signature","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const norm=(v:string)=>v.toLowerCase().replace(/bank|limited|ltd/g,"").replace(/[^a-z0-9]/g,"");
const bankAlias=(value:string)=>{
  const key=norm(value);
  if(key.includes("firstnational")||key.includes("fnb"))return "fnb";
  if(key.includes("tyme"))return "tymebank";
  return key;
};
async function ps(path:string,key:string,init:RequestInit={}){
  const response=await fetch("https://api.paystack.co"+path,{
    ...init,
    headers:{Authorization:"Bearer "+key,Accept:"application/json","Content-Type":"application/json",...(init.headers||{})},
    signal:AbortSignal.timeout(15000)
  });
  const json=await response.json().catch(()=>null);
  return {ok:response.ok&&json?.status===true,status:response.status,data:json?.data,message:String(json?.message||"Paystack request failed")};
}
function fromB64(value:string){return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
function hex(bytes:ArrayBuffer){return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,"0")).join("");}
async function decryptGcm(cipher:string,keyText:string){const parts=cipher.split(":");if(parts.length!==3||parts[0]!=="v1")throw new Error("encrypted_pii_invalid");const key=await crypto.subtle.importKey("raw",fromB64(keyText),{name:"AES-GCM"},false,["decrypt"]);const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(parts[1]),tagLength:128},key,fromB64(parts[2]));return new TextDecoder().decode(plain);}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers});
  if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
  const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),paystack=Deno.env.get("PAYSTACK_SECRET_KEY");
  if(!url||!service||!paystack)return reply(503,{error:"worker_configuration_unavailable"});
  const configuredMode=Deno.env.get("PAYSTACK_MODE");
  if(!paystack.startsWith("sk_test_")||(configuredMode&&configuredMode!=="sandbox"))return reply(403,{error:"staging_test_key_required"});
  let body:Record<string,any>;
  try{body=await req.json();}catch{return reply(400,{error:"invalid_json"});}
  const driverId=String(body.driver_user_id||""),queueId=String(body.trigger_queue_id||"");
  const signature=(req.headers.get("x-swifthaul-signature")||"").trim();
  if(!/^[0-9a-f-]{36}$/i.test(driverId)||!/^[0-9a-f-]{36}$/i.test(queueId)||!signature)
    return reply(400,{error:"invalid_worker_trigger"});
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:valid,error:verifyError}=await db.rpc("verify_swifthaul_delivery_payout_signature",{
    p_driver_user_id:driverId,p_queue_id:queueId,p_signature:signature
  });
  if(verifyError||valid!==true)return reply(401,{error:"invalid_internal_signature"});
  const {data:batch,error:claimError}=await db.rpc("claim_driver_delivery_payout_batch",{
    p_driver_user_id:driverId,p_trigger_queue_id:queueId
  });
  if(claimError){console.error("Automatic payout batch claim failed",claimError.message);return reply(503,{error:"payout_batch_claim_failed"});}
  if(batch?.status!=="ready")return reply(200,{success:true,...(batch||{status:"no_work"})});

  const requestId=String(batch.payout_request_id||"");
  let recordId:string|null=null;
  const failBatch=async(message:string)=>{
    const now=new Date().toISOString();
    if(recordId)await db.from("paystack_driver_payout_records").update({
      status:"failed",failure_message:message.slice(0,500),updated_at:now
    }).eq("id",recordId).in("status",["initiating","pending"]);
    await db.from("driver_delivery_payout_queue").update({
      status:"failed",failure_message:message.slice(0,500),updated_at:now
    }).eq("payout_request_id",requestId).in("status",["initiating","pending"]);
  };
  try{
    const {data:request,error:requestError}=await db.from("driver_payout_requests")
      .select("id,driver_user_id,amount_cents,bank_name,account_holder,account_number_aesgcm,account_type,branch_code,status,request_source")
      .eq("id",requestId).maybeSingle();
    if(requestError||!request||request.status!=="approved"||request.request_source!=="delivery_auto")
      throw new Error("automatic_payout_request_not_ready");
    const amount=Number(request.amount_cents);
    if(!Number.isSafeInteger(amount)||amount<1000)throw new Error("automatic_payout_amount_below_minimum");
    if(typeof request.account_number_aesgcm!=="string"||!request.account_number_aesgcm.startsWith("v1:"))
      throw new Error("encrypted_bank_account_unavailable");
    const {data:keyText,error:keyError}=await db.rpc("get_driver_pii_aes256_gcm_key");
    if(keyError||typeof keyText!=="string")throw new Error("payout_encryption_key_unavailable");
    let accountNumber:string;
    try{accountNumber=await decryptGcm(request.account_number_aesgcm,keyText);}
    catch{throw new Error("encrypted_bank_account_invalid");}
    if(!/^[0-9]{6,20}$/.test(accountNumber))throw new Error("decrypted_bank_account_invalid");
    const {data:driver,error:driverError}=await db.from("driver_profiles")
      .select("identity_type,sa_id_number_aesgcm,passport_number_aesgcm")
      .eq("user_id",driverId).maybeSingle();
    if(driverError||!driver)throw new Error("driver_identity_profile_unavailable");
    const documentType=driver.identity_type==="sa_citizen"?"identityNumber":driver.identity_type==="foreign_national"?"passportNumber":null;
    const encryptedDocument=driver.identity_type==="sa_citizen"?driver.sa_id_number_aesgcm:driver.identity_type==="foreign_national"?driver.passport_number_aesgcm:null;
    if(!documentType||typeof encryptedDocument!=="string"||!encryptedDocument.startsWith("v1:"))throw new Error("verified_identity_for_bank_validation_required_manual_review");
    let documentNumber:string;
    try{documentNumber=await decryptGcm(encryptedDocument,keyText);}
    catch{throw new Error("verified_identity_for_bank_validation_unavailable");}
    if(!documentNumber||documentNumber.length>32)throw new Error("verified_identity_for_bank_validation_unavailable");
    const banks=await ps("/bank?country=south%20africa&currency=ZAR&enabled_for_verification=true&perPage=100",paystack);
    if(!banks.ok||!Array.isArray(banks.data))throw new Error("paystack_verifiable_bank_list_unavailable");
    const bank=banks.data.find((item:any)=>bankAlias(String(item.name||""))===bankAlias(String(request.bank_name||""))&&String(item.code||"").length>0);
    if(!bank||!Array.isArray(bank.supported_types)||!bank.supported_types.some((v:any)=>String(v).toLowerCase()==="personal"))throw new Error("south_african_bank_validation_unsupported_manual_review_required");
    let validation:any;
    try{validation=await ps("/bank/validate",paystack,{method:"POST",body:JSON.stringify({bank_code:String(bank.code),country_code:"ZA",account_number:accountNumber,account_name:String(request.account_holder),account_type:"personal",document_type:documentType,document_number:documentNumber})});}
    catch{throw new Error("paystack_bank_validation_unavailable");}
    if(!validation.ok||!validation.data)throw new Error("paystack_bank_validation_unavailable");
    if(validation.data.verified!==true||validation.data.accountHolderMatch!==true||validation.data.accountOpen!==true||validation.data.accountAcceptsCredits!==true)throw new Error("bank_account_verification_failed_manual_review_required");
    const recipientResult=await ps("/transferrecipient",paystack,{method:"POST",body:JSON.stringify({
      type:"basa",name:request.account_holder,account_number:accountNumber,bank_code:String(bank.code),
      currency:"ZAR",description:"SwiftHaul automatic completed delivery payout"
    })});
    if(!recipientResult.ok||!recipientResult.data?.recipient_code)
      throw new Error("paystack_recipient_creation_failed: "+recipientResult.message.slice(0,160));
    const recipient=String(recipientResult.data.recipient_code);

    const reference="shad_"+requestId.replaceAll("-","").slice(0,24)+"_1";
    const {data:record,error:recordError}=await db.from("paystack_driver_payout_records").insert({
      payout_request_id:requestId,attempt_number:1,driver_user_id:driverId,reference,
      recipient_code:recipient,amount_cents:amount,currency:"ZAR",status:"initiating",initiated_by:null
    }).select("id").single();
    if(recordError||!record)throw new Error("payout_transfer_record_creation_failed");
    recordId=record.id;

    const transfer=await ps("/transfer",paystack,{method:"POST",body:JSON.stringify({
      source:"balance",amount,recipient,reference,
      reason:"SwiftHaul verified completed delivery payout batch",currency:"ZAR"
    })});
    if(!transfer.ok)throw new Error("paystack_transfer_failed: "+transfer.message.slice(0,180));
    const providerStatus=String(transfer.data?.status||"pending").toLowerCase();
    if(providerStatus==="failed")throw new Error(String(transfer.data?.reason||transfer.data?.message||"Paystack transfer failed").slice(0,180));
    const transferCode=transfer.data?.transfer_code?String(transfer.data.transfer_code):null;
    const now=new Date().toISOString();
    const {error:recordUpdateError}=await db.from("paystack_driver_payout_records").update({
      status:"pending",transfer_code:transferCode,updated_at:now
    }).eq("id",recordId).eq("status","initiating");
    if(recordUpdateError)throw new Error("transfer_started_but_record_update_failed");
    const {error:queueUpdateError}=await db.from("driver_delivery_payout_queue").update({
      status:"pending",transfer_reference:reference,transfer_code:transferCode,updated_at:now
    }).eq("payout_request_id",requestId).eq("status","initiating");
    if(queueUpdateError)throw new Error("transfer_started_but_queue_update_failed");
    return reply(200,{success:true,status:"pending",payout_request_id:requestId,reference,amount_cents:amount,waybill_count:Number(batch.waybill_count||0)});
  }catch(error){
    const message=String(error instanceof Error?error.message:error).slice(0,500);
    await failBatch(message);
    console.error("Automatic delivery payout held for review",message);
    return reply(502,{success:false,status:"failed",payout_request_id:requestId,error:"automatic_delivery_payout_failed",detail:message.slice(0,180)});
  }
});
