import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(s:number,b:Record<string,unknown>)=>new Response(JSON.stringify(b),{status:s,headers});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 const token=(req.headers.get("Authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1];if(!token)return reply(401,{error:"missing_bearer_token"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),secret=Deno.env.get("PAYSTACK_SECRET_KEY");
 if(!url||!anon||!service)return reply(500,{error:"server_configuration_error"});
 if(!secret)return reply(503,{error:"paystack_secret_not_configured"});
 // Staging must never initialize a live charge.
 const configuredMode=Deno.env.get("PAYSTACK_MODE");
 if(!secret.startsWith("sk_test_")||(configuredMode&&configuredMode!=="sandbox"))return reply(503,{error:"staging_requires_paystack_test_mode"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}}),{data:u,error:ue}=await auth.auth.getUser(token);
 if(ue||!u.user)return reply(401,{error:"invalid_session"});
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const ownerHash=u.user.id;
 const {data:profile,error:pe}=await db.from("user_profiles").select("role,account_status").eq("id",u.user.id).maybeSingle();
 if(pe||!profile)return reply(403,{error:"active_customer_account_required"});
 if(profile.role!=="customer"||profile.account_status!=="active")return reply(403,{error:"active_customer_account_required"});
 let body:Record<string,unknown>;try{body=await req.json()}catch{return reply(400,{error:"invalid_json"})}
 if(typeof body.waybill!=="string"||body.waybill.length>100)return reply(400,{error:"booking_reference_required"});
 const {data:b,error:be}=await db.from("customer_bookings").select("waybill,owner_hash,price,customer_total_cents,paid_at,refunded_at,status,counter_offer_status,payment_method").eq("waybill",body.waybill).eq("owner_hash",ownerHash).maybeSingle();
 if(be||!b)return reply(404,{error:"booking_not_found"});
 if(b.status!=="accepted")return reply(409,{error:"driver_acceptance_required_before_payment"});
 if(b.paid_at||b.refunded_at||["cancelled","delivered"].includes(b.status)||b.counter_offer_status==="pending")return reply(409,{error:"booking_not_payable"});
 if(b.payment_method==="cash")return reply(409,{error:"cash_payment_already_selected"});
 if(!["dispatch","card"].includes(String(b.payment_method)))return reply(409,{error:"booking_payment_choice_not_available"});
 const amountCents=b.customer_total_cents==null?Math.round(Number(b.price)*100):Number(b.customer_total_cents);
 if(!Number.isSafeInteger(amountCents)||amountCents<100||amountCents>100000000)return reply(422,{error:"invalid_booking_amount"});
 const {data:pendingPayments,error:pendingError}=await db.from("payment_transactions")
   .select("id,provider,provider_reference,amount,paystack_access_code")
   .eq("booking_waybill",b.waybill).eq("status","pending").limit(1);
 if(pendingError)return reply(503,{error:"pending_payment_lookup_failed"});
 if(pendingPayments?.length){
   const pending=pendingPayments[0];
   if(pending.provider!=="paystack"||Math.round(Number(pending.amount)*100)!==amountCents)
     return reply(409,{error:"another_payment_is_pending_contact_dispatch_if_needed"});
   if(!pending.provider_reference)
     return reply(409,{error:"existing_paystack_payment_reference_missing_contact_dispatch"});
   // Never reuse a saved checkout access code. First ask Paystack for the
   // authoritative state of the original reference to prevent duplicate charges.
   let verification:Response;
   let verified:any=null;
   try{
     verification=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(pending.provider_reference),{
       headers:{Authorization:"Bearer "+secret},signal:AbortSignal.timeout(12000)
     });
     verified=await verification.json().catch(()=>null);
   }catch(error){
     console.error("Existing Paystack payment verification outcome is unknown",String(error));
     return reply(503,{error:"existing_paystack_payment_could_not_be_verified_retry_later",reconciliation_required:true,reference:pending.provider_reference});
   }
   if(!verification.ok||verified?.status!==true||verified?.data?.reference!==pending.provider_reference)
     return reply(503,{error:"existing_paystack_payment_could_not_be_verified_retry_later",reconciliation_required:true,reference:pending.provider_reference});
   const providerStatus=String(verified.data.status||"").toLowerCase();
   if(providerStatus==="success"){
     if(verified.data.currency!=="ZAR"||Number(verified.data.amount)!==amountCents)
       return reply(409,{error:"verified_paystack_payment_details_do_not_match_contact_dispatch"});
     const {data:applied,error:applyError}=await db.rpc("apply_paystack_payment",{
       p_payment_id:pending.id,p_reference:pending.provider_reference,p_amount_cents:amountCents,
       p_payload:{source:"customer_checkout_recovery",reference:pending.provider_reference,status:providerStatus,currency:verified.data.currency,amount:verified.data.amount}
     });
     if(applyError)return reply(503,{error:"payment_verified_but_booking_confirmation_needs_retry"});
     if(applied!==true)return reply(409,{error:"payment_verified_booking_state_changed_refresh_bookings"});
     return reply(200,{provider:"paystack",payment_confirmed:true,mode:"sandbox"});
   }
   if(!["abandoned","failed"].includes(providerStatus))
     return reply(409,{error:"existing_paystack_payment_is_still_processing_do_not_start_another_payment"});
   // Paystack confirms the old attempt is terminal and unsuccessful. Retire
   // it before creating a new unique reference; the pending-per-booking index
   // prevents concurrent checkout attempts.
   const {data:retired,error:retireError}=await db.from("payment_transactions")
     .update({status:"failed",updated_at:new Date().toISOString(),raw_itn:{source:"checkout_recovery",verified_status:providerStatus,reference:pending.provider_reference}})
     .eq("id",pending.id).eq("status","pending").select("id").maybeSingle();
   if(retireError||!retired)return reply(409,{error:"payment_attempt_changed_refresh_bookings_before_retry"});
 }
 const mode="sandbox";
 const reference="SH-"+crypto.randomUUID();
 const callback=Deno.env.get("SWIFTHAUL_CUSTOMER_URL");
 if(!callback)return reply(503,{error:"customer_return_url_not_configured"});
 const {data:choiceSaved,error:choiceError}=await db.from("customer_bookings").update({payment_method:"card"})
   .eq("waybill",b.waybill).eq("owner_hash",ownerHash).eq("status","accepted")
   .in("payment_method",["dispatch","card"]).is("paid_at",null).select("waybill").maybeSingle();
 if(choiceError)return reply(503,{error:"payment_choice_save_failed"});
 if(!choiceSaved)return reply(409,{error:"booking_payment_choice_changed_refresh_and_retry"});
 const {data:created,error:ce}=await db.from("payment_transactions").insert({owner_id:u.user.id,booking_waybill:b.waybill,provider:"paystack",m_payment_id:reference,provider_reference:reference,amount:amountCents/100,currency:"ZAR",status:"pending",payment_mode:mode}).select("id").single();
 if(ce||!created){
   await db.from("customer_bookings").update({payment_method:"dispatch"}).eq("waybill",b.waybill).eq("status","accepted").eq("payment_method","card").is("paid_at",null);
   return reply(503,{error:"payment_record_create_failed"});
 }
 let response:Response|undefined,payload:any=null;
 try{
   response=await fetch("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{"Authorization":"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({email:u.user.email,amount:amountCents,currency:"ZAR",reference,callback_url:callback+"?payment=paystack_return&reference="+encodeURIComponent(reference),metadata:{booking_waybill:b.waybill,payment_id:created.id,platform:"swifthaul_sa"}}),signal:AbortSignal.timeout(15000)});
   payload=await response.json().catch(()=>null);
 }catch(error){
   // The request may have reached Paystack even if the network response was lost.
   // Keep this exact reference pending so the next request verifies it before retrying.
   console.error("Paystack initialization response is ambiguous",String(error));
   return reply(503,{error:"paystack_initialization_unconfirmed",reference,reconciliation_required:true,message:"Your payment request may have reached Paystack. Do not start another payment. Retry checkout to verify the original reference, or contact SwiftHaul Support if the status remains unresolved."});
 }
 const checkoutUrl=String(payload?.data?.authorization_url||"");
 let checkoutHost="";try{checkoutHost=new URL(checkoutUrl).hostname;}catch{}
 if(!response.ok||payload?.status!==true||payload?.data?.reference!==reference||!/^https:\/\//i.test(checkoutUrl)||checkoutHost!=="checkout.paystack.com"){
   // Even an error response can follow a provider-side acceptance. Do not mark
   // the payment failed or reset the booking choice until verification proves
   // the reserved reference is terminal and unsuccessful.
   console.error("Paystack initialization was not confirmed",response.status);
   return reply(503,{error:"paystack_initialization_unconfirmed",reference,reconciliation_required:true,message:"Your payment request may have reached Paystack. Do not start another payment. Retry checkout to verify the original reference, or contact SwiftHaul Support if the status remains unresolved."});
 }
 const {data:checkoutSaved,error:checkoutSaveError}=await db.from("payment_transactions").update({paystack_access_code:payload.data.access_code,provider_reference:reference,updated_at:new Date().toISOString()}).eq("id",created.id).eq("status","pending").select("id").maybeSingle();
 if(checkoutSaveError||!checkoutSaved){
   console.error("Paystack checkout details could not be saved",checkoutSaveError?.message||"pending payment row was not updated");
   return reply(503,{error:"paystack_checkout_saved_pending_reconciliation",reference,reconciliation_required:true,message:"Paystack created a checkout request, but SwiftHaul could not save its checkout details. Do not start another payment. Retry checkout to verify this reference or contact Support."});
 }
 return reply(200,{provider:"paystack",currency:"ZAR",amount_cents:amountCents,reference,authorization_url:checkoutUrl,access_code:payload.data.access_code,mode});
});