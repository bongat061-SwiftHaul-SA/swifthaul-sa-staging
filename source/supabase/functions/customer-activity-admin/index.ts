import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { corsHeaders as sdkCorsHeaders } from "npm:@supabase/supabase-js@2.105.0/cors";

const headers = {
  ...sdkCorsHeaders,"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers });
const uuid = (value: unknown) =>
  typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
const allowedTypes = new Set([
  "admin_note", "customer_contact", "operational_decision",
  "complaint", "follow_up", "account_review"
]);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (!["GET", "POST"].includes(req.method)) return reply(405, { error: "method_not_allowed" });

  const token = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "missing_bearer_token" });

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(500, { error: "server_configuration_error" });

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "invalid_or_expired_session" });

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: actor, error: actorError } = await admin.from("user_profiles")
    .select("role,account_status").eq("id", authData.user.id).maybeSingle();
  if (actorError) return reply(500, { error: "administrator_profile_lookup_failed" });
  if (!actor || actor.role !== "admin" || actor.account_status !== "active") {
    return reply(403, { error: "administrator_access_required" });
  }

  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    try { body = await req.json(); } catch { return reply(400, { error: "invalid_json" }); }
  } else {
    const params = new URL(req.url).searchParams;
    body = { action: params.get("action") || "list", customer_id: params.get("customer_id") };
  }

  const action = String(body.action || "list");
  const customerId = body.customer_id;
  if (!uuid(customerId)) return reply(400, { error: "valid_customer_id_required" });

  const { data: customer, error: customerError } = await admin.from("user_profiles")
    .select("id,role").eq("id", customerId).eq("role", "customer").maybeSingle();
  if (customerError) return reply(500, { error: "customer_profile_lookup_failed" });
  if (!customer) return reply(404, { error: "customer_not_found" });

  if (action === "add") {
    if (req.method !== "POST") return reply(405, { error: "post_required" });
    const activityType = String(body.activity_type || "admin_note");
    const title = String(body.title || "").trim();
    const note = String(body.note || "").trim();
    const waybill = body.booking_waybill == null ? null : String(body.booking_waybill).trim().slice(0, 100);
    if (!allowedTypes.has(activityType)) return reply(400, { error: "invalid_activity_type" });
    if (title.length < 3 || title.length > 160) return reply(400, { error: "title_must_be_3_to_160_characters" });
    if (note.length < 3 || note.length > 5000) return reply(400, { error: "note_must_be_3_to_5000_characters" });
    if (waybill && !/^[A-Za-z0-9_-]+$/.test(waybill)) return reply(400, { error: "invalid_booking_reference" });

    const { data: inserted, error: insertError } = await admin.from("customer_admin_activity")
      .insert({
        customer_id: customerId,
        actor_id: authData.user.id,
        actor_email: authData.user.email || "",
        activity_type: activityType,
        title,
        note,
        booking_waybill: waybill
      })
      .select("id,customer_id,actor_id,actor_email,activity_type,title,note,booking_waybill,created_at")
      .single();
    if (insertError) return reply(500, { error: "customer_activity_save_failed" });
    return reply(201, { activity: inserted });
  }

  if (action === "list") {
    const limit = Math.max(1, Math.min(100, Number(body.limit) || 50));
    const { data, error } = await admin.from("customer_admin_activity")
      .select("id,customer_id,actor_id,actor_email,activity_type,title,note,booking_waybill,created_at")
      .eq("customer_id", customerId).order("created_at", { ascending: false }).limit(limit);
    if (error) return reply(500, { error: "customer_activity_load_failed" });
    return reply(200, { activities: data || [] });
  }

  return reply(400, { error: "unsupported_action" });
});