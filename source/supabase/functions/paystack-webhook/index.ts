import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const response=(s:number,t:string)=>new Response(t,{status:s,headers:{"Content-Type":"text/plain","Cache-Control":"no-store"}});
function hex(bytes:ArrayBuffer){return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,"0")).join("");}
function equal(a:string,b:string){if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
async function verifySignature(req:Request,rawBytes:Uint8Array,apiSecret:string):Promise<boolean|"misconfigured">{
 const header=req.headers.get("Paystack-Signature");
 if(header){
  const configured=[Deno.env.get("PAYSTACK_WEBHOOK_SECRET"),Deno.env.get("PAYSTACK_WEBHOOK_SECRET_PREVIOUS")].filter((v):v is string=>Boolean(v));
  if(!configured.length||configured.some(v=>!v.startsWith("whsec_")))return "misconfigured";
  const fields=header.split(",").map(v=>v.trim());
  const timestamps=fields.filter(v=>v.startsWith("t="));
  const signatures=fields.filter(v=>v.startsWith("v1=")).map(v=>v.slice(3));
  if(timestamps.length!==1||!signatures.length)return false;
  const timestampText=timestamps[0].slice(2),timestamp=Number(timestampText);
  if(!/^[0-9]{9,12}$/.test(timestampText)||!Number.isSafeInteger(timestamp)||Math.abs(Math.floor(Date.now()/1000)-timestamp)>300)return false;
  const prefix=new TextEncoder().encode(timestampText+".");
  const payload=new Uint8Array(prefix.length+rawBytes.length);payload.set(prefix);payload.set(rawBytes,prefix.length);
  const parsed=signatures.map(value=>{const split=value.indexOf(":");return split>0?{keyId:value.slice(0,split),signature:value.slice(split+1)}:null;}).filter((v):v is {keyId:string;signature:string}=>Boolean(v));
  if(!parsed.length||parsed.length!==signatures.length||parsed.some(v=>!/^whk_[A-Za-z0-9_-]+$/.test(v.keyId)||!/^[0-9a-f]{128}$/.test(v.signature)))return false;
  for(const signingSecret of configured){
   const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(signingSecret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);
   const expected=hex(await crypto.subtle.sign("HMAC",key,payload));
   if(parsed.some(v=>equal(expected,v.signature)))return true;
  }
  return false;
 }
 const supplied=(req.headers.get("x-paystack-signature")||"").toLowerCase();
 if(!/^[0-9a-f]{128}$/.test(supplied))return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(apiSecret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);
 const digest=hex(await crypto.subtle.sign("HMAC",key,rawBytes));
 return equal(digest,supplied);
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return response(405,"Method not allowed");
 const secret=Deno.env.get("PAYSTACK_SECRET_KEY");if(!secret)return response(503,"Webhook secret unavailable");
 const configuredMode=Deno.env.get("PAYSTACK_MODE");
 if(!secret.startsWith("sk_test_")||(configuredMode&&configuredMode!=="sandbox"))return response(403,"Staging test mode required");
 const rawBytes=new Uint8Array(await req.arrayBuffer());if(rawBytes.byteLength>256000)return response(413,"Payload too large");
 const signatureValid=await verifySignature(req,rawBytes,secret);
 if(signatureValid==="misconfigured")return response(503,"Webhook signing secret unavailable");
 if(!signatureValid)return response(401,"Invalid signature");
 const raw=new TextDecoder().decode(rawBytes);
 let event:Record<string,any>;try{event=JSON.parse(raw)}catch{return response(400,"Invalid JSON");}
 const domain=String(event.data?.domain||event.domain||"").toLowerCase();
 if(domain==="live")return response(403,"Live Paystack event rejected by staging");
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!service)return response(503,"Backend unavailable");
 const emitTaxDocument=async(payload:Record<string,string>)=>{const endpoint=Deno.env.get("TAX_DOCUMENTS_API_URL"),secret=Deno.env.get("TAX_DOCUMENT_WEBHOOK_SECRET");if(!endpoint||!secret){console.error("Tax PDF event cannot run: TAX_DOCUMENTS_API_URL / TAX_DOCUMENT_WEBHOOK_SECRET not configured.");return false;}const body=JSON.stringify(payload);const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const signature=hex(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(body)));try{const result=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","x-tax-doc-signature":signature},body,signal:AbortSignal.timeout(15000)});if(!result.ok){console.error("Tax PDF generation failed",result.status,await result.text());return false;}return true;}catch(error){console.error("Tax PDF generation request failed",String(error));return false;}};
 const sendNotification=async(payload:Record<string,unknown>)=>{try{const response=await fetch(url+"/functions/v1/notification-dispatch",{method:"POST",headers:{Authorization:"Bearer "+service,apikey:Deno.env.get("SUPABASE_ANON_KEY")||"","Content-Type":"application/json"},body:JSON.stringify({action:"send",...payload})});if(!response.ok)console.error("Notification dispatch failed",response.status,await response.text());}catch(error){console.error("Notification dispatch unavailable",String(error));}};
 if(event.event==="charge.success"){
  const ref=String(event.data?.reference||"");const amount=Number(event.data?.amount),currency=String(event.data?.currency||"");
  if(!ref||!Number.isSafeInteger(amount)||amount<100||currency!=="ZAR")return response(400,"Invalid payment fields");
  const metadataOf=(value:any)=>{if(typeof value==="string"){try{return JSON.parse(value)}catch{return {}}}return value&&typeof value==="object"?value:{};};
  const waybillOf=(value:any):string|null=>{
   const metadata=metadataOf(value?.metadata);
   const fields=Array.isArray(metadata.custom_fields)?metadata.custom_fields:Array.isArray(value?.custom_fields)?value.custom_fields:[];
   const field=fields.find((item:any)=>item&&String(item.variable_name||"").toLowerCase()==="swifthaul_waybill");
   const candidate=field?.value??metadata.swifthaul_waybill??metadata.booking_waybill??value?.swifthaul_waybill??value?.booking_waybill;
   return typeof candidate==="string"&&/^SH-[A-F0-9-]{20,60}$/i.test(candidate.trim())?candidate.trim():null;
  };
  const verify=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(ref),{headers:{Authorization:"Bearer "+secret},signal:AbortSignal.timeout(12000)});
  const v=await verify.json().catch(()=>null);
  if(!verify.ok||v?.status!==true||v?.data?.status!=="success"||v?.data?.reference!==ref||v?.data?.currency!=="ZAR"||Number(v.data.amount)!==amount)return response(400,"Transaction verification failed");
  const membershipIdOf=(value:any):string|null=>{
   const metadata=metadataOf(value?.metadata);
   const fields=Array.isArray(metadata.custom_fields)?metadata.custom_fields:Array.isArray(value?.custom_fields)?value.custom_fields:[];
   const field=fields.find((item:any)=>item&&String(item.variable_name||"").toLowerCase()==="driver_membership_id");
   const candidate=field?.value??metadata.driver_membership_id??value?.driver_membership_id;
   return typeof candidate==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate.trim())?candidate.trim():null;
  };
  const eventMembershipId=membershipIdOf(event.data),verifiedMembershipId=membershipIdOf(v.data);
  if(eventMembershipId&&verifiedMembershipId&&eventMembershipId!==verifiedMembershipId)return response(400,"Webhook and verified membership IDs do not match");
  const membershipId=eventMembershipId||verifiedMembershipId;
  if(membershipId){
   const {data:m,error:lookupError}=await db.from("driver_memberships").select("id,plan,amount_cents,status,provider,provider_payment_id").eq("id",membershipId).maybeSingle();
   if(lookupError)return response(503,"Membership lookup failed");
   if(!m)return response(404,"Membership reference not found");
   if(m.provider!=="paystack")return response(409,"Membership payment provider mismatch");
   const expected=m.plan==="monthly"?25000:m.plan==="yearly"?180000:0;
   if(!expected||Number(m.amount_cents)!==expected||amount!==expected)return response(400,"Membership amount mismatch");
   if(m.status==="active"&&m.provider_payment_id===ref)return response(200,"OK");
   if(m.status!=="pending"||m.provider_payment_id)return response(409,"Membership is no longer pending");
   const {data:applied,error:applyError}=await db.rpc("apply_paystack_driver_membership",{p_membership_id:membershipId,p_reference:ref,p_amount_cents:amount});
   if(applyError){console.error("Paystack membership activation failed",applyError.message);return response(503,"Membership activation could not be saved");}
   if(applied!==true)return response(409,"Membership payment is no longer eligible");
   return response(200,"OK");
  }
  const eventWaybill=waybillOf(event.data);
  const verifiedWaybill=waybillOf(v.data);
  if(eventWaybill&&verifiedWaybill&&eventWaybill!==verifiedWaybill)return response(400,"Webhook and verified waybills do not match");
  const waybill=eventWaybill||verifiedWaybill;
  const {data:byReference,error:refError}=await db.from("payment_transactions").select("id,amount,status,booking_waybill,provider_reference").eq("provider","paystack").eq("provider_reference",ref).maybeSingle();
  if(refError)return response(503,"Payment lookup failed");
  let p=byReference;
  if(!p){
   if(!waybill)return response(400,"SwiftHaul Waybill custom field is missing or invalid");
   const {data:pending,error:pendingError}=await db.from("payment_transactions").select("id,amount,status,booking_waybill,provider_reference").eq("provider","paystack").eq("booking_waybill",waybill).eq("status","pending").maybeSingle();
   if(pendingError)return response(503,"Pending payment lookup failed");
   if(!pending)return response(404,"No pending SwiftHaul payment matches this waybill");
   p=pending;
  }
  if(waybill&&waybill!==p.booking_waybill)return response(400,"Verified waybill does not match pending booking");
  if(Math.round(Number(p.amount)*100)!==amount)return response(400,"Payment amount mismatch");
  if(p.status==="complete"){if(p.provider_reference!==ref)return response(409,"A separate payment reference already completed for this booking");const generated=await emitTaxDocument({event:"charge.success",reference:ref,waybill:String(p.booking_waybill)});return generated?response(200,"OK"):response(503,"Payment saved; tax document generation will retry.");}
  const {data:applied,error}=await db.rpc("apply_paystack_payment",{p_payment_id:p.id,p_reference:ref,p_amount_cents:amount,p_payload:{event:"charge.success",reference:ref,amount,currency}});
  if(error){console.error("Paystack payment apply failed",error.message);return response(503,"Payment confirmation could not be saved");}
  if(applied!==true)return response(409,"Payment is no longer eligible");
  const generated=await emitTaxDocument({event:"charge.success",reference:ref,waybill:String(p.booking_waybill)});
  return generated?response(200,"OK"):response(503,"Payment saved; tax document generation will retry.");
 }
 if(["refund.pending","refund.processing","refund.needs-attention","refund.processed","refund.failed"].includes(event.event)){
  const refundReference=String(event.data?.refund_reference||event.data?.reference||"");
  const transactionReference=String(event.data?.transaction_reference||event.data?.transaction?.reference||"");
  const eventAmount=Number(event.data?.amount||0);
  const status=event.event==="refund.pending"?"pending":event.event==="refund.processing"?"processing":event.event==="refund.needs-attention"?"needs-attention":event.event==="refund.processed"?"processed":"failed";
  let recordQuery=db.from("paystack_refund_records").select("id,refund_request_id,waybill,transaction_reference,amount_cents,refund_reference");
  if(refundReference)recordQuery=recordQuery.eq("refund_reference",refundReference);
  else if(transactionReference&&Number.isSafeInteger(eventAmount)&&eventAmount>0)recordQuery=recordQuery.eq("transaction_reference",transactionReference).eq("amount_cents",eventAmount).in("status",["initiating","pending","processing","needs-attention"]).order("created_at",{ascending:false}).limit(1);
  else return response(400,"Missing refund reference and transaction match");
  const {data:record,error:recordError}=await recordQuery.maybeSingle();
  if(recordError)return response(503,"Refund record lookup failed");
  if(!record)return response(200,"Unknown refund reference ignored");
  const {error:updateError}=await db.from("paystack_refund_records").update({status,provider_refund_id:event.data?.id||null,failure_message:status==="failed"?String(event.data?.message||event.data?.reason||"Refund failed").slice(0,500):null,updated_at:new Date().toISOString()}).eq("id",record.id);
  if(updateError)return response(503,"Refund status update failed");
  const effectiveRefundReference=refundReference||record.refund_reference;
  if(status==="processed"){
   const {data:payment,error:paymentError}=await db.from("payment_transactions").select("amount").eq("booking_waybill",record.waybill).eq("provider","paystack").eq("provider_reference",record.transaction_reference).maybeSingle();
   if(paymentError)return response(503,"Original payment lookup failed");
   const full=payment&&Number(record.amount_cents)>=Math.round(Number(payment.amount)*100);
   if(full){
    const {error:bookingError}=await db.from("customer_bookings").update({refunded_at:new Date().toISOString()}).eq("waybill",record.waybill).is("refunded_at",null);
    if(bookingError)return response(503,"Booking refund status update failed");
    const {error:paymentUpdateError}=await db.from("payment_transactions").update({status:"refunded",refunded_at:new Date().toISOString(),refund_reference:effectiveRefundReference,updated_at:new Date().toISOString()}).eq("booking_waybill",record.waybill).eq("provider","paystack").eq("provider_reference",record.transaction_reference);
    if(paymentUpdateError)return response(503,"Payment refund status update failed");
   }else{
    const {error:paymentUpdateError}=await db.from("payment_transactions").update({refund_reference:refundReference,updated_at:new Date().toISOString()}).eq("booking_waybill",record.waybill).eq("provider","paystack").eq("provider_reference",record.transaction_reference);
    if(paymentUpdateError)return response(503,"Partial refund audit update failed");
   }
   const {error:requestUpdateError}=await db.from("booking_refund_requests").update({status:"completed",provider_reference:effectiveRefundReference,updated_at:new Date().toISOString()}).eq("id",record.refund_request_id);
   if(requestUpdateError)return response(503,"Refund request completion update failed");
  }
  return response(200,"OK");
 }
 if(["transfer.success","transfer.failed","transfer.reversed"].includes(event.event)){
  const ref=String(event.data?.reference||"");const code=String(event.data?.transfer_code||"");
  if(!ref)return response(400,"Missing transfer reference");
  const transferStatus=event.event==="transfer.success"?"success":event.event==="transfer.reversed"?"reversed":"failed";
  const {data:driverTransfer,error:driverTransferError}=await db.from("paystack_driver_payout_records").select("id,payout_request_id,amount_cents,status").eq("reference",ref).maybeSingle();
  if(driverTransferError)return response(503,"Driver payout lookup failed");
  if(driverTransfer){
   const now=new Date().toISOString();
   const {data:request,error:requestError}=await db.from("driver_payout_requests").select("id,driver_user_id,status,admin_reference").eq("id",driverTransfer.payout_request_id).maybeSingle();
   if(requestError||!request)return response(503,"Driver payout request lookup failed");
   if(driverTransfer.status==="reversed"&&transferStatus!=="reversed")return response(200,"Driver payout reversal already finalized");
   if(transferStatus==="success"){
    if(driverTransfer.status==="reversed")return response(200,"Driver payout reversal already finalized");
    const {error:transferUpdateError}=await db.from("paystack_driver_payout_records").update({status:"success",transfer_code:code||null,failure_message:null,updated_at:now}).eq("id",driverTransfer.id);
    if(transferUpdateError)return response(503,"Driver payout event could not be saved");
    if(request.status==="rejected"){
     const {data:rejectionRelease,error:releaseLookupError}=await db.from("driver_earnings_ledger").select("id").eq("event_key","payout-release:"+request.id).maybeSingle();
     if(releaseLookupError)return response(503,"Rejected payout reserve lookup failed");
     if(rejectionRelease){
      const {error:reserveError}=await db.from("driver_earnings_ledger").insert({driver_user_id:request.driver_user_id,event_key:"paystack-payout-late-success-reserve:"+ref,event_type:"payout_reserved",amount_cents:-driverTransfer.amount_cents,payout_request_id:request.id,description:"Re-reserved earnings because Paystack confirmed a transfer after payout rejection"});
      if(reserveError&&!String(reserveError.message||"").toLowerCase().includes("duplicate"))return response(503,"Driver payout reserve could not be restored");
     }
    }
    const {error:requestUpdateError}=await db.from("driver_payout_requests").update({status:"paid",admin_reference:ref,paid_at:now,reviewed_at:now}).eq("id",request.id).in("status",["approved","paid","rejected"]);
    if(requestUpdateError)return response(503,"Driver payout request could not be completed");
    const {error:queueSuccessError}=await db.from("driver_delivery_payout_queue").update({
     status:"paid",transfer_reference:ref,transfer_code:code||null,paid_at:now,
     failure_message:null,hold_reason:null,updated_at:now
    }).eq("payout_request_id",request.id).in("status",["initiating","pending"]);
    if(queueSuccessError)return response(503,"Driver delivery payout queue could not be completed");
    return response(200,"OK");
   }
   if(driverTransfer.status==="success"&&transferStatus==="failed")return response(200,"Successful payout record retained; failure event ignored");
   const {error:transferUpdateError}=await db.from("paystack_driver_payout_records").update({status:transferStatus,transfer_code:code||null,failure_message:String(event.data?.reason||event.data?.message||"Transfer failed").slice(0,500),updated_at:now}).eq("id",driverTransfer.id);
   if(transferUpdateError)return response(503,"Driver payout event could not be saved");
   const queueStatus=transferStatus==="reversed"?"reversed":"failed";
   const {error:queueFailureError}=await db.from("driver_delivery_payout_queue").update({
    status:queueStatus,transfer_reference:ref,transfer_code:code||null,
    failure_message:String(event.data?.reason||event.data?.message||"Transfer "+transferStatus).slice(0,500),
    updated_at:now
   }).eq("payout_request_id",request.id).in("status",["initiating","pending"]);
   if(queueFailureError)return response(503,"Driver delivery payout queue status could not be saved");
   if(transferStatus==="reversed"&&request.status==="paid"&&request.admin_reference===ref){
    const {error:requestUpdateError}=await db.from("driver_payout_requests").update({status:"approved",admin_reference:null,paid_at:null,reviewed_at:now}).eq("id",request.id).eq("status","paid");
    if(requestUpdateError)return response(503,"Reversed payout could not be reopened for review");
   }
   // Keep the payout amount reserved while a transfer fails or is reversed.
   // The same reservation is reused for retries and is released only if Admin rejects the request.
   return response(200,"OK");
  }
  const status=event.event==="transfer.success"?"success":"failed";
  const {data:applied,error}=await db.rpc("apply_paystack_payout_event",{p_reference:ref,p_status:status,p_transfer_code:code||null,p_failure_reason:String(event.data?.reason||event.data?.message||"Transfer failed")});
  if(error){console.error("Paystack payout webhook update failed",error.message);return response(503,"Payout update failed");}
  if(applied!==true){
   const {data:fleetTransfer,error:fleetLookupError}=await db.from("fleet_payout_transfers").select("id,status").eq("reference",ref).maybeSingle();
   if(fleetLookupError){console.error("Fleet payout lookup failed",fleetLookupError.message);return response(503,"Fleet payout lookup failed");}
   if(!fleetTransfer)return response(404,"Payout reference not found");
   const {error:fleetUpdateError}=await db.from("fleet_payout_transfers").update({status,transfer_code:code||null,failure_reason:status==="failed"?String(event.data?.reason||event.data?.message||"Transfer failed"):null,updated_at:new Date().toISOString()}).eq("id",fleetTransfer.id);
   if(fleetUpdateError){console.error("Fleet payout status update failed",fleetUpdateError.message);return response(503,"Fleet payout update failed");}
  }
  if(status==="success"){
   const generated=await emitTaxDocument({event:"transfer.success",reference:ref});if(!generated)return response(503,"Payout saved; remittance generation will retry.");
   const {data:payout,error:payoutError}=await db.from("driver_payouts").select("driver_id,amount_zar,reference").eq("reference",ref).maybeSingle();
   if(payoutError)console.error("Payout notification lookup failed",payoutError.message);
   else if(payout){
    const [{data:driver},{data:user}]=await Promise.all([
     db.from("driver_profiles").select("phone").eq("user_id",payout.driver_id).maybeSingle(),
     db.from("user_profiles").select("full_name").eq("id",payout.driver_id).maybeSingle()
    ]);
    if(driver?.phone)await sendNotification({event_type:"payout_success",recipient_type:"driver",recipient_phone:driver.phone,payload_json:{amount_zar:Number(payout.amount_zar).toFixed(2),reference:payout.reference,driver_first_name:String(user?.full_name||"").split(/\\s+/)[0]}});
   }
  }
  return response(200,"OK");
 }
 return response(200,"Event ignored");
});