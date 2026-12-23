import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const validStatuses = ["pending", "assigned", "accepted", "picked_up", "in_transit", "delivered", "failed", "cancelled"];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!["GET", "POST"].includes(req.method)) return reply(405, { error: "method_not_allowed" });

  const token = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "missing_bearer_token" });
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(500, { error: "server_configuration_error" });

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authResult, error: authError } = await auth.auth.getUser(token);
  if (authError || !authResult.user) return reply(401, { error: "invalid_or_expired_session" });

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const sendNotification=async(payload:Record<string,unknown>)=>{try{const response=await fetch(url+"/functions/v1/notification-dispatch",{method:"POST",headers:{Authorization:"Bearer "+service,apikey:anon,"Content-Type":"application/json"},body:JSON.stringify({action:"send",...payload})});if(!response.ok)console.error("Notification dispatch failed",response.status,await response.text());}catch(error){console.error("Notification dispatch unavailable",String(error));}};
  const sendPush=async(userId:string,title:string,message:string,target:string,tag:string)=>{
    if(!userId||!message)return;
    try{
      const response=await fetch(url+"/functions/v1/push-notifications",{method:"POST",headers:{Authorization:"Bearer "+service,apikey:anon,"Content-Type":"application/json"},body:JSON.stringify({action:"send",user_id:userId,title,body:message,url:target,tag})});
      if(!response.ok)console.error("Web push notification failed",response.status,await response.text());
    }catch(error){console.error("Web push notification unavailable",String(error));}
  };
  const notifyCustomerMilestone=async(order:Record<string,unknown>,event:string,subject:string,message:string)=>{
    const ownerId=String(order.owner_hash||"");
    if(!ownerId)return;
    const [{data:customer},{data:authResult}]=await Promise.all([
      admin.from("user_profiles").select("phone").eq("id",ownerId).maybeSingle(),
      admin.auth.admin.getUserById(ownerId)
    ]);
    const payload={waybill:String(order.waybill),pickup:String(order.pickup||""),dropoff:String(order.dropoff||"")};
    if(customer?.phone)await sendNotification({event_type:event,recipient_type:"sender",recipient_phone:customer.phone,payload_json:payload});
    await sendPush(ownerId,subject,message,"./customer.html?page=tracking&waybill="+encodeURIComponent(String(order.waybill)),String(order.waybill)+"-"+event);
    const email=authResult?.user?.email;
    const resendKey=Deno.env.get("RESEND_API_KEY");
    if(email&&resendKey){
      const safe=(value:string)=>value.replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]||ch));
      const html="<div style='font-family:Arial,sans-serif;color:#17241f'><h2>"+safe(subject)+"</h2><p>"+safe(message)+"</p><p><strong>Delivery:</strong> "+safe(String(order.waybill))+"</p><p><strong>Pickup:</strong> "+safe(String(order.pickup||""))+"</p><p><strong>Delivery address:</strong> "+safe(String(order.dropoff||""))+"</p><p>SwiftHaul SA</p></div>";
      try{
        const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+resendKey,"Content-Type":"application/json"},body:JSON.stringify({from:Deno.env.get("AUTH_EMAIL_FROM")||"SwiftHaul SA <onboarding@resend.dev>",to:[email],subject:"SwiftHaul update · "+subject,html})});
        if(!response.ok)console.error("Customer milestone email failed",response.status,await response.text());
      }catch(error){console.error("Customer milestone email unavailable",String(error));}
    }
  };
  const actorId = authResult.user.id;
  const { data: profile, error: profileError } = await admin
    .from("user_profiles").select("role,account_status").eq("id", actorId).maybeSingle();
  if (profileError) return reply(500, { error: "profile_lookup_failed" });
  if (!profile || profile.account_status !== "active") return reply(403, { error: "account_not_active" });
  const isDriver = profile.role === "driver";
  const isDispatcher = ["admin", "dispatcher"].includes(profile.role);
  if (!isDriver && !isDispatcher) return reply(403, { error: "dispatch_access_required" });

  if (req.method === "GET") {
    let query = admin.from("customer_bookings")
      .select("waybill,owner_hash,pickup,dropoff,recipient,vehicle,price,customer_total_cents,platform_fee_cents,voucher_discount_cents,voucher_code,counter_offer,counter_offer_status,original_price,payment_method,paid_at,completed_at,scheduled_at,return_address,status,driver_user_id,created_at,failure_reason,arrived_pickup_at,arrived_dropoff_at,assistance_requested,assistance_minutes,assistance_fee_cents,assistance_status,pickup_latitude,pickup_longitude,pickup_plus_code,pickup_geohash,dropoff_latitude,dropoff_longitude,dropoff_plus_code,dropoff_geohash,tracking_code")
      .order("created_at", { ascending: false }).limit(100);
    if (isDriver) query = query.eq("driver_user_id", actorId);
    const { data, error } = await query;
    if (error) {
      console.error("Dispatch list failed", error.message);
      return reply(500, { error: "dispatch_list_failed" });
    }
    const waybills = (data ?? []).map((order: Record<string, unknown>) => order.waybill as string);
    const { data: proofs } = waybills.length
      ? await admin.from("proof_of_delivery").select("waybill,recipient_name,notes,storage_path,recipient_pin_verified_at,created_at").in("waybill", waybills)
      : { data: [] };
    const proofMap = new Map<string, Record<string, unknown>>();
    for (const proof of proofs ?? []) {
      let signedUrl: string | null = null;
      if (!isDriver && typeof proof.storage_path === "string" && proof.storage_path) {
        const { data: signed, error: signedError } = await admin.storage.from("delivery-proof").createSignedUrl(proof.storage_path, 600);
        if (signedError) console.error("Proof review URL unavailable", signedError.message);
        signedUrl = signed?.signedUrl ?? null;
      }
      proofMap.set(String(proof.waybill), {
        waybill: proof.waybill,
        recipient_name: proof.recipient_name,
        notes: proof.notes,
        created_at: proof.created_at,
        recipient_pin_verified_at: proof.recipient_pin_verified_at,
        review_url: signedUrl
      });
    }
    const orders = (data ?? []).map((order: Record<string, unknown>) => ({
      ...order, proof: proofMap.get(String(order.waybill)) ?? null
    }));

    // Company Admin receives a read-only, waybill-linked financial summary.
    // Payout/refund submission remains in its separately approved workflows.
    const financialByWaybill: Record<string, Record<string, unknown>> = {};
    if (isDispatcher && waybills.length) {
      const [paymentsResult, refundsResult, earningsResult, transfersResult] = await Promise.all([
        admin.from("payment_transactions")
          .select("booking_waybill,provider,provider_reference,amount,currency,status,payment_mode,completed_at")
          .in("booking_waybill", waybills).order("created_at", { ascending: false }),
        admin.from("booking_refund_requests")
          .select("id,waybill,reason,refund_source,refund_amount_cents,status,created_at")
          .in("waybill", waybills).order("created_at", { ascending: false }),
        admin.from("driver_earnings_ledger")
          .select("waybill,driver_user_id,event_type,amount_cents,payout_request_id,created_at")
          .in("waybill", waybills).eq("event_type", "earning"),
        admin.from("fleet_payout_transfers")
          .select("id,waybill,beneficiary_type,beneficiary_user_id,amount_cents,reference,status,created_at")
          .in("waybill", waybills).order("created_at", { ascending: false })
      ]);
      if (paymentsResult.error || refundsResult.error || earningsResult.error || transfersResult.error) {
        console.error("Dispatch financial summary unavailable",
          paymentsResult.error?.message, refundsResult.error?.message,
          earningsResult.error?.message, transfersResult.error?.message);
        return reply(503, { error: "dispatch_financial_summary_unavailable" });
      }
      const payoutRequestIds = [...new Set((earningsResult.data ?? [])
        .map((row: Record<string, unknown>) => typeof row.payout_request_id === "string" ? row.payout_request_id : null)
        .filter((id: string | null): id is string => Boolean(id)))];
      const [payoutRequestsResult, payoutRecordsResult] = payoutRequestIds.length
        ? await Promise.all([
            admin.from("driver_payout_requests")
              .select("id,status,amount_cents,created_at,reviewed_at,paid_at,admin_reference")
              .in("id", payoutRequestIds),
            admin.from("paystack_driver_payout_records")
              .select("payout_request_id,reference,status,transfer_code,created_at")
              .in("payout_request_id", payoutRequestIds).order("created_at", { ascending: false })
          ])
        : [{ data: [], error: null }, { data: [], error: null }];
      if (payoutRequestsResult.error || payoutRecordsResult.error) {
        console.error("Dispatch driver payout summary unavailable",
          payoutRequestsResult.error?.message, payoutRecordsResult.error?.message);
        return reply(503, { error: "dispatch_financial_summary_unavailable" });
      }
      for (const waybill of waybills) {
        const waybillEarnings = (earningsResult.data ?? []).filter((row: Record<string, unknown>) => row.waybill === waybill);
        const linkedRequestIds = [...new Set(waybillEarnings
          .map((row: Record<string, unknown>) => typeof row.payout_request_id === "string" ? row.payout_request_id : null)
          .filter((id: string | null): id is string => Boolean(id)))];
        const linkedRequest = (payoutRequestsResult.data ?? []).find((row: Record<string, unknown>) => linkedRequestIds.includes(String(row.id))) ?? null;
        const linkedTransfer = linkedRequest
          ? (payoutRecordsResult.data ?? []).find((row: Record<string, unknown>) => row.payout_request_id === linkedRequest.id) ?? null
          : null;
        financialByWaybill[waybill] = {
          payment: (paymentsResult.data ?? []).find((row: Record<string, unknown>) => row.booking_waybill === waybill) ?? null,
          refundRequest: (refundsResult.data ?? []).find((row: Record<string, unknown>) => row.waybill === waybill && ["pending", "provider_pending"].includes(String(row.status))) ?? null,
          driverEarnings: waybillEarnings,
          driverPayoutRequest: linkedRequest ? { ...linkedRequest, paystackTransfer: linkedTransfer } : null,
          fleetTransfer: (transfersResult.data ?? []).find((row: Record<string, unknown>) => row.waybill === waybill) ?? null
        };
      }
    }
    const ordersWithFinancials = orders.map((order: Record<string, unknown>) => ({
      ...order, financial: financialByWaybill[String(order.waybill)] ?? null
    }));
    const { data: driver } = isDriver
      ? await admin.from("driver_profiles").select("verification_status,availability_status,allow_stacked_orders,vehicle_type,average_rating,total_ratings,on_time_percentage,completion_percentage,performance_score,performance_tier").eq("user_id", actorId).maybeSingle()
      : { data: null };
    const { data: earningsLedger, error: earningsLedgerError } = isDriver
      ? await admin.from("driver_earnings_ledger")
        .select("event_type,amount_cents,waybill,description,created_at")
        .eq("driver_user_id", actorId)
        .order("created_at", { ascending: false }).limit(100)
      : { data: [], error: null };
    if (earningsLedgerError) return reply(500, { error: "driver_earnings_unavailable" });
    const earningsSummary = (earningsLedger ?? []).reduce((summary: { earned: number; adjustments: number; total: number }, entry: Record<string, unknown>) => {
      const amount = Number(entry.amount_cents || 0);
      summary.total += amount;
      if (entry.event_type === "earning") summary.earned += amount;
      else summary.adjustments += amount;
      return summary;
    }, { earned: 0, adjustments: 0, total: 0 });
    const activeWaybills=(orders as Array<Record<string,unknown>>).filter(order=>["assigned","accepted","picked_up","in_transit"].includes(String(order.status))).map(order=>String(order.waybill));
    const {data:routeStops}=isDriver&&activeWaybills.length
      ? await admin.from("driver_route_stops").select("id,order_id,stop_type,sequence_order,address,lat,lng,status,completed_at").eq("driver_id",actorId).in("order_id",activeWaybills).order("sequence_order")
      : {data:[]};
    const {data:recentRatings}=isDriver?await admin.from("delivery_ratings").select("stars").eq("driver_id",actorId).order("created_at",{ascending:false}).limit(50):{data:[]};
    const ratingBreakdown:Record<string,number>={"1":0,"2":0,"3":0,"4":0,"5":0};
    for(const rating of recentRatings??[]){const key=String(rating.stars);if(key in ratingBreakdown)ratingBreakdown[key]++;}
    const driverOrderCounts:Record<string,number>={};
    if(!isDriver)for(const order of orders as Array<Record<string,unknown>>){if(!["assigned","accepted","picked_up","in_transit"].includes(String(order.status)))continue;const id=String(order.driver_user_id||"");if(id)driverOrderCounts[id]=(driverOrderCounts[id]||0)+1;}
    const fleetDriverIds=Object.keys(driverOrderCounts);
    const {data:fleetRouteStops}=!isDriver&&fleetDriverIds.length
      ? await admin.from("driver_route_stops").select("driver_id,order_id,stop_type,sequence_order,address,status").in("driver_id",fleetDriverIds).neq("status","completed").order("sequence_order")
      : {data:[]};
    const driverIdsForQuality=[...new Set((orders as Array<Record<string,unknown>>).map(o=>String(o.driver_user_id||"")).filter(Boolean))];
    const {data:qualityAlerts}=!isDriver&&waybills.length?await admin.from("quality_alerts").select("id,order_id,driver_id,priority,reason,tags,status,created_at").in("order_id",waybills).neq("status","dismissed").order("created_at",{ascending:false}).limit(50):{data:[]};
    const {data:driverScores}=!isDriver&&driverIdsForQuality.length?await admin.from("driver_profiles").select("user_id,average_rating,total_ratings,on_time_percentage,completion_percentage,performance_score,performance_tier").in("user_id",driverIdsForQuality):{data:[]};
    const {data:approvedDrivers,error:approvedDriverError}=!isDriver
      ? await admin.from("driver_profiles")
        .select("user_id,phone,vehicle_type,vehicle_registration,can_go_online,user_profiles!inner(full_name)")
        .eq("verification_status","approved").eq("can_go_online",true)
        .order("created_at",{ascending:false}).limit(200)
      : {data:[],error:null};
    if(approvedDriverError)return reply(500,{error:"approved_driver_list_failed"});
    const {data:stagingTestDrivers,error:stagingTestDriverError}=!isDriver
      ? await admin.from("driver_profiles")
        .select("user_id,phone,vehicle_type,vehicle_registration,can_go_online,user_profiles!inner(full_name)")
        .in("user_id",["d13ad963-4181-4418-ad18-716321dcea13","4087474a-25e7-459f-8c1a-ac5cb8f7d505"])
        .order("created_at",{ascending:false})
      : {data:[],error:null};
    if(stagingTestDriverError)return reply(500,{error:"staging_test_driver_list_failed"});
    const {data:driverRanking,error:driverRankingError}=isDriver
      ? await admin.from("driver_verified_rankings")
          .select("rank_position,verified_deliveries,average_rating,total_ratings,performance_score,performance_tier")
          .eq("user_id",actorId).maybeSingle()
      : {data:null,error:null};
    if(driverRankingError)return reply(500,{error:"driver_ranking_lookup_failed"});
    return reply(200, { orders: ordersWithFinancials, driverProfile: driver, driverRanking, earningsLedger: earningsLedger ?? [], earningsSummary, routeStops:routeStops??[], driverOrderCounts, fleetRouteStops:fleetRouteStops??[], qualityAlerts:qualityAlerts??[], driverScores:driverScores??[], approvedDrivers:approvedDrivers??[], stagingTestDrivers:stagingTestDrivers??[], ratingBreakdown });
  }

  const raw = await req.text();
  if (raw.length > 4096) return reply(413, { error: "request_too_large" });
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return reply(400, { error: "invalid_json" }); }
  if (typeof body.waybill !== "string" || body.waybill.length > 100) return reply(400, { error: "invalid_waybill" });

  const { data: order, error: orderError } = await admin.from("customer_bookings")
    .select("waybill,owner_hash,recipient_phone,tracking_code,pickup,dropoff,recipient,status,driver_user_id,pin,pin_attempts,pin_locked_until,completed_at,failed_at,failure_reason,refunded_at,arrived_pickup_at,arrived_dropoff_at,assistance_requested,assistance_status,pickup_latitude,pickup_longitude,dropoff_latitude,dropoff_longitude,payment_method,paid_at,counter_offer,counter_offer_status,original_price,price,customer_total_cents,platform_fee_cents,voucher_discount_cents")
    .eq("waybill", body.waybill).maybeSingle();
  if (orderError) return reply(500, { error: "delivery_lookup_failed" });
  if (!order) return reply(404, { error: "delivery_not_found" });

  if (isDispatcher && body.action === "counter_offer_decision") {
    if (order.status !== "pending" || order.driver_user_id || order.refunded_at)
      return reply(409, { error: "counter_offer_booking_not_open" });
    if (order.counter_offer_status !== "pending" || !order.counter_offer || Number(order.counter_offer) <= 0)
      return reply(409, { error: "no_pending_customer_counter_offer" });
    if (body.decision !== "accepted" && body.decision !== "rejected")
      return reply(400, { error: "choose_accept_or_reject_counter_offer" });

    const accepted = body.decision === "accepted";
    const offeredFare = Number(order.counter_offer);
    const discountCents = Number(order.voucher_discount_cents || 0);
    const update: Record<string, unknown> = { counter_offer_status: body.decision };
    if (accepted) {
      const offeredFareCents = Math.round(offeredFare * 100);
      const platformFeeCents = Number(order.platform_fee_cents || 0);
      const appliedDiscountCents = Math.min(discountCents, Math.max(0, offeredFareCents - 100));
      update.original_price = Number(order.original_price ?? order.price);
      update.price = offeredFare;
      update.voucher_discount_cents = appliedDiscountCents;
      update.customer_total_cents = offeredFareCents + platformFeeCents - appliedDiscountCents;
    }
    const { data: savedOffer, error: offerError } = await admin.from("customer_bookings")
      .update(update)
      .eq("waybill", order.waybill)
      .eq("status", "pending")
      .is("driver_user_id", null)
      .is("refunded_at", null)
      .eq("counter_offer_status", "pending")
      .select("waybill,counter_offer_status,price,customer_total_cents")
      .maybeSingle();
    if (offerError) {
      console.error("Customer counteroffer decision failed", offerError.message);
      return reply(500, { error: "counter_offer_decision_save_failed" });
    }
    if (!savedOffer) return reply(409, { error: "counter_offer_decision_changed_refresh" });
    const { error: auditError } = await admin.from("delivery_status_events").insert({
      waybill: order.waybill,
      actor_user_id: actorId,
      previous_status: "pending",
      new_status: "pending",
      notes: accepted ? "Dispatch accepted the customer's counteroffer" : "Dispatch rejected the customer's counteroffer",
    });
    if (auditError) console.error("Counteroffer audit event insert failed", auditError.message);
    return reply(200, {
      updated: true,
      counter_offer_status: savedOffer.counter_offer_status,
      price: savedOffer.price,
      customer_total_cents: savedOffer.customer_total_cents,
    });
  }

  if (isDispatcher && body.action === "assistance_decision") {
    if (!order.assistance_requested || order.assistance_status !== "requested_pending_dispatch_confirmation")
      return reply(409, { error: "no_pending_assistance_request" });
    if (body.decision !== "accepted" && body.decision !== "declined")
      return reply(400, { error: "choose_accept_or_decline" });
    const { error } = await admin.from("customer_bookings")
      .update({ assistance_status: body.decision }).eq("waybill", order.waybill);
    if (error) return reply(500, { error: "assistance_decision_save_failed" });
    return reply(200, { updated: true, assistance_status: body.decision });
  }

  if (isDispatcher && body.action === "failed_delivery_reassign") {
    if (order.status !== "failed") return reply(409, { error: "delivery_is_not_failed" });
    if (order.refunded_at || (order.payment_method !== "cash" && !order.paid_at))
      return reply(409, { error: "failed_delivery_not_eligible_for_reassignment" });
    if (typeof body.driver_id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.driver_id))
      return reply(400, { error: "choose_a_valid_replacement_driver" });
    if (body.driver_id === order.driver_user_id)
      return reply(400, { error: "choose_a_different_driver" });
    if (typeof body.resolution_note !== "string" || body.resolution_note.trim().length < 3 || body.resolution_note.length > 300)
      return reply(400, { error: "enter_a_short_dispatch_resolution_note" });

    const { data: driver, error: driverError } = await admin.from("driver_profiles")
      .select("user_id,verification_status,can_go_online,vehicle_type,allow_stacked_orders")
      .eq("user_id", body.driver_id).maybeSingle();
    if (driverError) return reply(500, { error: "replacement_driver_lookup_failed" });
    if (!driver || driver.verification_status !== "approved" || !driver.can_go_online)
      return reply(409, { error: "replacement_driver_not_available_or_approved" });
    const { data: driverAccount, error: accountError } = await admin.from("user_profiles")
      .select("account_status").eq("id", driver.user_id).maybeSingle();
    if (accountError) return reply(500, { error: "replacement_driver_account_lookup_failed" });
    if (!driverAccount || driverAccount.account_status !== "active")
      return reply(409, { error: "replacement_driver_account_not_active" });
    const { data: eligible, error: eligibilityError } = await admin.rpc("driver_can_accept_work", {
      p_driver_user_id: driver.user_id
    });
    if (eligibilityError || eligible !== true)
      return reply(409, { error: "replacement_driver_not_cleared_to_accept_work" });
    const { data: activeCount, error: countError } = await admin.rpc("driver_active_order_count", {
      p_driver_id: driver.user_id
    });
    if (countError) return reply(500, { error: "replacement_driver_capacity_check_failed" });
    const vehicleKey = /motor/i.test(driver.vehicle_type || "") ? "motorbike"
      : /bakkie|van|panel/i.test(driver.vehicle_type || "") ? "bakkie/panel van"
      : /truck|ton/i.test(driver.vehicle_type || "") ? "truck" : "hatchback/sedan";
    const { data: vehicleClass, error: vehicleError } = await admin.from("vehicle_classes")
      .select("max_concurrent_orders").eq("vehicle_type", vehicleKey).maybeSingle();
    if (vehicleError) return reply(500, { error: "replacement_driver_vehicle_capacity_unavailable" });
    if (Number(activeCount || 0) >= Number(vehicleClass?.max_concurrent_orders || 1))
      return reply(409, { error: "replacement_driver_capacity_reached" });
    if (Number(activeCount || 0) > 0 && !driver.allow_stacked_orders)
      return reply(409, { error: "replacement_driver_stacking_disabled" });

    const { data: reassignmentResult, error: reassignmentError } = await admin.rpc("reassign_failed_delivery_atomic", {
      p_waybill: order.waybill,
      p_expected_driver: order.driver_user_id,
      p_replacement_driver: driver.user_id,
      p_actor_user_id: actorId,
      p_resolution_note: body.resolution_note.trim()
    });
    if (reassignmentError) {
      console.error("Atomic failed-delivery reassignment failed", reassignmentError.message);
      const conflict = /changed_refresh|not_eligible|delivery_not_found|capacity_reached|stacked_delivery_temporarily_disabled|choose_a_different_driver|not_available_or_approved|account_not_active|not_cleared_to_accept_work/i.test(reassignmentError.message);
      return reply(conflict ? 409 : 500, {
        error: conflict ? reassignmentError.message : "failed_delivery_reassignment_transaction_failed"
      });
    }
    return reply(200, reassignmentResult as Record<string, unknown>);
  }

  if (isDispatcher && body.action === "assign") {
    if (["delivered", "failed", "cancelled"].includes(order.status) || order.refunded_at)
      return reply(409, { error: "delivery_is_closed" });
    if (order.status !== "pending" || order.driver_user_id)
      return reply(409, { error: "delivery_not_open_for_assignment" });
    if (order.counter_offer_status === "pending")
      return reply(409, { error: "counter_offer_decision_required_before_assignment" });
    // Payment bypass is limited to the two allowlisted staging customers and
    // the two designated staging test drivers, as proven by the eligibility RPC.
    if (typeof body.driver_id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.driver_id))
      return reply(400, { error: "enter_valid_driver_account_id" });
    const assignedDriverId = body.driver_id;
    const { data: assignmentResult, error: assignmentError } = await admin.rpc("dispatch_assign_booking_atomic", {
      p_waybill: order.waybill,
      p_driver_user_id: assignedDriverId,
      p_actor_user_id: actorId
    });
    if (assignmentError) {
      console.error("Atomic Admin dispatch assignment failed", assignmentError.message);
      const conflict = /not_open_for_assignment|counter_offer_decision_required|payment_confirmation_required|driver_not_found|driver_not_approved|driver_account_not_active|onboarding_documents|capacity_reached|stacked_delivery_temporarily_disabled|not_authorized/i.test(assignmentError.message);
      const mapped = /stacked_delivery_temporarily_disabled/.test(assignmentError.message)
        ? "stacked_delivery_temporarily_disabled_until_road_route_verification"
        : /payment_confirmation_required/.test(assignmentError.message)
          ? "payment_confirmation_required_before_assignment"
          : /counter_offer_decision_required/.test(assignmentError.message)
            ? "counter_offer_decision_required_before_assignment"
          : /driver_not_approved/.test(assignmentError.message)
            ? "driver_not_approved"
            : /driver_account_not_active/.test(assignmentError.message)
              ? "driver_account_not_active"
              : /onboarding_documents/.test(assignmentError.message)
                ? "driver_onboarding_documents_or_background_clearance_incomplete"
                : /capacity_reached/.test(assignmentError.message)
                  ? "driver_capacity_reached"
                  : /delivery_not_open_for_assignment/.test(assignmentError.message)
                    ? "delivery_assignment_changed_retry"
                    : "assignment_failed";
      return reply(conflict ? 409 : 500, { error: mapped });
    }
    if (!assignmentResult?.assigned) return reply(409, { error: "delivery_assignment_changed_retry" });
    const [{data:sender},{data:driverContact},{data:driverUser}]=await Promise.all([
      admin.from("customer_profiles").select("phone").eq("owner_hash",order.owner_hash).maybeSingle(),
      admin.from("driver_profiles").select("phone,vehicle_registration").eq("user_id",assignedDriverId).maybeSingle(),
      admin.from("user_profiles").select("full_name").eq("id",assignedDriverId).maybeSingle()
    ]);
    const trackingCode=String(order.tracking_code||order.waybill||"");
    const appUrl=(Deno.env.get("CUSTOMER_APP_URL")||"https://bongat061-swifthaul-sa.github.io/swifthaul-sa-preview").replace(/\/$/,"");
    const trackingUrl=appUrl+"/track/"+encodeURIComponent(trackingCode);
    const payload={driver_first_name:String(driverUser?.full_name||"Your driver").trim().split(/\s+/)[0],vehicle_registration:String(driverContact?.vehicle_registration||""),tracking_url:trackingUrl,pickup_area:String(order.pickup||""),dropoff_area:String(order.dropoff||"")};
    if(sender?.phone&&order.recipient_phone)await sendNotification({event_type:"order_dispatched",recipients:[{recipient_type:"sender",recipient_phone:sender.phone},{recipient_type:"recipient",recipient_phone:order.recipient_phone}],payload_json:payload});
    else console.error("Dispatch notification skipped: sender or recipient phone missing",order.waybill);
    await sendPush(assignedDriverId,"New delivery assigned","A new delivery is waiting for your acceptance.","./index.html?page=deliveries&waybill="+encodeURIComponent(String(order.waybill)),String(order.waybill)+"-assigned");
    await sendPush(String(order.owner_hash||""),"Delivery assigned","Your delivery has been assigned. Your driver will accept shortly.","./customer.html?page=activity&waybill="+encodeURIComponent(String(order.waybill)),String(order.waybill)+"-assigned");
    return reply(200, { assigned: true });
  }

  if (!isDriver) return reply(403, { error: "driver_action_required" });
  if (order.driver_user_id !== actorId) return reply(404, { error: "delivery_not_found" });
  if (order.refunded_at || ["delivered", "failed", "cancelled"].includes(order.status))
    return reply(409, { error: "delivery_is_closed" });

  const applyDriverProgress = async (action: string, pin?: string, reason?: string) => {
    const { data, error } = await admin.rpc("driver_dispatch_progress_atomic", {
      p_action: action,
      p_waybill: order.waybill,
      p_actor_user_id: actorId,
      p_pin: pin ?? null,
      p_reason: reason ?? null
    });
    if (error) {
      console.error("Atomic Driver progress transition failed", error.message);
      const invalidInput = /invalid_driver_progress_request|provide_delivery_failure_reason|enter_recipient_four_digit_pin/i.test(error.message);
      const conflict = /invalid_status_transition|must_accept_delivery|must_be_in_transit|confirm_arrived|payment_required|delivery_is_closed|not_found|account_not_active|not_cleared/i.test(error.message);
      const status = invalidInput ? 400 : conflict ? 409 : 500;
      return {
        response: reply(status, {
          error: status === 500 ? "driver_progress_transaction_failed" : error.message
        }),
        data: null as Record<string, unknown> | null
      };
    }
    const result = (data ?? {}) as Record<string, unknown>;
    if (typeof result.error === "string") {
      const code = result.error;
      const status = code === "pin_entry_locked_retry_later" ? 429
        : code === "incorrect_recipient_pin" || code === "enter_recipient_four_digit_pin" ? 400
        : 409;
      return { response: reply(status, { error: code }), data: null as Record<string, unknown> | null };
    }
    return { response: null as Response | null, data: result };
  };

  if (body.action === "arrive_pickup") {
    if (order.status !== "accepted") return reply(409, { error: "driver_must_accept_delivery_before_pickup_arrival" });
    const { response, data } = await applyDriverProgress("arrive_pickup");
    if (response) return response;
    if (data?.first_arrival === true) {
      await notifyCustomerMilestone(order,"driver_arrived_pickup","Your driver has arrived at pickup","Your driver has arrived at the pickup address.");
    }
    return reply(200,{updated:true,checkpoint:"arrived_pickup"});
  }
  if (body.action === "arrive_dropoff") {
    if (order.status !== "in_transit") return reply(409, { error: "delivery_must_be_in_transit_before_dropoff_arrival" });
    const { response, data } = await applyDriverProgress("arrive_dropoff");
    if (response) return response;
    if (data?.first_arrival === true) {
      await notifyCustomerMilestone(order,"driver_arrived_dropoff","Your driver has arrived at delivery","Your driver has arrived at the delivery address.");
      if (order.recipient_phone && /^\d{4}$/.test(String(order.pin || ""))) {
        await sendNotification({event_type:"delivery_otp",recipient_type:"recipient",recipient_phone:order.recipient_phone,payload_json:{otp:String(order.pin),waybill:order.waybill}});
      }
    }
    return reply(200,{updated:true,checkpoint:"arrived_dropoff"});
  }
  const transitions: Record<string, string> = {
    accept: "accepted",
    pickup: "picked_up",
    in_transit: "in_transit",
  };
  if (typeof body.action === "string" && transitions[body.action]) {
    const { response, data } = await applyDriverProgress(body.action);
    if (response) return response;
    if (body.action === "accept") {
      await notifyCustomerMilestone(order,"driver_en_route_pickup","Your driver accepted the delivery","Your driver has accepted your delivery and is on the way to pickup. Please choose Paystack or cash before pickup.");
    }
    if (body.action === "in_transit") {
      await notifyCustomerMilestone(order,"driver_en_route_dropoff","Your parcel is on the way","Your parcel has been collected and your driver is on the way to the delivery address.");
    }
    return reply(200, { updated: true, status: data?.status ?? transitions[body.action] });
  }
  if (body.action === "fail") {
    const { response, data } = await applyDriverProgress("fail", undefined, typeof body.reason === "string" ? body.reason.trim() : undefined);
    if (response) return response;
    return reply(200, { updated: true, status: data?.status ?? "failed" });
  }
  if (body.action === "complete") {
    const { response, data } = await applyDriverProgress("complete", typeof body.pin === "string" ? body.pin : undefined);
    if (response) return response;
    await notifyCustomerMilestone(order,"delivery_completed","Your delivery is complete","Your parcel has been delivered successfully. The recipient PIN was verified and delivery is complete.");
    return reply(200, { completed: true, status: data?.status ?? "delivered" });
  }
  return reply(400, { error: "unknown_dispatch_action" });
});
