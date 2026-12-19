import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const BUCKET = "driver-cargo-evidence";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json"
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const activeStatuses = ["assigned", "accepted", "picked_up", "in_transit"];
const numberIn = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const cleanText = (v: unknown, max = 120) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const safePath = (v: unknown, actor: string, folder: string) =>
  typeof v === "string" && v.length <= 500 &&
  v.startsWith(actor + "/" + folder + "/") && !v.includes("..");

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!["GET", "POST"].includes(req.method)) return reply(405, { error: "method_not_allowed" });
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return reply(401, { error: "missing_bearer_token" });
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return reply(503, { error: "server_configuration_error" });
    const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await auth.auth.getUser(token);
    if (authError || !authData.user) return reply(401, { error: "invalid_or_expired_session" });
    const actor = authData.user.id;
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: profile, error: profileError } = await db.from("user_profiles")
      .select("role,account_status,full_name").eq("id", actor).maybeSingle();
    if (profileError) return reply(500, { error: "profile_lookup_failed" });
    if (!profile || profile.account_status !== "active") return reply(403, { error: "account_not_active" });
    const isDriver = profile.role === "driver";
    const isAdmin = ["admin", "company_admin", "dispatcher"].includes(profile.role);
    if (!isDriver && !isAdmin) return reply(403, { error: "cargo_verification_access_required" });

    const signedEvidence = async (path: string | null | undefined) => {
      if (!path) return null;
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 300);
      return error ? null : data?.signedUrl ?? null;
    };

    if (req.method === "GET") {
      if (isDriver) {
        const [{ data: capacity, error: capacityError }, { data: bookings, error: bookingsError }, { data: offers, error: offersError }, { data: driver, error: driverError }] = await Promise.all([
          db.from("driver_vehicle_capacity_profiles").select("*").eq("driver_user_id", actor).maybeSingle(),
          db.from("customer_bookings").select("waybill,status,vehicle,pickup,dropoff,load").eq("driver_user_id", actor).in("status", activeStatuses).order("created_at", { ascending: false }),
          db.from("driver_delivery_offers").select("waybill,status,expires_at").eq("driver_user_id", actor).eq("status", "offered").gt("expires_at", new Date().toISOString()).order("offered_at", { ascending: false }),
          db.from("driver_profiles").select("vehicle_registration,vehicle_make,vehicle_model,vehicle_year,vehicle_gvm_kg").eq("user_id", actor).maybeSingle()
        ]);
        if (capacityError || bookingsError || offersError || driverError) return reply(500, { error: "cargo_workspace_load_failed" });
        const waybills = [...new Set([...(bookings ?? []).map(x => x.waybill), ...(offers ?? []).map(x => x.waybill)])];
        const { data: measurements, error: measurementError } = waybills.length
          ? await db.from("driver_cargo_measurements").select("*").eq("driver_user_id", actor).in("waybill", waybills)
          : { data: [], error: null };
        if (measurementError) return reply(500, { error: "cargo_measurements_load_failed" });
        return reply(200, { capacity, driver, bookings: bookings ?? [], offers: offers ?? [], measurements: measurements ?? [] });
      }
      const [{ data: capacities, error: capacityError }, { data: measurements, error: measurementError }, { data: loads, error: loadError }] = await Promise.all([
        db.from("driver_vehicle_capacity_profiles").select("*").eq("verification_status", "pending").order("updated_at", { ascending: true }).limit(100),
        db.from("driver_cargo_measurements").select("*").eq("review_status", "pending").order("updated_at", { ascending: true }).limit(200),
        db.from("driver_cargo_load_verifications").select("*").eq("verification_status", "pending").order("created_at", { ascending: true }).limit(100)
      ]);
      if (capacityError || measurementError || loadError) return reply(500, { error: "cargo_review_queue_load_failed" });
      const driverIds = [...new Set([...(capacities ?? []).map(x => x.driver_user_id), ...(measurements ?? []).map(x => x.driver_user_id), ...(loads ?? []).map(x => x.driver_user_id)])];
      const { data: driverUsers, error: userError } = driverIds.length
        ? await db.from("user_profiles").select("id,full_name").in("id", driverIds)
        : { data: [], error: null };
      if (userError) return reply(500, { error: "cargo_review_driver_lookup_failed" });
      const names = new Map((driverUsers ?? []).map(x => [x.id, x.full_name]));
      const withCapacityEvidence = await Promise.all((capacities ?? []).map(async row => ({ ...row, driver_name: names.get(row.driver_user_id) ?? "Driver", evidence_url: await signedEvidence(row.evidence_storage_path) })));
      const withMeasurements = await Promise.all((measurements ?? []).map(async row => ({
        ...row, driver_name: names.get(row.driver_user_id) ?? "Driver",
        evidence_urls: await Promise.all((row.evidence_storage_paths ?? []).map((path: string) => signedEvidence(path)))
      })));
      const withLoads = await Promise.all((loads ?? []).map(async row => ({ ...row, driver_name: names.get(row.driver_user_id) ?? "Driver", loaded_cargo_photo_url: await signedEvidence(row.loaded_cargo_photo_path) })));
      return reply(200, { capacities: withCapacityEvidence, measurements: withMeasurements, loads: withLoads });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return reply(400, { error: "invalid_json_body" });

    if (isDriver && body.action === "save_vehicle_capacity") {
      const registration = cleanText(body.vehicle_registration, 30).toUpperCase().replace(/\s+/g, "");
      const make = cleanText(body.vehicle_make, 60), model = cleanText(body.vehicle_model, 60);
      const year = Number(body.vehicle_year), gvm = Number(body.gvm_kg), tare = Number(body.tare_kg), payload = Number(body.payload_capacity_kg);
      const length = Number(body.usable_cargo_length_cm), width = Number(body.usable_cargo_width_cm), height = Number(body.usable_cargo_height_cm);
      const method = body.measurement_method;
      const evidence = body.evidence_storage_path;
      if (!registration || !make || !model || !Number.isInteger(year) || !numberIn(year, 1950, 2100) ||
          !numberIn(gvm, 1, 100000) || !numberIn(tare, 1, gvm - 0.01) || !numberIn(payload, 1, gvm - tare) ||
          !numberIn(length, 1, 50000) || !numberIn(width, 1, 10000) || !numberIn(height, 1, 10000) ||
          !["manufacturer_spec", "manual_tape"].includes(method) || !safePath(evidence, actor, "vehicle"))
        return reply(400, { error: "complete_vehicle_capacity_details_and_evidence_required" });
      const { data: driver, error: driverError } = await db.from("driver_profiles")
        .select("vehicle_registration").eq("user_id", actor).maybeSingle();
      if (driverError || !driver) return reply(404, { error: "driver_profile_not_found" });
      if (registration !== String(driver.vehicle_registration ?? "").toUpperCase().replace(/\s+/g, ""))
        return reply(409, { error: "vehicle_registration_must_match_verified_driver_profile" });
      if (!await signedEvidence(evidence)) return reply(400, { error: "vehicle_evidence_file_not_found" });
      const { data, error } = await db.from("driver_vehicle_capacity_profiles").upsert({
        driver_user_id: actor, vehicle_registration: registration, vehicle_make: make, vehicle_model: model,
        vehicle_year: year, gvm_kg: gvm, tare_kg: tare, payload_capacity_kg: payload,
        usable_cargo_length_cm: length, usable_cargo_width_cm: width, usable_cargo_height_cm: height,
        measurement_method: method, evidence_storage_path: evidence, verification_status: "pending",
        admin_review_note: null, reviewed_by: null, reviewed_at: null, updated_at: new Date().toISOString()
      }, { onConflict: "driver_user_id" }).select().single();
      if (error) return reply(500, { error: "vehicle_capacity_save_failed" });
      return reply(200, { saved: true, capacity: data, message: "Vehicle details submitted for Company Admin verification." });
    }

    if (isDriver && body.action === "save_parcel_measurement") {
      const waybill = cleanText(body.waybill, 100);
      const weight = Number(body.measured_weight_kg), length = Number(body.length_cm), width = Number(body.width_cm), height = Number(body.height_cm);
      const method = body.measurement_method, confidence = body.confidence;
      const paths = Array.isArray(body.evidence_storage_paths) ? body.evidence_storage_paths : [];
      if (!waybill || !numberIn(weight, 0.01, 8000) || !numberIn(length, 0.1, 50000) ||
          !numberIn(width, 0.1, 10000) || !numberIn(height, 0.1, 10000) ||
          !["manual_tape", "camera_reference"].includes(method) ||
          !["low", "medium", "high"].includes(confidence) || paths.length < 1 || paths.length > 6 ||
          !paths.every((path: unknown) => safePath(path, actor, "parcels")))
        return reply(400, { error: "valid_parcel_measurements_and_photo_evidence_required" });
      const [{ data: booking }, { data: offer }] = await Promise.all([
        db.from("customer_bookings").select("waybill,driver_user_id,status").eq("waybill", waybill).maybeSingle(),
        db.from("driver_delivery_offers").select("id").eq("driver_user_id", actor).eq("waybill", waybill).eq("status", "offered").gt("expires_at", new Date().toISOString()).maybeSingle()
      ]);
      if (!booking || !((booking.driver_user_id === actor && activeStatuses.includes(booking.status)) || (booking.status === "pending" && offer)))
        return reply(404, { error: "parcel_not_assigned_or_offered_to_this_driver" });
      for (const path of paths) if (!await signedEvidence(path)) return reply(400, { error: "parcel_photo_evidence_file_not_found" });
      const { data, error } = await db.from("driver_cargo_measurements").upsert({
        driver_user_id: actor, waybill, measured_weight_kg: weight, length_cm: length, width_cm: width, height_cm: height,
        measurement_method: method, confidence, evidence_storage_paths: paths, driver_confirmed: true,
        review_status: "pending", admin_review_note: null, reviewed_by: null, reviewed_at: null,
        measured_at: new Date().toISOString(), updated_at: new Date().toISOString()
      }, { onConflict: "driver_user_id,waybill" }).select().single();
      if (error) return reply(500, { error: "parcel_measurement_save_failed" });
      return reply(200, { saved: true, measurement: data, message: "Parcel measurement submitted for review." });
    }

    if (isDriver && body.action === "confirm_combined_load") {
      const candidate = cleanText(body.candidate_waybill, 100);
      const included = Array.isArray(body.included_waybills) ? [...new Set(body.included_waybills.filter((x: unknown) => typeof x === "string").map((x: string) => x.trim()).filter(Boolean))] : [];
      const photo = body.loaded_cargo_photo_path;
      if (!candidate || included.length < 2 || included.length > 26 || !included.includes(candidate) ||
          body.physical_space_confirmed !== true || !safePath(photo, actor, "loads"))
        return reply(400, { error: "confirm_physical_fit_and_submit_loaded_cargo_photo" });
      const [{ data: capacity }, { data: driver }, { data: activeBookings }, { data: offer }] = await Promise.all([
        db.from("driver_vehicle_capacity_profiles").select("*").eq("driver_user_id", actor).eq("verification_status", "approved").maybeSingle(),
        db.from("driver_profiles").select("vehicle_registration").eq("user_id", actor).maybeSingle(),
        db.from("customer_bookings").select("waybill").eq("driver_user_id", actor).in("status", activeStatuses),
        db.from("driver_delivery_offers").select("id").eq("driver_user_id", actor).eq("waybill", candidate).eq("status", "offered").gt("expires_at", new Date().toISOString()).maybeSingle()
      ]);
      if (!capacity || !driver || capacity.vehicle_registration !== String(driver.vehicle_registration ?? "").toUpperCase().replace(/\s+/g, ""))
        return reply(409, { error: "admin_verified_vehicle_capacity_profile_required" });
      if (!offer) return reply(409, { error: "candidate_delivery_offer_expired_or_unavailable" });
      const expected = [...new Set([...(activeBookings ?? []).map(x => x.waybill), candidate])].sort();
      if (expected.length !== included.length || expected.some((x, i) => x !== [...included].sort()[i]))
        return reply(409, { error: "active_delivery_set_changed_refresh_and_confirm_again" });
      const { data: measurements, error: measurementError } = await db.from("driver_cargo_measurements")
        .select("waybill,measured_weight_kg,length_cm,width_cm,height_cm,driver_confirmed")
        .eq("driver_user_id", actor).in("waybill", included);
      if (measurementError || (measurements ?? []).length !== included.length || (measurements ?? []).some(x => !x.driver_confirmed))
        return reply(409, { error: "measure_every_parcel_and_confirm_each_measurement_first" });
      const combined = (measurements ?? []).reduce((sum, x) => sum + Number(x.measured_weight_kg), 0);
      if (combined > Number(capacity.payload_capacity_kg))
        return reply(409, { error: "combined_measured_weight_exceeds_verified_vehicle_payload" });
      const bay = [Number(capacity.usable_cargo_length_cm), Number(capacity.usable_cargo_width_cm), Number(capacity.usable_cargo_height_cm)];
      const fitsBay = (parcel: any) => {
        const sides = [Number(parcel.length_cm), Number(parcel.width_cm), Number(parcel.height_cm)].sort((a, b) => b - a);
        const available = [...bay].sort((a, b) => b - a);
        return sides.every((side, index) => side <= available[index]);
      };
      if ((measurements ?? []).some(x => !fitsBay(x)))
        return reply(409, { error: "one_or_more_parcels_do_not_fit_vehicle_cargo_bay_even_when_rotated" });
      const bayVolume = bay.reduce((a, b) => a * b, 1);
      const totalVolume = (measurements ?? []).reduce((sum, x) => sum + Number(x.length_cm) * Number(x.width_cm) * Number(x.height_cm), 0);
      if (totalVolume > bayVolume)
        return reply(409, { error: "combined_parcel_volume_exceeds_usable_vehicle_space" });
      if (!await signedEvidence(photo)) return reply(400, { error: "loaded_cargo_photo_not_found" });
      const { data, error } = await db.from("driver_cargo_load_verifications").insert({
        driver_user_id: actor, candidate_waybill: candidate, included_waybills: expected,
        vehicle_payload_capacity_kg: capacity.payload_capacity_kg, combined_measured_weight_kg: Number(combined.toFixed(2)),
        physical_space_confirmed: true, loaded_cargo_photo_path: photo
      }).select().single();
      if (error) return reply(500, { error: "combined_load_submission_failed" });
      return reply(200, { submitted: true, verification: data, message: "Combined load submitted for Company Admin review. This does not yet enable stacked delivery acceptance." });
    }

    if (isAdmin && body.action === "review") {
      const type = body.record_type, id = cleanText(body.record_id, 64);
      const decision = body.decision, note = cleanText(body.note, 500);
      if (!["vehicle_capacity", "parcel_measurement", "combined_load"].includes(type) ||
          !/^[0-9a-f-]{36}$/i.test(id) || !["approved", "rejected"].includes(decision))
        return reply(400, { error: "invalid_cargo_review_decision" });
      if (type === "vehicle_capacity") {
        const { data, error } = await db.from("driver_vehicle_capacity_profiles").update({
          verification_status: decision, admin_review_note: note || null, reviewed_by: actor, reviewed_at: new Date().toISOString()
        }).eq("driver_user_id", id).eq("verification_status", "pending").select().maybeSingle();
        if (error || !data) return reply(409, { error: "vehicle_capacity_review_already_processed_or_not_found" });
        return reply(200, { reviewed: true, record_type: type, verification_status: decision });
      }
      if (type === "parcel_measurement") {
        const { data, error } = await db.from("driver_cargo_measurements").update({
          review_status: decision, admin_review_note: note || null, reviewed_by: actor, reviewed_at: new Date().toISOString()
        }).eq("id", id).eq("review_status", "pending").select().maybeSingle();
        if (error || !data) return reply(409, { error: "parcel_measurement_review_already_processed_or_not_found" });
        return reply(200, { reviewed: true, record_type: type, review_status: decision });
      }
      const { data: load } = await db.from("driver_cargo_load_verifications").select("*").eq("id", id).eq("verification_status", "pending").maybeSingle();
      if (!load) return reply(409, { error: "combined_load_review_already_processed_or_not_found" });
      if (decision === "approved") {
        const [{ data: capacity }, { data: measurements }, { data: activeBookings }, { data: driver }] = await Promise.all([
          db.from("driver_vehicle_capacity_profiles").select("*").eq("driver_user_id", load.driver_user_id).eq("verification_status", "approved").maybeSingle(),
          db.from("driver_cargo_measurements").select("waybill,review_status,driver_confirmed,measured_weight_kg,length_cm,width_cm,height_cm").eq("driver_user_id", load.driver_user_id).in("waybill", load.included_waybills),
          db.from("customer_bookings").select("waybill").eq("driver_user_id", load.driver_user_id).in("status", activeStatuses),
          db.from("driver_profiles").select("vehicle_registration").eq("user_id", load.driver_user_id).maybeSingle()
        ]);
        const activeSet = [...new Set([...(activeBookings ?? []).map(x => x.waybill), load.candidate_waybill])].sort();
        const submittedSet = [...load.included_waybills].sort();
        const actualCombinedWeight = (measurements ?? []).reduce((sum, x) => sum + Number(x.measured_weight_kg), 0);
        const bay = capacity ? [Number(capacity.usable_cargo_length_cm), Number(capacity.usable_cargo_width_cm), Number(capacity.usable_cargo_height_cm)] : [];
        const fitsBay = (parcel: any) => {
          const sides = [Number(parcel.length_cm), Number(parcel.width_cm), Number(parcel.height_cm)].sort((a, b) => b - a);
          const available = [...bay].sort((a, b) => b - a);
          return sides.every((side, index) => side <= available[index]);
        };
        const totalVolume = (measurements ?? []).reduce((sum, x) => sum + Number(x.length_cm) * Number(x.width_cm) * Number(x.height_cm), 0);
        const bayVolume = bay.reduce((a, b) => a * b, 1);
        const registrationMatches = capacity && driver &&
          capacity.vehicle_registration === String(driver.vehicle_registration ?? "").toUpperCase().replace(/\s+/g, "");
        if (!capacity || !registrationMatches ||
            Number(capacity.payload_capacity_kg) < actualCombinedWeight ||
            Math.abs(actualCombinedWeight - Number(load.combined_measured_weight_kg)) > 0.01 ||
            (measurements ?? []).length !== load.included_waybills.length ||
            (measurements ?? []).some(x => x.review_status !== "approved" || x.driver_confirmed !== true || !fitsBay(x)) ||
            load.physical_space_confirmed !== true ||
            totalVolume > bayVolume ||
            activeSet.length !== submittedSet.length || activeSet.some((x, i) => x !== submittedSet[i]))
          return reply(409, { error: "load_requires_approved_capacity_and_measurements_and_unchanged_active_delivery_set" });
      }
      const { data, error } = await db.from("driver_cargo_load_verifications").update({
        verification_status: decision, admin_review_note: note || null, reviewed_by: actor, reviewed_at: new Date().toISOString()
      }).eq("id", id).eq("verification_status", "pending").select().maybeSingle();
      if (error || !data) return reply(409, { error: "combined_load_review_changed_refresh" });
      return reply(200, { reviewed: true, record_type: type, verification_status: decision });
    }
    return reply(400, { error: "unknown_cargo_verification_action" });
  } catch (error) {
    console.error("cargo-verification error", error instanceof Error ? error.message : "unknown");
    return reply(500, { error: "cargo_verification_request_failed" });
  }
});
