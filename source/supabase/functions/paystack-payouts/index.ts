import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (!["GET", "POST"].includes(req.method)) return reply(405, { error: "method_not_allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(500, { error: "server_configuration_error" });

  const token = (req.headers.get("Authorization") || "").match(/^Bearer\\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "missing_bearer_token" });
  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: user, error: authError } = await auth.auth.getUser(token);
  if (authError || !user.user) return reply(401, { error: "invalid_session" });

  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const actorId = user.user.id;
  const { data: profile, error: profileError } = await db
    .from("user_profiles").select("role,account_status").eq("id", actorId).maybeSingle();
  if (profileError) return reply(503, { error: "profile_lookup_failed" });
  if (!profile || profile.account_status !== "active" || !["driver", "admin"].includes(profile.role)) {
    return reply(403, { error: "payout_access_required" });
  }

  if (req.method === "GET") {
    let query = db.from("driver_payouts")
      .select("id,driver_id,amount_zar,reference,status,paystack_transfer_code,created_at,completed_at,failure_reason");
    if (profile.role === "driver") query = query.eq("driver_id", actorId);
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .limit(profile.role === "admin" ? 500 : 50);
    if (error) return reply(500, { error: "payout_history_failed" });
    return reply(200, { payouts: data || [] });
  }

  // Direct driver withdrawals and weekly batch transfers bypass the required
  // Company Admin approval workflow. Keep legacy history reads available, but
  // route every new payout through driver-payouts + paystack-driver-payout.
  return reply(410, {
    error: "legacy_direct_payout_disabled",
    detail: "Driver payouts must be requested by the driver and approved by Company Admin before a Paystack transfer can be initiated."
  });
});
