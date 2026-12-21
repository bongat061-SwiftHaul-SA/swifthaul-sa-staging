import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { buildAppendOnlyRoutePlan } from "../_shared/dispatch-route-plan.ts";
import { readDetourLimits, verifyRoadDetour } from "../_shared/google-routes-dispatch.ts";

const headers = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"GET, POST, OPTIONS", "Content-Type":"application/json" };
const reply = (status:number, body:Record<string,unknown>) => new Response(JSON.stringify(body),{status,headers});
const routeDetourLimits = () => readDetourLimits((name) => Deno.env.get(name));
const routeVerificationConfigured = () =>
  Boolean(Deno.env.get("GOOGLE_ROUTES_API_KEY")?.trim() && routeDetourLimits());
const stackedCargoValidationEnabled = () =>
  Deno.env.get("DISPATCH_STACKED_CARGO_VALIDATION_ENABLED") === "true";
const stackedDispatchConfigured = () =>
  routeVerificationConfigured() && stackedCargoValidationEnabled();
const normalizeVehicleType = (value:string) => {
  const v=value.toLowerCase();
  if(v.includes("motor")||v==="bike")return "motorbike";
  if(v.includes("bakkie")||v.includes("van")||v.includes("panel"))return "bakkie/panel van";
  if(v.includes("truck")||v.includes("ton"))return "truck";
  return "hatchback/sedan";
};
const coordinate = (value:unknown) => value == null ? Number.NaN : Number(value);

Deno.serve(async req => {
  if(req.method==="OPTIONS") return new Response("ok",{headers});
  if(!["GET","POST"].includes(req.method)) return reply(405,{error:"method_not_allowed"});
  const token=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];
  if(!token) return reply(401,{error:"missing_bearer_token"});
  const url=Deno.env.get("SUPABASE_URL"), anon=Deno.env.get("SUPABASE_ANON_KEY"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service) return reply(500,{error:"server_configuration_error"});
  const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:u,error:ae}=await auth.auth.getUser(token);
  if(ae||!u.user) return reply(401,{error:"invalid_or_expired_session"});
  const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const actor=u.user.id;
  const {data:p,error:pe}=await db.from("user_profiles").select("role,account_status").eq("id",actor).maybeSingle();
  if(pe) return reply(500,{error:"profile_lookup_failed"});
  if(!p||p.account_status!=="active") return reply(403,{error:"account_not_active"});
  const driver=p.role==="driver", dispatcher=["admin","dispatcher"].includes(p.role);
  if(!driver&&!dispatcher) return reply(403,{error:"dispatch_access_required"});

  if(req.method==="GET") {
    if(!driver) return reply(403,{error:"driver_account_required"});
    const {data:profile}=await db.from("driver_profiles")
      .select("is_online,online_updated_at,verification_status,allow_stacked_orders,vehicle_type")
      .eq("user_id",actor).maybeSingle();
    if(!profile)return reply(404,{error:"driver_profile_not_found"});
    const {data:stops}=await db.from("driver_route_stops")
      .select("lat,lng,sequence_order").eq("driver_id",actor).neq("status","completed").order("sequence_order");
    const route=(stops??[]).filter((x:any)=>x.lat!=null&&x.lng!=null)
      .map((x:any)=>({lat:Number(x.lat),lng:Number(x.lng)}));
    const vehicleType=(value:string)=>{
      const v=value.toLowerCase();
      if(v.includes("motor")||v==="bike")return "motorbike";
      if(v.includes("bakkie")||v.includes("van")||v.includes("panel"))return "bakkie/panel van";
      if(v.includes("truck")||v.includes("ton"))return "truck";
      return "hatchback/sedan";
    };
    const loadIsComplete=(load:any)=>{
      const values=["weight","length","width","height"].map(k=>Number(load?.[k]));
      return values.every(v=>Number.isFinite(v)&&v>0);
    };
    const {data:classes}=await db.from("vehicle_classes").select("vehicle_type,max_concurrent_orders");
    const capacityMap=new Map((classes??[]).map((v:any)=>[v.vehicle_type,Number(v.max_concurrent_orders)]));
    const capacity=capacityMap.get(vehicleType(String(profile.vehicle_type||"")))||1;
    const {data:activeOrders,error:activeError}=await db.from("customer_bookings")
      .select("waybill,status,created_at").eq("driver_user_id",actor)
      .in("status",["assigned","accepted","picked_up","in_transit"]).is("completed_at",null)
      .order("created_at",{ascending:true});
    if(activeError)return reply(500,{error:"active_order_lookup_failed"});
    const {data:deferredOffers,error:deferredError}=await db.from("driver_delivery_offers")
      .select("id,waybill,deferred_until_waybill")
      .eq("driver_user_id",actor).eq("status","deferred").not("deferred_until_waybill","is",null);
    if(deferredError)return reply(500,{error:"deferred_offer_lookup_failed"});
    if((deferredOffers??[]).length){
      const completedWaybills=[...new Set((deferredOffers??[]).map((o:any)=>o.deferred_until_waybill).filter(Boolean))];
      const targetWaybills=[...new Set((deferredOffers??[]).map((o:any)=>o.waybill).filter(Boolean))];
      const [completedResult,targetResult,clearanceResult]=await Promise.all([
        db.from("customer_bookings").select("waybill,status,completed_at").in("waybill",completedWaybills).eq("status","delivered"),
        db.from("customer_bookings").select("waybill,status,driver_user_id,refunded_at,payment_method,paid_at,counter_offer_status,vehicle,load,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude").in("waybill",targetWaybills),
        db.rpc("driver_can_accept_work",{p_driver_user_id:actor})
      ]);
      if(completedResult.error||targetResult.error)return reply(500,{error:"deferred_offer_recheck_failed"});
      const completedSet=new Set((completedResult.data??[]).map((b:any)=>b.waybill));
      const targetMap=new Map((targetResult.data??[]).map((b:any)=>[b.waybill,b]));
      const cleared=!clearanceResult.error&&clearanceResult.data===true;
      for(const offer of deferredOffers??[]){
        if(!completedSet.has(offer.deferred_until_waybill)||!cleared||!profile.is_online)continue;
        const booking:any=targetMap.get(offer.waybill);
        if(!booking||booking.status!=="pending"||booking.driver_user_id||booking.refunded_at||
          booking.counter_offer_status==="pending"||
          (booking.payment_method!=="cash"&&!booking.paid_at)){
          if(!booking||booking.status!=="pending"||booking.driver_user_id||booking.refunded_at){
            await db.from("driver_delivery_offers").update({status:"expired",deferred_until_waybill:null,deferred_at:null})
              .eq("id",offer.id).eq("status","deferred");
          }
          continue;
        }
        if(!loadIsComplete(booking.load))continue;
        if(booking.vehicle&&vehicleType(String(profile.vehicle_type||""))!==vehicleType(String(booking.vehicle)))continue;
        const activeCount=(activeOrders??[]).length;
        if(activeCount>=capacity)continue;
        if(activeCount>0&&(!profile.allow_stacked_orders||!stackedDispatchConfigured()))continue;
        await db.from("driver_delivery_offers").update({
          status:"offered",offered_at:new Date().toISOString(),expires_at:new Date(Date.now()+30_000).toISOString(),
          priority_tier:activeCount>0?"add_on":"standard",deferred_until_waybill:null,deferred_at:null,responded_at:null,capacity_confirmed_at:null
        }).eq("id",offer.id).eq("status","deferred");
      }
    }
    const {data:offers,error}=await db.from("driver_delivery_offers")
      .select("id,waybill,priority_tier,priority_window_ends_at,distance_meters,offered_at,expires_at,status,capacity_confirmed_at,customer_bookings!driver_delivery_offers_waybill_fkey(pickup,dropoff,vehicle,price,load,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude,pickup_plus_code,dropoff_plus_code)")
      .eq("driver_user_id",actor).eq("status","offered").gt("expires_at",new Date().toISOString())
      .order("offered_at",{ascending:false});
    if(error)return reply(500,{error:"offer_list_failed"});
    const offeredWaybills=(offers??[]).map((offer:any)=>offer.waybill);
    const {data:cargoReviews,error:cargoReviewError}=offeredWaybills.length
      ? await db.from("driver_cargo_load_verifications")
          .select("candidate_waybill,verification_status,consumed_at,created_at")
          .eq("driver_user_id",actor).in("candidate_waybill",offeredWaybills)
          .order("created_at",{ascending:false})
      : {data:[],error:null};
    if(cargoReviewError)return reply(500,{error:"cargo_review_status_lookup_failed"});
    const cargoReviewByWaybill=new Map<string,any>();
    for(const review of cargoReviews??[])if(!cargoReviewByWaybill.has(review.candidate_waybill))
      cargoReviewByWaybill.set(review.candidate_waybill,review);
    const enriched=(offers??[]).map((offer:any)=>{
      const b=offer.customer_bookings||{};
      const cargoReview=cargoReviewByWaybill.get(offer.waybill);
      return {...offer,add_on_order:offer.priority_tier==="add_on",
        net_payout_zar:Number((Number(b.price||0)*0.75).toFixed(2)),extra_detour_km:null,
        cargo_review_status:cargoReview?.verification_status||"not_submitted",
        cargo_review_consumed:cargoReview?.consumed_at!=null,
        route_verification:offer.priority_tier==="add_on"?(stackedDispatchConfigured()?"verify_on_acceptance":"stacked_dispatch_not_enabled"): "not_required"};
    });
    return reply(200,{driver:profile,offers:enriched,active_stop_count:route.length,active_order_count:(activeOrders??[]).length});
  }

  let body:Record<string,unknown>;
  try { body=await req.json(); } catch { return reply(400,{error:"invalid_json"}); }
  if(body.action==="set_stacked_orders") {
    if(!driver||typeof body.enabled!=="boolean")return reply(400,{error:"invalid_stacked_order_preference"});
    const {error}=await db.from("driver_profiles").update({allow_stacked_orders:body.enabled}).eq("user_id",actor);
    if(error)return reply(500,{error:"stacked_order_preference_update_failed"});
    return reply(200,{allow_stacked_orders:body.enabled});
  }
  if(body.action==="set_online") {
    if(!driver||typeof body.online!=="boolean") return reply(400,{error:"invalid_online_preference"});
    const {data:profile,error:profileError}=await db.from("driver_profiles").select("verification_status,is_online").eq("user_id",actor).maybeSingle();
    if(profileError) return reply(500,{error:"driver_status_lookup_failed"});
    if(!profile||profile.verification_status!=="approved") return reply(403,{error:"approved_driver_required"});
    const changed=profile.is_online!==body.online;
    const updatedAt=new Date().toISOString();
    const {error}=await db.from("driver_profiles").update({is_online:body.online,online_updated_at:updatedAt}).eq("user_id",actor);
    if(error) return reply(500,{error:"online_status_update_failed"});
    if(!body.online){const {error:clearError}=await db.from("driver_online_locations").delete().eq("driver_user_id",actor);if(clearError)return reply(500,{error:"online_location_clear_failed"});}
    let emailSent=false,whatsappSent=false;
    const key=Deno.env.get("RESEND_API_KEY");
    const driverEmail=u.user.email||"";
    const adminRecipients=(Deno.env.get("SWIFTHAUL_SIGNUP_NOTIFY_EMAILS")||Deno.env.get("DRIVER_APPLICATION_NOTIFY_EMAIL")||"centurionfleetweb@gmail.com,bongzthombeni@gmail.com").split(",").map(x=>x.trim()).filter(x=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
    const recipients=[driverEmail,...adminRecipients.filter(x=>x.toLowerCase()!==driverEmail.toLowerCase())].filter(Boolean);
    const status=body.online?"ONLINE":"OFFLINE";
    const name=String(u.user.user_metadata?.full_name||driverEmail||"SwiftHaul driver").replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]||ch));
    const when=new Date(updatedAt).toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg",dateStyle:"medium",timeStyle:"short"});
    if(changed&&key&&recipients.length){
      const html="<div style='font-family:Arial,sans-serif;color:#20242a'><h2>Driver is now "+status+"</h2><p>"+name+" has changed availability to "+status+".</p><p><strong>Account:</strong> "+driverEmail+"</p><p><strong>Time:</strong> "+when+" (South Africa)</p></div>";
      try{
        const mail=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"swifthaul-driver-availability-"+actor+"-"+(body.online?"online":"offline")+"-"+updatedAt},body:JSON.stringify({from:Deno.env.get("DRIVER_EMAIL_FROM")||Deno.env.get("AUTH_EMAIL_FROM")||"SwiftHaul SA <onboarding@resend.dev>",to:recipients,subject:"Driver "+status+" — SwiftHaul SA",html})});
        if(!mail.ok) throw new Error("email_provider_"+mail.status);
        emailSent=true;
      }catch(error){console.error("Driver availability email failed",String(error));}
    }
    const waToken=Deno.env.get("WHATSAPP_ACCESS_TOKEN"),phoneId=Deno.env.get("WHATSAPP_PHONE_NUMBER_ID"),adminPhone=Deno.env.get("WHATSAPP_ADMIN_RECIPIENT")||"27615083880";
    if(changed&&waToken&&phoneId&&adminPhone){
      const waText="SwiftHaul SA driver availability update\\n"+name+" is now "+status+".\\nAccount: "+driverEmail+"\\nTime: "+when+" (South Africa).";
      try{
        const response=await fetch("https://graph.facebook.com/v22.0/"+phoneId+"/messages",{method:"POST",headers:{"Authorization":"Bearer "+waToken,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",to:adminPhone,type:"text",text:{body:waText}})});
        if(!response.ok)throw new Error("whatsapp_provider_"+response.status);
        whatsappSent=true;
      }catch(error){console.error("Driver availability WhatsApp failed",String(error));}
    }
    return reply(200,{is_online:body.online,status_changed:changed,email_sent:emailSent,whatsapp_sent:whatsappSent});
  }
  if(body.action==="respond_offer") {
    if(!driver||typeof body.offer_id!=="string"||!["accept","decline","defer"].includes(String(body.response)))
      return reply(400,{error:"invalid_offer_response"});
    const {data:driverAccount,error:driverAccountError}=await db.from("user_profiles")
      .select("account_status").eq("id",actor).maybeSingle();
    if(driverAccountError)return reply(500,{error:"driver_account_lookup_failed"});
    if(!driverAccount||driverAccount.account_status!=="active")return reply(403,{error:"driver_account_not_active"});
    const {data:offer,error}=await db.from("driver_delivery_offers")
      .select("id,waybill,status,expires_at,driver_user_id").eq("id",body.offer_id)
      .eq("driver_user_id",actor).maybeSingle();
    if(error||!offer)return reply(404,{error:"offer_not_found"});
    if(offer.status!=="offered"||new Date(offer.expires_at).getTime()<=Date.now())
      return reply(409,{error:"offer_expired_or_closed"});

    if(body.response==="defer"){
      const {data:active,error:activeError}=await db.from("customer_bookings")
        .select("waybill,created_at").eq("driver_user_id",actor)
        .in("status",["assigned","accepted","picked_up","in_transit"]).is("completed_at",null)
        .order("created_at",{ascending:true}).limit(1).maybeSingle();
      if(activeError)return reply(500,{error:"active_delivery_lookup_failed"});
      if(!active)return reply(409,{error:"active_delivery_required_to_defer"});
      const now=new Date().toISOString();
      const {data:deferred,error:updateError}=await db.from("driver_delivery_offers").update({
        status:"deferred",deferred_until_waybill:active.waybill,deferred_at:now,responded_at:now
      }).eq("id",offer.id).eq("status","offered").select("id").maybeSingle();
      if(updateError)return reply(500,{error:"offer_defer_failed"});
      if(!deferred)return reply(409,{error:"offer_response_already_processed"});
      return reply(200,{deferred:true,after_waybill:active.waybill});
    }

    let routeVerificationId:string|null=null;
    let cargoVerificationId:string|null=null;
    if(body.response==="accept"){
      if(body.capacity_confirmed!==true)return reply(400,{error:"physical_capacity_confirmation_required"});
      const {data:activeStack,error:activeStackError}=await db.from("customer_bookings")
        .select("waybill").eq("driver_user_id",actor)
        .in("status",["assigned","accepted","picked_up","in_transit"]).is("completed_at",null)
        .neq("waybill",offer.waybill);
      if(activeStackError)return reply(500,{error:"active_delivery_recheck_failed"});
      const activeCount=(activeStack??[]).length;
      const {data:driverProfile,error:driverProfileError}=await db.from("driver_profiles")
        .select("is_online,allow_stacked_orders,vehicle_type").eq("user_id",actor).maybeSingle();
      if(driverProfileError)return reply(500,{error:"driver_profile_lookup_failed"});
      if(!driverProfile||!driverProfile.is_online)return reply(403,{error:"driver_not_online"});
      if(activeCount>0){
        if(driverProfile.allow_stacked_orders!==true)return reply(409,{error:"stacked_orders_disabled"});
        if(!stackedCargoValidationEnabled())
          return reply(409,{error:"stacked_delivery_temporarily_disabled_until_combined_cargo_validation"});
        if(!routeVerificationConfigured())
          return reply(503,{error:"road_route_verification_not_configured"});
        const {data:vehicleClass,error:vehicleClassError}=await db.from("vehicle_classes")
          .select("max_concurrent_orders").eq("vehicle_type",normalizeVehicleType(String(driverProfile.vehicle_type||""))).maybeSingle();
        if(vehicleClassError)return reply(503,{error:"driver_capacity_lookup_failed"});
        if(activeCount>=Number(vehicleClass?.max_concurrent_orders||1))
          return reply(409,{error:"driver_capacity_reached"});
        const {data:cargoLoad,error:cargoLoadError}=await db.from("driver_cargo_load_verifications")
          .select("id,included_waybills,consumed_at")
          .eq("driver_user_id",actor).eq("candidate_waybill",offer.waybill)
          .eq("verification_status","approved").is("consumed_at",null)
          .order("created_at",{ascending:false}).limit(1).maybeSingle();
        if(cargoLoadError)return reply(503,{error:"approved_cargo_verification_lookup_failed"});
        if(!cargoLoad)return reply(409,{error:"approved_combined_cargo_verification_required"});
        const expectedWaybills=[...(activeStack??[]).map((x:any)=>String(x.waybill)),offer.waybill].sort();
        const verifiedWaybills=[...(cargoLoad.included_waybills??[])].sort();
        if(expectedWaybills.length!==verifiedWaybills.length||
           expectedWaybills.some((waybill,index)=>waybill!==verifiedWaybills[index]))
          return reply(409,{error:"cargo_verification_active_delivery_set_changed"});
        cargoVerificationId=cargoLoad.id;
      }
      const {data:cleared,error:clearanceError}=await db.rpc("driver_can_accept_work",{p_driver_user_id:actor});
      if(clearanceError||cleared!==true)return reply(403,{error:"driver_not_cleared_to_accept_trips"});
      const {data:booking,error:bookingError}=await db.from("customer_bookings")
        .select("waybill,status,driver_user_id,refunded_at,payment_method,paid_at,counter_offer_status,load,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude")
        .eq("waybill",offer.waybill).maybeSingle();
      if(bookingError)return reply(500,{error:"booking_eligibility_lookup_failed"});
      if(!booking||booking.status!=="pending"||booking.driver_user_id||booking.refunded_at)
        return reply(409,{error:"delivery_no_longer_open"});
      if(booking.counter_offer_status==="pending")
        return reply(409,{error:"counter_offer_decision_required_before_acceptance"});
      if(booking.payment_method!=="cash"&&!booking.paid_at)
        return reply(409,{error:"payment_confirmation_required_before_acceptance"});
      const load=booking.load||{};
      const loadValues=["weight","length","width","height"].map(k=>Number(load[k]));
      if(!loadValues.every(v=>Number.isFinite(v)&&v>0))
        return reply(409,{error:"cargo_details_incomplete_admin_review_required"});

      if(activeCount>0){
        const limits=routeDetourLimits();
        if(!limits)return reply(503,{error:"road_route_verification_not_configured"});
        const [{data:location,error:locationError},{data:existingStops,error:stopsError}]=await Promise.all([
          db.from("driver_online_locations").select("latitude,longitude,accuracy_m,updated_at")
            .eq("driver_user_id",actor).maybeSingle(),
          db.from("driver_route_stops").select("id,order_id,stop_type,sequence_order,status,lat,lng")
            .eq("driver_id",actor).neq("status","completed").order("sequence_order")
        ]);
        if(locationError||stopsError)return reply(503,{error:"route_snapshot_lookup_failed"});
        try{
          const plan=buildAppendOnlyRoutePlan({
            location:location?{
              lat:coordinate(location.latitude),lng:coordinate(location.longitude),
              updated_at:location.updated_at,accuracy_m:location.accuracy_m==null?null:Number(location.accuracy_m)
            }:null,
            existingStops:(existingStops??[]).map((stop:any)=>({
              id:String(stop.id),order_id:String(stop.order_id),stop_type:stop.stop_type,
              sequence_order:Number(stop.sequence_order),status:stop.status,
              lat:coordinate(stop.lat),lng:coordinate(stop.lng)
            })),
            newPickup:{lat:coordinate(booking.pickup_latitude),lng:coordinate(booking.pickup_longitude)},
            newDropoff:{lat:coordinate(booking.dropoff_latitude),lng:coordinate(booking.dropoff_longitude)}
          });
          const verification=await verifyRoadDetour(plan.baselineStops,plan.candidateStops,limits);
          if(!verification.eligible){
            return reply(409,{
              error:"stacked_route_detour_exceeds_limits",
              additional_meters:verification.additionalMeters,
              additional_seconds:verification.additionalSeconds
            });
          }
          const routeSnapshot={
            ...plan.snapshot,
            newBooking:{
              waybill:booking.waybill,
              pickup_latitude:coordinate(booking.pickup_latitude),
              pickup_longitude:coordinate(booking.pickup_longitude),
              dropoff_latitude:coordinate(booking.dropoff_latitude),
              dropoff_longitude:coordinate(booking.dropoff_longitude)
            }
          };
          const expiresAt=new Date(Date.parse(verification.checkedAt)+45_000).toISOString();
          const {data:proof,error:proofError}=await db.from("driver_route_verifications").insert({
            driver_user_id:actor,offer_id:offer.id,waybill:offer.waybill,
            provider:verification.provider,decision:"approved",cargo_capacity_verified:true,
            cargo_verification_id:cargoVerificationId,reason:verification.reason,
            route_snapshot:routeSnapshot,
            baseline_distance_meters:Math.round(verification.baseline.distanceMeters),
            baseline_duration_seconds:Number(verification.baseline.durationSeconds.toFixed(3)),
            candidate_distance_meters:Math.round(verification.candidate.distanceMeters),
            candidate_duration_seconds:Number(verification.candidate.durationSeconds.toFixed(3)),
            extra_route_meters:Math.round(verification.additionalMeters),
            extra_route_seconds:Number(verification.additionalSeconds.toFixed(3)),
            max_extra_route_meters:Number(limits.maxAdditionalMeters.toFixed(3)),
            max_extra_route_seconds:Number(limits.maxAdditionalSeconds.toFixed(3)),
            checked_at:verification.checkedAt,expires_at:expiresAt
          }).select("id").single();
          if(proofError||!proof)return reply(503,{error:"route_verification_record_failed"});
          routeVerificationId=proof.id;
        }catch(error){
          const reason=error instanceof Error?error.message:"route_verification_failed";
          const unavailable=/google_routes_server_key_missing|route_detour_limits_not_configured|routes_provider_unavailable|routes_provider_quota|routes_provider_incomplete_response|route_detour_limits_invalid/.test(reason);
          return reply(unavailable?503:409,{
            error:unavailable?"road_route_verification_unavailable":reason
          });
        }
      }
    }
    if(body.response==="decline"){
      const {data:declined,error:updateError}=await db.from("driver_delivery_offers")
        .update({status:"declined",responded_at:new Date().toISOString()})
        .eq("id",offer.id).eq("status","offered").select("id").maybeSingle();
      if(updateError)return reply(500,{error:"offer_decline_failed"});
      if(!declined)return reply(409,{error:"offer_response_already_processed"});
      return reply(200,{declined:true});
    }
    const {data:accepted,error:acceptError}=await db.rpc("accept_driver_delivery_offer_with_route_proof",{
      p_driver_user_id:actor,p_waybill:offer.waybill,p_offer_id:offer.id,
      p_route_verification_id:routeVerificationId,
      p_cargo_verification_id:cargoVerificationId
    });
    if(acceptError||!accepted?.accepted){
      const message=acceptError?.message||"delivery_already_assigned";
      const conflict=/route_verification|stacked|capacity|offer_expired|delivery_no_longer|payment_confirmation|counter_offer|driver_not_eligible/i.test(message);
      return reply(conflict?409:500,{error:conflict?message:"delivery_acceptance_transaction_failed"});
    }
    return reply(200,{
      accepted:true,waybill:offer.waybill,
      capacity_confirmed_at:accepted.capacity_confirmed_at,
      route_verification_consumed:accepted.route_verification_consumed===true,
      cargo_verification_consumed:accepted.cargo_verification_consumed===true
    });
  }
  if(body.action==="next_offer") {
    if(!dispatcher||typeof body.waybill!=="string") return reply(403,{error:"dispatcher_access_required"});
    const {data:booking,error:be}=await db.from("customer_bookings").select("waybill,status,driver_user_id,refunded_at,vehicle,price,payment_method,paid_at,counter_offer_status,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude,pickup_approach_driver_user_id").eq("waybill",body.waybill).maybeSingle();
    if(be||!booking) return reply(404,{error:"delivery_not_found"});
    if(booking.status!=="pending"||booking.driver_user_id||booking.refunded_at) return reply(409,{error:"delivery_not_open_for_offers"});
    if(booking.counter_offer_status==="pending")return reply(409,{error:"counter_offer_decision_required_before_dispatch"});
    if(booking.payment_method!=="cash"&&!booking.paid_at)return reply(409,{error:"payment_confirmation_required_before_dispatch"});
    const now=new Date().toISOString();
    await db.from("driver_delivery_offers").update({status:"expired"}).eq("waybill",booking.waybill).eq("status","offered").lte("expires_at",now);
    const {data:sent}=await db.from("driver_delivery_offers").select("driver_user_id,status").eq("waybill",booking.waybill);
    if((sent??[]).some(x=>x.status==="accepted")) return reply(409,{error:"delivery_offer_already_accepted"});
    const excluded=new Set((sent??[]).map(x=>x.driver_user_id));
    const {data:drivers,error:de}=await db.from("driver_profiles").select("user_id,vehicle_type,is_online,verification_status,allow_stacked_orders,performance_tier,user_profiles!inner(account_status)").eq("is_online",true).eq("verification_status","approved").eq("user_profiles.account_status","active");
    if(de) return reply(500,{error:"driver_candidate_lookup_failed"});
    const vehicleType=(value:string)=>{const v=value.toLowerCase();if(v.includes("motor")||v==="bike")return "motorbike";if(v.includes("bakkie")||v.includes("van")||v.includes("panel"))return "bakkie/panel van";if(v.includes("truck")||v.includes("ton"))return "truck";return "hatchback/sedan";};
    const {data:classes}=await db.from("vehicle_classes").select("vehicle_type,max_concurrent_orders");
    const capacity=new Map((classes??[]).map((v:any)=>[v.vehicle_type,Number(v.max_concurrent_orders)]));
    const allDriverIds=(drivers??[]).map(d=>d.user_id);
    const {data:activeOrders,error:activeError}=await db.from("customer_bookings").select("waybill,driver_user_id,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude").in("driver_user_id",allDriverIds).in("status",["assigned","accepted","picked_up","in_transit"]).is("completed_at",null);
    if(activeError)return reply(500,{error:"active_order_count_failed"});
    const activeByDriver=new Map<string,any[]>();
    for(const order of activeOrders??[]){const key=order.driver_user_id;activeByDriver.set(key,[...(activeByDriver.get(key)||[]),order]);}
    const routeReady=stackedDispatchConfigured();
    let eligible=(drivers??[]).filter(d=>{
      if(excluded.has(d.user_id)||!d.is_online)return false;
      if(booking.vehicle&&vehicleType(String(d.vehicle_type||""))!==vehicleType(String(booking.vehicle)))return false;
      const count=(activeByDriver.get(d.user_id)||[]).length,cap=capacity.get(vehicleType(String(d.vehicle_type||"")))||1;
      if(count>=cap)return false;
      if(count>0&&(!d.allow_stacked_orders||!routeReady))return false;
      return true;
    });
    if(booking.pickup_approach_driver_user_id) {
      eligible=eligible.filter(d=>d.user_id===booking.pickup_approach_driver_user_id);
      const {data:presence,error:presenceError}=await db.from("driver_online_locations")
        .select("driver_user_id,updated_at").eq("driver_user_id",booking.pickup_approach_driver_user_id)
        .gte("updated_at",new Date(Date.now()-90000).toISOString()).maybeSingle();
      if(presenceError)return reply(500,{error:"pickup_driver_presence_check_failed"});
      if(!presence)return reply(409,{error:"quoted_pickup_driver_location_expired_requote_required"});
    }
    if(eligible.length){
      const clearance=await Promise.all(eligible.map(async d=>{
        const {data:ok,error}=await db.rpc("driver_can_accept_work",{p_driver_user_id:d.user_id});
        return !error&&ok===true?d:null;
      }));
      eligible=eligible.filter(d=>clearance.includes(d));
    }
    if(!eligible.length) return reply(404,{error:"no_eligible_online_drivers"});
    const ids=eligible.map(d=>d.user_id);
    const {data:members,error:me}=await db.from("driver_memberships").select("driver_user_id").in("driver_user_id",ids).eq("status","active").lte("starts_at",now).gt("ends_at",now);
    if(me) return reply(500,{error:"membership_lookup_failed"});
    const premium=new Set((members??[]).map(m=>m.driver_user_id));
    const {data:history}=await db.from("driver_delivery_offers").select("driver_user_id,offered_at").in("driver_user_id",ids).order("offered_at",{ascending:false}).limit(500);
    const last=new Map<string,number>();
    for(const h of history??[]) if(!last.has(h.driver_user_id)) last.set(h.driver_user_id,new Date(h.offered_at).getTime());
    const ranked=eligible.map(d=>({d,premium:premium.has(d.user_id),gold:d.performance_tier==="gold",meters:booking.pickup_latitude!=null&&booking.pickup_longitude!=null?Number.POSITIVE_INFINITY:undefined})).map(x=>{
      const candidate=(drivers??[]).find(d=>d.user_id===x.d.user_id)!;
      return {...x,rotation:last.get(candidate.user_id)??0};
    }).sort((a,b)=>Number(b.gold)-Number(a.gold)||Number(b.premium)-Number(a.premium)||a.rotation-b.rotation);
    const chosen=ranked[0];
    const expires=new Date(Date.now()+30_000).toISOString();
    const priorityWindowEndsAt=chosen.gold?new Date(Date.now()+10_000).toISOString():null;
    const activeCount=(activeByDriver.get(chosen.d.user_id)||[]).length;
    const {data:offer,error:oe}=await db.from("driver_delivery_offers").insert({waybill:booking.waybill,driver_user_id:chosen.d.user_id,priority_tier:activeCount>0?"add_on":chosen.gold?"gold":chosen.premium?"premium":"standard",priority_window_ends_at:priorityWindowEndsAt,expires_at:expires}).select("id,driver_user_id,priority_tier,expires_at").single();
    if(oe) return reply(500,{error:"offer_create_failed"});
    const payout=Number(booking.price||0)*0.75;
    return reply(200,{offer,add_on:activeCount>0,net_payout_zar:Number(payout.toFixed(2)),active_order_count:activeCount,capacity:capacity.get(vehicleType(String(chosen.d.vehicle_type||"")))||1,rotation:"least-recently-offered",priority:chosen.gold?"Gold performance priority · 10-second exclusive window":chosen.premium?"Active premium drivers before standard drivers":"Standard dispatch order",priority_window_ends_at:priorityWindowEndsAt});
  }
  return reply(400,{error:"unknown_action"});
});
