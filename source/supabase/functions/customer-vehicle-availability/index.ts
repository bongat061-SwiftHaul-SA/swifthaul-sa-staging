import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers });
const distanceKm = (a: number, b: number, c: number, d: number) => {
  const rad = Math.PI / 180, x = (c - a) * rad, y = (d - b) * rad;
  const q = Math.sin(x / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(y / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(q), Math.sqrt(1 - q));
};
const classes = [
  { id: "motorbike", label: "Motorbike", nearbyKm: 10 },
  { id: "sa_van", label: "SA Van", nearbyKm: 15 },
  { id: "bakkie", label: "Bakkie", nearbyKm: 20 },
  { id: "closed_truck_4t", label: "4-Ton H1 / Closed Truck", nearbyKm: 25 },
  { id: "freight_truck_8t", label: "8-Ton Freight Truck", nearbyKm: 30 },
] as const;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  const token = (req.headers.get("Authorization") ?? "").match(/^Bearer\\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "sign_in_required" });
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(500, { error: "server_configuration_error" });
  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "invalid_or_expired_session" });
  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: customer, error: customerError } = await db.from("user_profiles")
    .select("role,account_status").eq("id", authData.user.id).maybeSingle();
  if (customerError) return reply(500, { error: "customer_profile_lookup_failed" });
  if (!customer || customer.role !== "customer" || customer.account_status !== "active")
    return reply(403, { error: "active_customer_account_required" });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply(400, { error: "invalid_json" }); }
  const lat = body.pickup_latitude, lng = body.pickup_longitude;
  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -35 || lat > -22 ||
      typeof lng !== "number" || !Number.isFinite(lng) || lng < 16 || lng > 33)
    return reply(400, { error: "valid_south_african_pickup_pin_required" });
  const requestedRadius = Number(body.radius_km || 30);
  if (!Number.isFinite(requestedRadius) || requestedRadius < 1 || requestedRadius > 30)
    return reply(400, { error: "radius_must_be_between_1_and_30_km" });

  const cutoff = new Date(Date.now() - 120_000).toISOString();
  const { data: drivers, error: driverError } = await db.from("driver_profiles")
    .select("user_id,verified_vehicle_class,verified_vehicle_capacity_tons,vehicle_verification_status,is_online,can_go_online,verification_status,allow_stacked_orders,customer_availability_map_opt_in")
    .eq("verification_status", "approved").eq("vehicle_verification_status", "verified")
    .eq("is_online", true).eq("can_go_online", true).eq("customer_availability_map_opt_in", true)
    .not("verified_vehicle_class", "is", null).limit(500);
  if (driverError) return reply(500, { error: "verified_vehicle_supply_lookup_failed" });
  if (!drivers?.length) return reply(200, {
    pickup: { latitude: lat, longitude: lng }, radiusKm: requestedRadius,
    classes: classes.map(v => ({ ...v, status: "unavailable", eligibleDrivers: 0, nearestDistanceKm: null })),
    updatedAt: new Date().toISOString(), freshnessSeconds: 120,
    note: "No verified, opted-in online vehicle supply was found. You may still request availability from dispatch.",
  });
  const ids = drivers.map(d => d.user_id);
  const [{ data: accounts, error: accountError }, { data: locations, error: locationError }] = await Promise.all([
    db.from("user_profiles").select("id").in("id", ids).eq("role", "driver").eq("account_status", "active"),
    db.from("driver_online_locations").select("driver_user_id,latitude,longitude,updated_at").in("driver_user_id", ids).gte("updated_at", cutoff).limit(500),
  ]);
  if (accountError || locationError) return reply(500, { error: "driver_presence_lookup_failed" });
  const activeIds = new Set((accounts || []).map(p => p.id));
  const locationsById = new Map((locations || []).map(p => [p.driver_user_id, p]));
  const capacityByClass = new Map<string, number>();
  const { data: capacities, error: capacityError } = await db.from("vehicle_classes").select("vehicle_type,max_concurrent_orders");
  if (capacityError) return reply(500, { error: "vehicle_capacity_lookup_failed" });
  for (const c of capacities || []) capacityByClass.set(String(c.vehicle_type), Number(c.max_concurrent_orders));
  const result = classes.map(vehicle => {
    const candidates = (drivers || []).filter(driver => {
      if (!activeIds.has(driver.user_id) || driver.verified_vehicle_class !== vehicle.id) return false;
      if (vehicle.id === "freight_truck_8t" && Number(driver.verified_vehicle_capacity_tons || 0) < 8) return false;
      const location = locationsById.get(driver.user_id);
      if (!location) return false;
      const km = distanceKm(lat, lng, Number(location.latitude), Number(location.longitude));
      return Number.isFinite(km) && km <= Math.min(requestedRadius, vehicle.nearbyKm);
    });
    return candidates;
  });
  const availability = [];
  for (let i = 0; i < classes.length; i++) {
    const vehicle = classes[i], candidates = result[i];
    let eligible = 0, nearest: number | null = null;
    for (const driver of candidates) {
      const location = locationsById.get(driver.user_id)!;
      const km = distanceKm(lat, lng, Number(location.latitude), Number(location.longitude));
      nearest = nearest === null ? km : Math.min(nearest, km);
      const capacityKey = vehicle.id === "motorbike" ? "motorbike" :
        vehicle.id === "sa_van" ? "sa van" :
        vehicle.id === "bakkie" ? "bakkie" : "truck";
      const max = capacityByClass.get(capacityKey) ?? (vehicle.id === "motorbike" ? 2 : 1);
      const { data: activeCount, error: countError } = await db.rpc("driver_active_order_count", { p_driver_id: driver.user_id });
      if (countError) return reply(500, { error: "driver_workload_lookup_failed" });
      const workloadAllows = Number(activeCount || 0) < max &&
        (Number(activeCount || 0) === 0 || driver.allow_stacked_orders === true);
      if (workloadAllows) eligible++;
    }
    const status = eligible > 0 ? (nearest !== null && nearest <= 10 ? "available" : "limited") : "unavailable";
    availability.push({
      id: vehicle.id, label: vehicle.label, status, eligibleDrivers: eligible,
      nearestDistanceKm: nearest === null ? null : Number(nearest.toFixed(1)),
      searchRadiusKm: Math.min(requestedRadius, vehicle.nearbyKm),
    });
  }
  return reply(200, {
    pickup: { latitude: lat, longitude: lng }, radiusKm: requestedRadius,
    classes: availability, updatedAt: new Date().toISOString(), freshnessSeconds: 120,
    note: "Availability is indicative and is rechecked when a quote and booking are submitted. Scheduled bookings require dispatch confirmation.",
  });
});
