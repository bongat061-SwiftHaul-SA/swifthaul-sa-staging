import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:cors});
const today=()=>new Date().toISOString().slice(0,10);
const htmlSafe=(v:unknown)=>String(v??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch));
async function notifyDriver(admin:any,url:string,service:string,userId:string,title:string,message:string,eventType:"document_rejected"|"driver_application_status",payload:Record<string,unknown>={}){
 const now=new Date().toISOString();
 const {error:inAppError}=await admin.from("driver_onboarding_notifications").insert({driver_user_id:userId,notification_type:eventType+"_"+crypto.randomUUID(),title,message});
 if(inAppError)console.error("Driver in-app notification failed",inAppError.message);
 const {data:account,error:accountError}=await admin.auth.admin.getUserById(userId);
 if(accountError)console.error("Driver notification email lookup failed",accountError.message);
 const email=account?.user?.email||"";
 const key=Deno.env.get("RESEND_API_KEY"),from=Deno.env.get("DRIVER_EMAIL_FROM")||Deno.env.get("AUTH_EMAIL_FROM")||"SwiftHaul SA <onboarding@resend.dev>";
 let emailSent=false;
 if(key&&email){
  try{const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({from,to:[email],subject:title,html:"<div style='font-family:Arial,sans-serif;color:#202833'><h2>"+htmlSafe(title)+"</h2><p>"+htmlSafe(message)+"</p><p><a href='https://swifthaul-sa.co.za/driver'>Open SwiftHaul Driver</a></p></div>"})});if(!r.ok)throw new Error("resend_"+r.status);emailSent=true;}catch(e){console.error("Driver status email failed",String(e));}
 }
 try{const r=await fetch(url+"/functions/v1/push-notifications",{method:"POST",headers:{"Authorization":"Bearer "+service,"apikey":service,"Content-Type":"application/json"},body:JSON.stringify({action:"send",user_id:userId,title,body:message,url:"./index.html?page=account",tag:eventType+"-"+userId})});if(!r.ok)console.error("Driver status push failed",r.status,await r.text());}catch(e){console.error("Driver status push failed",String(e));}
 const {data:application}=await admin.from("driver_onboarding_applications").select("whatsapp_transactional_consent").eq("driver_user_id",userId).maybeSingle();
 if(application?.whatsapp_transactional_consent===true){
  const {data:driver}=await admin.from("driver_profiles").select("phone").eq("user_id",userId).maybeSingle();
  if(driver?.phone){
   try{const r=await fetch(url+"/functions/v1/notification-dispatch",{method:"POST",headers:{"Authorization":"Bearer "+service,"apikey":service,"Content-Type":"application/json"},body:JSON.stringify({action:"send",event_type:eventType,recipient_type:"driver",recipient_phone:driver.phone,payload_json:{title,message,...payload}})});if(!r.ok)console.error("Driver WhatsApp notification failed",r.status,await r.text());}
   catch(e){console.error("Driver WhatsApp notification failed",String(e));}
  }
 }
 return {email_sent:emailSent};
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(!["GET","POST"].includes(req.method))return reply(405,{error:"method_not_allowed"});
 const token=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];if(!token)return reply(401,{error:"missing_bearer_token"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return reply(500,{error:"server_configuration_error"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:authResult,error:authError}=await auth.auth.getUser(token);
 if(authError||!authResult.user)return reply(401,{error:"invalid_or_expired_session"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:actor,error:actorError}=await admin.from("user_profiles").select("role,account_status").eq("id",authResult.user.id).maybeSingle();
 if(actorError)return reply(500,{error:"profile_lookup_failed"});
 if(!actor||actor.role!=="admin"||actor.account_status!=="active")return reply(403,{error:"administrator_access_required"});
 const fromB64=(v:string)=>Uint8Array.from(atob(v),x=>x.charCodeAt(0));
 const decryptGcm=async(cipher:string|null)=>{if(!cipher)return null;const parts=cipher.split(":");if(parts.length!==3||parts[0]!=="v1")throw new Error("driver_gcm_ciphertext_invalid");const {data:keyText,error:keyError}=await admin.rpc("get_driver_pii_aes256_gcm_key");if(keyError||typeof keyText!=="string")throw new Error("driver_gcm_key_unavailable");const key=await crypto.subtle.importKey("raw",fromB64(keyText),{name:"AES-GCM"},false,["decrypt"]);const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(parts[1]),tagLength:128},key,fromB64(parts[2]));return new TextDecoder().decode(plain);};
 const decrypt=async(cipher:string|null,fallback:unknown)=>{
  if(!cipher)return fallback??{};
  const {data,error}=await admin.rpc("decrypt_driver_pii",{p_ciphertext:cipher});
  if(error||typeof data!=="string")throw new Error("driver_pii_decryption_failed");
  try{return JSON.parse(data);}catch{return {};}
 };
 if(req.method==="GET"){
  const {data:drivers,error}=await admin.from("driver_profiles")
   .select("user_id,phone,license_number,license_expiry,vehicle_type,vehicle_registration,verification_status,availability_status,created_at,onboarding_status,can_go_online,identity_type,licence_code,prdp_holder,prdp_category,prdp_expiry,vehicle_make,vehicle_model,vehicle_year,vehicle_gvm_kg,verified_vehicle_class,verified_vehicle_capacity_tons,vehicle_verification_status,bank_name,bank_account_holder,universal_branch_code,sa_id_number_aesgcm,passport_number_aesgcm,account_number_aesgcm,criminal_background_clearance,criminal_background_reviewed_at,staging_test_access,staging_test_access_started_at,staging_test_documents_due_at,staging_test_access_expires_at,user_profiles!inner(full_name)")
   .order("created_at",{ascending:false}).limit(200);
  if(error)return reply(500,{error:"driver_list_failed"});
  const ids=(drivers??[]).map((d:any)=>d.user_id);
  const {data:docs,error:docsError}=ids.length?await admin.from("driver_documents")
   .select("id,driver_user_id,document_type,original_name,review_status,verification_status,expiry_date,issued_at,rejection_reason,review_note,reviewed_by,reviewed_at,created_at,storage_path,content_type")
   .in("driver_user_id",ids).order("created_at",{ascending:false}):{data:[],error:null};
  if(docsError)return reply(500,{error:"driver_documents_lookup_failed"});
  const grouped:Record<string,unknown[]>={};
  for(const doc of docs??[]){
   const {data:signed,error:signedError}=await admin.storage.from("driver-application-documents").createSignedUrl(doc.storage_path,600);
   if(signedError||!signed?.signedUrl)return reply(500,{error:"driver_document_link_failed"});
   const {error:accessLogError}=await admin.from("document_access_logs").insert({admin_id:authResult.user.id,driver_id:doc.driver_user_id,document_id:doc.id,document_type:doc.document_type,access_action:"admin_dashboard_signed_read_url"});
   if(accessLogError)return reply(500,{error:"document_access_audit_failed"});
   (grouped[doc.driver_user_id]??=[]).push({id:doc.id,document_type:doc.document_type,original_name:doc.original_name,
    review_status:doc.review_status,verification_status:doc.verification_status,expiry_date:doc.expiry_date,issued_at:doc.issued_at,
    rejection_reason:doc.rejection_reason,review_note:doc.review_note,reviewed_by:doc.reviewed_by,reviewed_at:doc.reviewed_at,
    created_at:doc.created_at,signed_url:signed.signedUrl,content_type:doc.content_type});
  }
  const {data:apps,error:appError}=ids.length?await admin.from("driver_onboarding_applications")
   .select("driver_user_id,identity_type,identity_details,identity_details_encrypted,licence_details,vehicle_details,banking_details,banking_details_encrypted,verification_status,submitted_at,review_note")
   .in("driver_user_id",ids):{data:[],error:null};
  if(appError)return reply(500,{error:"driver_application_details_lookup_failed"});
  const appMap=new Map<string,any>();
  for(const app of apps??[]){
   const identity=await decrypt(app.identity_details_encrypted,app.identity_details);
   const banking=await decrypt(app.banking_details_encrypted,app.banking_details);
   const profile=(drivers??[]).find((d:any)=>d.user_id===app.driver_user_id);
   if(profile){const id=await decryptGcm(profile.sa_id_number_aesgcm),passport=await decryptGcm(profile.passport_number_aesgcm),account=await decryptGcm(profile.account_number_aesgcm);if(id)identity.id_number=id;if(passport)identity.passport_number=passport;if(account)banking.account_number=account;}
   appMap.set(app.driver_user_id,{driver_user_id:app.driver_user_id,identity_type:app.identity_type,identity_details:identity,
    licence_details:app.licence_details,vehicle_details:app.vehicle_details,banking_details:banking,
    verification_status:app.verification_status,submitted_at:app.submitted_at,review_note:app.review_note});
  }
  const {data:pendingUploads,error:pendingError}=await admin.from("driver_document_upload_batches").select("id,driver_user_id,storage_path,original_filename,content_type,file_size_bytes,document_group,created_at").eq("classification_status","pending_classification").eq("upload_completed",true).order("created_at",{ascending:true}).limit(200);
  if(pendingError)return reply(500,{error:"pending_driver_uploads_lookup_failed"});
  const pendingWithLinks=[];
  for(const upload of pendingUploads??[]){
   const {data:signed,error:signedError}=await admin.storage.from("driver-application-documents").createSignedUrl(upload.storage_path,600);
   if(signedError||!signed?.signedUrl)return reply(500,{error:"pending_driver_upload_link_failed"});
   const {error:logError}=await admin.from("document_access_logs").insert({admin_id:authResult.user.id,driver_id:upload.driver_user_id,document_id:null,upload_batch_id:upload.id,document_type:"unclassified_upload",access_action:"admin_dashboard_signed_read_url"});
   if(logError)return reply(500,{error:"document_access_audit_failed"});
   pendingWithLinks.push({...upload,signed_url:signed.signedUrl});
  }
  return reply(200,{drivers:await Promise.all((drivers??[]).map(async(d:any)=>{const {sa_id_number_aesgcm,passport_number_aesgcm,account_number_aesgcm,...safe}=d;const {data:isTestDriver}=await admin.rpc("is_swifthaul_staging_test_driver",{p_driver_user_id:d.user_id});return {...safe,staging_test_driver:isTestDriver===true,documents:grouped[d.user_id]??[],application:appMap.get(d.user_id)??null};})),pending_uploads:pendingWithLinks});
 }
 const raw=await req.text();if(raw.length>8192)return reply(413,{error:"request_too_large"});
 let body:Record<string,unknown>;try{body=JSON.parse(raw);}catch{return reply(400,{error:"invalid_json"});}
 const actorId=authResult.user.id;
 if(body.action==="set_vehicle_verification"){
  const driverId=typeof body.user_id==="string"?body.user_id:"";
  if(!/^[0-9a-f-]{36}$/i.test(driverId))return reply(400,{error:"invalid_driver_id"});
  const state=String(body.status||"");
  if(!["verified","rejected"].includes(state))return reply(400,{error:"invalid_vehicle_verification_status"});
  const reason=typeof body.reason==="string"?body.reason.trim().slice(0,500):"";
  if(state==="rejected"&&reason.length<3)return reply(400,{error:"vehicle_rejection_reason_required"});
  let vehicleClass:string|null=null,capacity:number|null=null;
  if(state==="verified"){
   const allowed=new Set(["motorbike","sa_van","bakkie","closed_truck_4t","freight_truck_8t"]);
   vehicleClass=String(body.verified_vehicle_class||"");
   capacity=Number(body.verified_vehicle_capacity_tons);
   if(!allowed.has(vehicleClass)||!Number.isFinite(capacity)||capacity<=0||capacity>80)return reply(400,{error:"valid_vehicle_class_and_payload_required"});
   if(vehicleClass==="closed_truck_4t"&&capacity<4)return reply(400,{error:"four_ton_payload_minimum_required"});
   if(vehicleClass==="freight_truck_8t"&&capacity<8)return reply(400,{error:"eight_ton_payload_minimum_required"});
   const {data:docs,error:docsError}=await admin.from("driver_documents").select("document_type,verification_status,expiry_date").eq("driver_user_id",driverId);
   if(docsError)return reply(500,{error:"vehicle_documents_lookup_failed"});
   const valid=(d:any)=>d.verification_status==="approved"&&(!d.expiry_date||d.expiry_date>=today());
   const has=(types:string[]) => (docs??[]).some((d:any)=>types.includes(d.document_type)&&valid(d));
   if(!has(["vehicle_document","enatis_certificate"])||!has(["vehicle_licence_disc"]))return reply(409,{error:"approved_vehicle_certificate_and_licence_disc_required"});
  }
  const update={verified_vehicle_class:state==="verified"?vehicleClass:null,verified_vehicle_capacity_tons:state==="verified"?capacity:null,vehicle_verification_status:state};
  const {data:updated,error:updateError}=await admin.from("driver_profiles").update(update).eq("user_id",driverId).select("user_id,verified_vehicle_class,verified_vehicle_capacity_tons,vehicle_verification_status").maybeSingle();
  if(updateError||!updated)return reply(500,{error:"vehicle_verification_update_failed"});
  const {error:auditError}=await admin.from("driver_verification_audit").insert({driver_user_id:driverId,actor_user_id:actorId,event_type:state==="verified"?"driver_vehicle_verified":"driver_vehicle_verification_rejected",details:{verified_vehicle_class:vehicleClass,verified_vehicle_capacity_tons:capacity,reason}});
  if(auditError)return reply(500,{error:"vehicle_verification_audit_failed"});
  return reply(200,{vehicle_verification:updated});
 }
 if(body.action==="classify_upload"){
  const uploadId=String(body.upload_id||""),driverId=String(body.user_id||""),type=String(body.document_type||"");
  const allowedTypes=new Set(["id_document","id_front","id_back","profile_selfie","passport","work_permit","traffic_register_number","proof_of_address","bank_confirmation","drivers_licence","licence_front","licence_back","prdp","vehicle_document","vehicle_licence_disc","enatis_certificate","fleet_lease_agreement","vehicle_insurance"]);
  if(!/^[0-9a-f-]{36}$/i.test(uploadId)||!/^[0-9a-f-]{36}$/i.test(driverId)||!allowedTypes.has(type))return reply(400,{error:"invalid_upload_classification"});
  const expiry=typeof body.expiry_date==="string"?body.expiry_date:"";
  const issued=typeof body.issued_at==="string"?body.issued_at:"";
  const expiryRequired=["licence_front","licence_back","vehicle_licence_disc","vehicle_insurance","passport","work_permit","enatis_certificate","fleet_lease_agreement","prdp"].includes(type);
  if(expiryRequired&&(!/^\d{4}-\d{2}-\d{2}$/.test(expiry)||expiry<today()))return reply(400,{error:"valid_future_expiry_date_required"});
  if(type==="proof_of_address"&&(!/^\d{4}-\d{2}-\d{2}$/.test(issued)||issued<new Date(Date.now()-92*86400000).toISOString().slice(0,10)||issued>today()))return reply(400,{error:"proof_of_address_issue_date_must_be_within_92_days"});
  const {data:upload,error:uploadError}=await admin.from("driver_document_upload_batches").select("id,driver_user_id,storage_path,original_filename,content_type,file_size_bytes,classification_status,upload_completed").eq("id",uploadId).maybeSingle();
  if(uploadError)return reply(500,{error:"upload_record_lookup_failed"});
  if(!upload||upload.driver_user_id!==driverId||upload.classification_status!=="pending_classification"||upload.upload_completed!==true)return reply(404,{error:"pending_upload_not_found"});
  const {data:doc,error:insertError}=await admin.from("driver_documents").insert({
   driver_user_id:driverId,document_type:type,storage_path:upload.storage_path,file_url:upload.storage_path,
   original_name:upload.original_filename,content_type:upload.content_type,file_size_bytes:upload.file_size_bytes,
   expiry_date:expiryRequired?expiry:null,issued_at:type==="proof_of_address"?issued:null,
   verification_status:"pending",review_status:"pending"
  }).select("id").single();
  if(insertError)return reply(500,{error:"classified_document_record_creation_failed"});
  const {data:updated,error:updateError}=await admin.from("driver_document_upload_batches").update({
   classification_status:"classified",document_type:type,document_id:doc.id,classified_at:new Date().toISOString(),classified_by:actorId
  }).eq("id",uploadId).eq("classification_status","pending_classification").select("id").maybeSingle();
  if(updateError||!updated){await admin.from("driver_documents").delete().eq("id",doc.id);return reply(409,{error:"upload_was_already_classified"});}
  await admin.from("driver_verification_audit").insert({driver_user_id:driverId,document_id:doc.id,actor_user_id:actorId,event_type:"document_uploaded_for_review",details:{document_type:type,source:"single_upload_batch"}});
  return reply(200,{classified:true,document_id:doc.id,document_type:type,verification_status:"pending"});
 }
 if(body.action==="review_document"){
  if(typeof body.document_id!=="string"||!/^[0-9a-f-]{36}$/i.test(body.document_id)||typeof body.user_id!=="string")return reply(400,{error:"invalid_document_review_request"});
  const state=String(body.review_status);
  if(!["approved","rejected"].includes(state))return reply(400,{error:"invalid_document_verification_status"});
  const reason=typeof body.rejection_reason==="string"?body.rejection_reason.trim().slice(0,500):"";
  if(state==="rejected"&&reason.length<3)return reply(400,{error:"rejection_reason_required"});
  const {data:doc,error:lookupError}=await admin.from("driver_documents").select("id,driver_user_id,document_type,expiry_date,issued_at").eq("id",body.document_id).maybeSingle();
  if(lookupError)return reply(500,{error:"document_lookup_failed"});
  if(!doc||doc.driver_user_id!==body.user_id)return reply(404,{error:"driver_document_not_found"});
  if(state==="approved"){
   const expiryRequired=["licence_front","licence_back","vehicle_licence_disc","vehicle_insurance","passport","work_permit","enatis_certificate","fleet_lease_agreement","prdp"].includes(doc.document_type);
   if(expiryRequired&&(!doc.expiry_date||doc.expiry_date<today()))return reply(409,{error:"current_document_expiry_required"});
   if(doc.document_type==="proof_of_address"&&(!doc.issued_at||doc.issued_at<new Date(Date.now()-92*86400000).toISOString().slice(0,10)||doc.issued_at>today()))return reply(409,{error:"proof_of_residence_must_be_under_three_months_old"});
  }
  const {data:updated,error}=await admin.from("driver_documents").update({
   verification_status:state,review_status:state==="approved"?"accepted":"rejected",rejection_reason:state==="rejected"?reason:null,
   review_note:state==="rejected"?reason:null,reviewed_by:actorId,reviewed_at:new Date().toISOString()
  }).eq("id",doc.id).select("id,driver_user_id,document_type,verification_status,expiry_date,rejection_reason,reviewed_at").maybeSingle();
  if(error||!updated)return reply(500,{error:"document_review_update_failed"});
  await admin.from("driver_verification_audit").insert({driver_user_id:doc.driver_user_id,document_id:doc.id,actor_user_id:actorId,event_type:state==="approved"?"document_approved":"document_rejected",details:{document_type:doc.document_type,rejection_reason:reason||null}});
  const docName=doc.document_type.replaceAll("_"," ");
  const docMessage=state==="rejected"?"Your "+docName+" was rejected: "+reason+". Please upload a replacement document.":"Your "+docName+" has been approved. SwiftHaul will continue checking your remaining onboarding requirements.";
  await admin.from("driver_onboarding_notifications").insert({driver_user_id:doc.driver_user_id,document_id:doc.id,notification_type:"document_review_"+state+"_"+crypto.randomUUID(),title:state==="rejected"?"Document needs attention":"Document approved",message:docMessage});
  await notifyDriver(admin,url,service,doc.driver_user_id,state==="rejected"?"Document needs attention":"Document approved",docMessage,state==="rejected"?"document_rejected":"driver_application_status",{document_name:docName,rejection_reason:reason||"",status:state});
  return reply(200,{document:updated});
 }
 if(typeof body.user_id!=="string"||!/^[0-9a-f-]{36}$/i.test(body.user_id))return reply(400,{error:"invalid_driver_id"});
 const driverId=body.user_id;
 if(body.action==="set_background_clearance"){
  if(typeof body.cleared!=="boolean")return reply(400,{error:"background_clearance_boolean_required"});
  const {data,error}=await admin.from("driver_profiles").update({criminal_background_clearance:body.cleared,criminal_background_reviewed_by:actorId,criminal_background_reviewed_at:new Date().toISOString()}).eq("user_id",driverId).select("user_id,criminal_background_clearance").maybeSingle();
  if(error||!data)return reply(500,{error:"background_clearance_update_failed"});
  await admin.from("driver_verification_audit").insert({driver_user_id:driverId,actor_user_id:actorId,event_type:body.cleared?"background_clearance_confirmed":"background_clearance_revoked",details:{}});
  const {data:eligible}=await admin.rpc("driver_can_accept_work",{p_driver_user_id:driverId});
  return reply(200,{criminal_background_clearance:data.criminal_background_clearance,can_go_online:eligible===true});
 }
 if(body.action==="enable_staging_test_dispatch"){
  const {data:isTestDriver,error:testDriverError}=await admin.rpc("is_swifthaul_staging_test_driver",{p_driver_user_id:driverId});
  if(testDriverError)return reply(500,{error:"staging_test_driver_guard_failed"});
  if(isTestDriver!==true)return reply(403,{error:"staging_test_driver_only"});
  const started=new Date();
  const due=new Date(started.getTime()+48*60*60*1000);
  const expires=new Date(started.getTime()+60*60*60*1000);
  const {data:updated,error:updateError}=await admin.from("driver_profiles").update({
   staging_test_access:true,staging_test_access_started_at:started.toISOString(),
   staging_test_documents_due_at:due.toISOString(),staging_test_access_expires_at:expires.toISOString(),
   onboarding_status:"pending_review",verification_status:"pending",is_online:false,
   availability_status:"offline",can_go_online:false,online_updated_at:started.toISOString()
  }).eq("user_id",driverId).select("user_id,staging_test_access,staging_test_access_started_at,staging_test_documents_due_at,staging_test_access_expires_at,verification_status,onboarding_status,can_go_online").maybeSingle();
  if(updateError||!updated)return reply(500,{error:"staging_test_access_enable_failed"});
  const {error:auditError}=await admin.from("driver_verification_audit").insert({
   driver_user_id:driverId,actor_user_id:actorId,event_type:"staging_test_dispatch_enabled",
   details:{test_only:true,documents_due_at:due.toISOString(),access_expires_at:expires.toISOString(),verification_status_remains:"pending"}
  });
  if(auditError)return reply(500,{error:"staging_test_access_audit_failed"});
  return reply(200,{...updated,staging_test_dispatch_enabled:true,test_only:true,driver_remains_pending:true,can_go_online:false});
 }
 if(body.action==="activate"){
  const {data:isTestDriver,error:testDriverError}=await admin.rpc("is_swifthaul_staging_test_driver",{p_driver_user_id:driverId});
  if(testDriverError)return reply(500,{error:"staging_test_driver_guard_failed"});
  if(isTestDriver===true)return reply(409,{error:"staging_test_driver_must_use_test_only_dispatch"});
  const {data:profile,error:profileError}=await admin.from("driver_profiles").select("user_id,identity_type,prdp_holder,criminal_background_clearance,license_expiry,bank_details_encrypted,account_number_aesgcm,sa_id_number_aesgcm,passport_number_aesgcm,paystack_recipient_code").eq("user_id",driverId).maybeSingle();
  if(profileError)return reply(500,{error:"driver_profile_lookup_failed"});
  if(!profile)return reply(404,{error:"driver_not_found"});
  if(!profile.criminal_background_clearance)return reply(409,{error:"criminal_background_clearance_required"});
  if(!profile.license_expiry||profile.license_expiry<today())return reply(409,{error:"valid_driver_licence_required"});
  const {data:documents,error:docError}=await admin.from("driver_documents").select("document_type,verification_status,expiry_date").eq("driver_user_id",driverId);
  if(docError)return reply(500,{error:"driver_documents_lookup_failed"});
  const valid=(d:any)=>d.verification_status==="approved"&&(!d.expiry_date||d.expiry_date>=today());
  const has=(types:string[])=> (documents??[]).some((d:any)=>types.includes(d.document_type)&&valid(d));
  const missing:string[]=[];
  if(!has(["drivers_licence","licence_front","licence_back"]))missing.push("Driver’s licence");
  if(!has(["vehicle_document","enatis_certificate"]))missing.push("Vehicle certificate");
  if(!has(["vehicle_licence_disc"]))missing.push("Vehicle licence disc");
  if(!has(["prdp"]))missing.push("Valid PrDP (mandatory for every delivery driver)");
  if(missing.length)return reply(409,{error:"required_documents_not_approved",missing_documents:missing});
  const {error:updateError}=await admin.from("driver_profiles").update({onboarding_status:"approved",verification_status:"approved",is_online:false,availability_status:"offline"}).eq("user_id",driverId);
  if(updateError)return reply(500,{error:"driver_activation_failed"});
  await admin.from("driver_onboarding_applications").update({verification_status:"approved",reviewed_by:actorId,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("driver_user_id",driverId);
  const {data:eligible,error:eligibilityError}=await admin.rpc("driver_can_accept_work",{p_driver_user_id:driverId});
  if(eligibilityError||eligible!==true){await admin.from("driver_profiles").update({onboarding_status:"pending_review",verification_status:"pending",can_go_online:false}).eq("user_id",driverId);return reply(409,{error:"driver_activation_checks_failed"});}
  let payoutSetup="pending_paystack_credentials";
  const paystackSecret=Deno.env.get("PAYSTACK_SECRET_KEY");
  if(profile.paystack_recipient_code)payoutSetup="ready";
  else if(paystackSecret){
   try{
    const banking=await decrypt(profile.bank_details_encrypted,null);
    const account=await decryptGcm(profile.account_number_aesgcm);
    const bankName=String(banking.bank_name||banking.bank||"").trim();
    const holder=String(banking.account_holder||banking.account_holder_name||"").trim();
    if(bankName&&holder&&account){
     let bankCode:string|null=null;
     for(let page=1;page<=5&&!bankCode;page++){
      const br=await fetch("https://api.paystack.co/bank?currency=ZAR&perPage=100&page="+page,{headers:{Authorization:"Bearer "+paystackSecret},signal:AbortSignal.timeout(10000)});
      const bd=await br.json().catch(()=>null);if(!br.ok||bd?.status!==true)break;
      const normalizedBank=bankName.toLowerCase().replace(/[^a-z]/g,"");
      const aliases:Record<string,string[]>={"fnb":["fnb","firstnationalbank"],"nedbank":["nedbank"],"standardbank":["standardbank"],"absa":["absa"],"capitec":["capitec"],"tymebank":["tymebank"]};
      const bankAliases=aliases[normalizedBank]||[normalizedBank];
      const match=(bd.data||[]).find((item:any)=>{const n=String(item.name||"").toLowerCase().replace(/[^a-z]/g,"");return item.active!==false&&bankAliases.some(a=>n===a||n.startsWith(a)||a.startsWith(n));});
      if(match)bankCode=String(match.code);
      if(!(bd.data||[]).length)break;
     }
     if(bankCode){
      let bankValidation="not_supported";
      const idNumber=profile.identity_type==="sa_citizen"?await decryptGcm(profile.sa_id_number_aesgcm):await decryptGcm(profile.passport_number_aesgcm);
      const documentType=profile.identity_type==="sa_citizen"?"identityNumber":"passportNumber";
      if(idNumber){
       const vr=await fetch("https://api.paystack.co/bank?currency=ZAR&enabled_for_verification=true&perPage=100&page=1",{headers:{Authorization:"Bearer "+paystackSecret},signal:AbortSignal.timeout(10000)});
       const vd=await vr.json().catch(()=>null);
       const supported=(vd?.data||[]).find((item:any)=>String(item.code)===bankCode&&(item.supported_types||[]).includes("personal"));
       if(supported){
        const validation=await fetch("https://api.paystack.co/bank/validate",{method:"POST",headers:{Authorization:"Bearer "+paystackSecret,"Content-Type":"application/json"},body:JSON.stringify({bank_code:bankCode,country_code:"ZA",account_number:account,account_name:holder,account_type:"personal",document_type:documentType,document_number:idNumber}),signal:AbortSignal.timeout(15000)});
        const check=await validation.json().catch(()=>null);
        if(!validation.ok||check?.status!==true||check?.data?.verified!==true||check?.data?.accountAcceptsCredits===false||check?.data?.accountOpen===false||check?.data?.accountHolderMatch===false){payoutSetup="bank_account_validation_failed";bankCode=null;}
        else bankValidation="verified";
       }
      }
      if(bankCode){
       const rr=await fetch("https://api.paystack.co/transferrecipient",{method:"POST",headers:{Authorization:"Bearer "+paystackSecret,"Content-Type":"application/json"},body:JSON.stringify({type:"basa",name:holder,account_number:account,bank_code:bankCode,currency:"ZAR",description:"SwiftHaul verified driver payout"}),signal:AbortSignal.timeout(12000)});
       const rd=await rr.json().catch(()=>null);
       if(rr.ok&&rd?.status===true&&rd?.data?.recipient_code){
        const {error:saveRecipientError}=await admin.from("driver_profiles").update({paystack_recipient_code:rd.data.recipient_code,paystack_recipient_created_at:new Date().toISOString()}).eq("user_id",driverId);
        payoutSetup=saveRecipientError?"recipient_save_failed":bankValidation==="verified"?"ready":"recipient_ready_manual_bank_check";
       }else payoutSetup="recipient_creation_failed";
      }
     }else payoutSetup="paystack_bank_code_not_found";
    }else payoutSetup="verified_bank_details_missing";
   }catch(e){console.error("Paystack recipient setup failed",e instanceof Error?e.message:"unknown");payoutSetup="recipient_creation_failed";}
  }
  await admin.from("driver_verification_audit").insert({driver_user_id:driverId,actor_user_id:actorId,event_type:"driver_activated",details:{}});
  const activatedMessage="Your driver documents and background clearance have been approved. Your SwiftHaul driver account is now approved for live delivery work. You can sign in and go online when ready.";
  await admin.from("driver_onboarding_notifications").insert({driver_user_id:driverId,notification_type:"driver_activated_"+crypto.randomUUID(),title:"Driver account activated",message:activatedMessage});
  await notifyDriver(admin,url,service,driverId,"SwiftHaul driver application approved",activatedMessage,"driver_application_status",{status:"approved"});
  return reply(200,{activated:true,can_go_online:true,payout_setup:payoutSetup});
 }
 if(body.action==="reject"||body.action==="suspend"){
  const reason=typeof body.reason==="string"?body.reason.trim().slice(0,500):"";
  if(body.action==="reject"&&reason.length<3)return reply(400,{error:"application_rejection_reason_required"});
  const next=body.action==="suspend"?"suspended":"rejected";
  const {error}=await admin.from("driver_profiles").update({onboarding_status:body.action==="suspend"?"suspended":"incomplete",verification_status:next,can_go_online:false,is_online:false,availability_status:"offline"}).eq("user_id",driverId);
  if(error)return reply(500,{error:"driver_status_update_failed"});
  await admin.from("driver_onboarding_applications").update({verification_status:next,review_note:reason,reviewed_by:actorId,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("driver_user_id",driverId);
  await admin.from("driver_verification_audit").insert({driver_user_id:driverId,actor_user_id:actorId,event_type:"application_"+next,details:{reason}});
  const statusMessage=reason||"Please contact SwiftHaul support for details.";
  await admin.from("driver_onboarding_notifications").insert({driver_user_id:driverId,notification_type:"application_"+next+"_"+crypto.randomUUID(),title:next==="rejected"?"Application needs changes":"Driver account suspended",message:statusMessage});
  await notifyDriver(admin,url,service,driverId,next==="rejected"?"SwiftHaul application needs changes":"SwiftHaul driver account update",statusMessage,"driver_application_status",{status:next,reason:statusMessage});
  return reply(200,{updated:true,status:next});
 }
 return reply(400,{error:"unknown_admin_action"});
});
