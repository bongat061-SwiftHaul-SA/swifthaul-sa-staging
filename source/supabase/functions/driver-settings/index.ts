import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"GET, POST, PUT, DELETE, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
const valid=(v:unknown,max:number)=>typeof v==="string"&&v.length<=max;
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(!["GET","POST","PUT","DELETE"].includes(req.method))return reply(405,{error:"method_not_allowed"});
 const token=(req.headers.get("Authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1];if(!token)return reply(401,{error:"missing_bearer_token"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)return reply(500,{error:"server_configuration_error"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}}),{data:a,error:ae}=await auth.auth.getUser(token);
 if(ae||!a.user)return reply(401,{error:"invalid_or_expired_session"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}}),owner=a.user.id;
 const {data:p,error:pe}=await admin.from("user_profiles").select("role,account_status,full_name,phone").eq("id",owner).maybeSingle();
 if(pe)return reply(500,{error:"profile_lookup_failed"});
 if(!p||p.role!=="driver"||p.account_status!=="active")return reply(403,{error:"active_driver_account_required"});
 if(req.method==="GET"){
  const {data:d,error}=await admin.from("driver_profiles").select("phone,license_expiry,vehicle_type,vehicle_registration,emergency_contact_name,emergency_contact_phone").eq("user_id",owner).maybeSingle();
  if(error)return reply(500,{error:"driver_profile_lookup_failed"});
  const {data:photo}=await admin.storage.from("driver-profile-photos").createSignedUrl(owner+".jpg",300);
  return reply(200,{profile:{full_name:p.full_name||"",phone:d?.phone||p.phone||"",license_expiry:d?.license_expiry||"",vehicle_type:d?.vehicle_type||"",vehicle_registration:d?.vehicle_registration||"",emergency_contact_name:d?.emergency_contact_name||"",emergency_contact_phone:d?.emergency_contact_phone||""},photo_url:photo?.signedUrl||null});
 }
 if(req.method==="POST"){
  const form=await req.formData(),file=form.get("photo");
  if(!(file instanceof File)||!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size<1||file.size>2*1024*1024)return reply(400,{error:"upload_a_jpeg_png_or_webp_up_to_2mb"});
  const path=owner+".jpg",bytes=new Uint8Array(await file.arrayBuffer());
  const {error}=await admin.storage.from("driver-profile-photos").upload(path,bytes,{contentType:file.type,upsert:true});
  if(error)return reply(500,{error:"photo_upload_failed"});
  const {data}=await admin.storage.from("driver-profile-photos").createSignedUrl(path,300);
  return reply(200,{saved:true,photo_url:data?.signedUrl||null});
 }
 if(req.method==="DELETE"){
  const raw=await req.text();let b:Record<string,unknown>;try{b=raw?JSON.parse(raw):{}}catch{return reply(400,{error:"invalid_json"})}
  if(b.confirmation!=="DELETE")return reply(400,{error:"type_DELETE_to_confirm"});
  const {data:existing,error}=await admin.from("account_deletion_requests").select("id,status").eq("user_id",owner).eq("app_type","driver").in("status",["pending","reviewing"]).maybeSingle();
  if(error)return reply(500,{error:"deletion_request_lookup_failed"});
  if(existing)return reply(200,{requested:true,status:existing.status});
  const {error:insertError}=await admin.from("account_deletion_requests").insert({user_id:owner,app_type:"driver",reason:typeof b.reason==="string"?b.reason.slice(0,500):null});
  if(insertError)return reply(500,{error:"deletion_request_failed"});
  return reply(202,{requested:true,status:"pending",message:"Your request is queued for review. Your account remains active until deliveries, payouts and records are reconciled."});
 }
 const raw=await req.text();if(raw.length>8000)return reply(413,{error:"request_too_large"});
 let b:Record<string,unknown>;try{b=JSON.parse(raw)}catch{return reply(400,{error:"invalid_json"})}
 const name=typeof b.full_name==="string"?b.full_name.trim():"",phone=typeof b.phone==="string"?b.phone.trim():"",vehicle=typeof b.vehicle_type==="string"?b.vehicle_type.trim():"",registration=typeof b.vehicle_registration==="string"?b.vehicle_registration.trim().toUpperCase():"",expiry=typeof b.license_expiry==="string"?b.license_expiry.trim():"",emergencyName=typeof b.emergency_contact_name==="string"?b.emergency_contact_name.trim():"",emergencyPhoneRaw=typeof b.emergency_contact_phone==="string"?b.emergency_contact_phone.trim():"";
 if(!name||name.length>120)return reply(400,{error:"Enter your full name (maximum 120 characters)."});
 if(phone.length<7||phone.length>30)return reply(400,{error:"Enter a valid phone number (7 to 30 characters)."});
 if(!["bike","bakkie","van","truck"].includes(vehicle))return reply(400,{error:"Select a vehicle type."});
 if(registration.length<3||registration.length>30)return reply(400,{error:"Enter a vehicle registration (3 to 30 characters)."});
 if(!/^\d{4}-\d{2}-\d{2}$/.test(expiry)||Number.isNaN(Date.parse(expiry))||new Date(expiry+"T00:00:00.000Z").toISOString().slice(0,10)!==expiry)return reply(400,{error:"Enter a valid licence expiry date."});
 if(emergencyName.length>120)return reply(400,{error:"Emergency contact name must be 120 characters or fewer."});
 if(emergencyPhoneRaw.length>40)return reply(400,{error:"Emergency contact number is too long."});
 const emergencyPhone=emergencyPhoneRaw?emergencyPhoneRaw.replace(/[\s()-]/g,"").replace(/^0([6-8][0-9]{8})$/,"+27$1").replace(/^27([6-8][0-9]{8})$/,"+27$1"):"";
 if(emergencyPhone&&!/^\+27[6-8][0-9]{8}$/.test(emergencyPhone))return reply(400,{error:"Enter the emergency contact as a South African mobile number, for example +27821234567."});
 const {data:existingDriver,error:existingDriverError}=await admin.from("driver_profiles").select("user_id").eq("user_id",owner).maybeSingle();
 if(existingDriverError)return reply(500,{error:"We couldn't check your driver profile. Please try again."});
 if(!existingDriver)return reply(409,{error:"Your driver profile record is missing. Please contact SwiftHaul Support so we can restore it before saving these details."});
 const {error:updateError}=await admin.from("driver_profiles").update({phone,vehicle_type:vehicle,vehicle_registration:registration,license_expiry:expiry,emergency_contact_name:emergencyName||null,emergency_contact_phone:emergencyPhone||null,updated_at:new Date().toISOString()}).eq("user_id",owner);
 if(updateError){console.error("Driver account details save failed",updateError.message);return reply(500,{error:"Your driver details could not be saved. Please try again; if the problem continues, contact Support."});}
 const {error:userError}=await admin.from("user_profiles").update({full_name:name,phone,updated_at:new Date().toISOString()}).eq("id",owner);
 if(userError){console.error("Driver account profile sync failed",userError.message);return reply(500,{error:"Your driver details were saved, but your account profile could not be synchronised. Please contact Support."});}
 return reply(200,{saved:true});
});
