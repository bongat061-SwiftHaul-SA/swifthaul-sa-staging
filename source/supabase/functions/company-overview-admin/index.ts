import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const allowedOrigins = new Set([
  "https://swifthaul-sa.co.za",
  "https://www.swifthaul-sa.co.za",
  "http://localhost:4173",
  "http://localhost:5173",
]);
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin) ? origin : "https://swifthaul-sa.co.za",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "Vary": "Origin",
});
const reply = (status: number, body: Record<string, unknown>, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers });

async function countRows(db: ReturnType<typeof createClient>, table: string, column: string, apply?: (query: any) => any) {
  let query: any = db.from(table).select(column, { count: "exact", head: true });
  if (apply) query = apply(query);
  const { count, error } = await query;
  if (error) throw new Error(table + ":" + error.message);
  return Number(count || 0);
}

function sastMonthBounds(now = new Date()) {
  const shifted = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1) - 2 * 60 * 60 * 1000).toISOString(),
    end: new Date(Date.UTC(year, month + 1, 1) - 2 * 60 * 60 * 1000).toISOString(),
  };
}

Deno.serve(async (req: Request) => {
  const headers = cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "GET") return reply(405, { error: "method_not_allowed" }, headers);

  const token = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "missing_bearer_token" }, headers);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(500, { error: "server_configuration_error" }, headers);

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "invalid_or_expired_session" }, headers);

  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: actor, error: actorError } = await db.from("user_profiles")
    .select("role,account_status").eq("id", authData.user.id).maybeSingle();
  if (actorError) return reply(500, { error: "administrator_profile_lookup_failed" }, headers);
  if (!actor || actor.account_status !== "active" || !["admin", "company_admin"].includes(actor.role)) {
    return reply(403, { error: "company_admin_access_required" }, headers);
  }

  try {
    const month = sastMonthBounds();
    const weekStart = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const activeStatuses = ["pending", "assigned", "accepted", "picked_up", "in_transit"];

    const [
      totalBookings,
      activeDeliveries,
      deliveredBookings,
      deliveredMonth,
      activeCustomers,
      newCustomersMonth,
      pendingApplications,
      openAlerts,
      failedNotifications,
      recentAlertsResult,
      activeDriverUsersResult,
    ] = await Promise.all([
      countRows(db, "customer_bookings", "waybill"),
      countRows(db, "customer_bookings", "waybill", q => q.in("status", activeStatuses)),
      countRows(db, "customer_bookings", "waybill", q => q.eq("status", "delivered")),
      countRows(db, "customer_bookings", "waybill", q => q.eq("status", "delivered").gte("completed_at", month.start).lt("completed_at", month.end)),
      countRows(db, "user_profiles", "id", q => q.eq("role", "customer").eq("account_status", "active")),
      countRows(db, "user_profiles", "id", q => q.eq("role", "customer").eq("account_status", "active").gte("created_at", month.start).lt("created_at", month.end)),
      countRows(db, "driver_profiles", "user_id", q => q.or("verification_status.eq.pending,onboarding_status.eq.pending_review")),
      countRows(db, "admin_operations_events", "id", q => q.neq("status", "resolved")),
      countRows(db, "notification_logs", "id", q => q.eq("status", "failed").gte("created_at", weekStart)),
      db.from("admin_operations_events").select("id,title,message,severity,status,created_at,related_waybill")
        .neq("status", "resolved").order("created_at", { ascending: false }).limit(5),
      db.from("user_profiles").select("id").eq("role", "driver").eq("account_status", "active").limit(5000),
    ]);

    if (recentAlertsResult.error) throw new Error("admin_operations_events:" + recentAlertsResult.error.message);
    if (activeDriverUsersResult.error) throw new Error("user_profiles:" + activeDriverUsersResult.error.message);

    const activeDriverIds = (activeDriverUsersResult.data || []).map(row => row.id);
    let approvedDrivers = 0;
    let onlineEligibleDrivers = 0;
    if (activeDriverIds.length) {
      const [{ data: approvedRows, error: approvedError }, { data: onlineRows, error: onlineError }] = await Promise.all([
        db.from("driver_profiles").select("user_id").eq("verification_status", "approved").in("user_id", activeDriverIds),
        db.from("driver_profiles").select("user_id").eq("verification_status", "approved")
          .eq("is_online", true).eq("can_go_online", true).in("user_id", activeDriverIds),
      ]);
      if (approvedError) throw new Error("approved_drivers:" + approvedError.message);
      if (onlineError) throw new Error("online_drivers:" + onlineError.message);
      approvedDrivers = approvedRows?.length || 0;
      onlineEligibleDrivers = onlineRows?.length || 0;
    }

    const recentAlerts = (recentAlertsResult.data || []).map(row => ({
      id: row.id,
      title: row.title,
      message: row.message,
      severity: row.severity,
      status: row.status,
      created_at: row.created_at,
      related_waybill: row.related_waybill,
    }));

    return reply(200, {
      generated_at: new Date().toISOString(),
      timezone: "Africa/Johannesburg",
      period: { month_start: month.start, month_end_exclusive: month.end },
      total_bookings: totalBookings,
      active_deliveries: activeDeliveries,
      delivered_bookings: deliveredBookings,
      delivered_month_to_date: deliveredMonth,
      active_customer_accounts: activeCustomers,
      new_customers_month_to_date: newCustomersMonth,
      active_driver_accounts: activeDriverIds.length,
      approved_drivers: approvedDrivers,
      online_eligible_drivers: onlineEligibleDrivers,
      pending_driver_applications: pendingApplications,
      open_operations_alerts: openAlerts,
      failed_notifications_7d: failedNotifications,
      recent_alerts: recentAlerts,
      definitions: {
        active_deliveries: "Bookings in pending, assigned, accepted, picked_up or in_transit status.",
        delivered_bookings: "Bookings whose current status is delivered. This is not a payment, PIN or payout settlement confirmation.",
        online_eligible_drivers: "Active driver accounts with an approved driver profile, is_online=true and can_go_online=true.",
        pending_driver_applications: "Driver profiles with pending verification or pending_review onboarding status.",
        failed_notifications_7d: "Notification delivery log rows with failed status created in the last seven days.",
        open_operations_alerts: "Operations events whose status is not resolved.",
      },
    }, headers);
  } catch (error) {
    console.error("Company overview metrics failed", error instanceof Error ? error.message : error);
    return reply(503, { error: "company_overview_unavailable", message: "Live operational figures are temporarily unavailable." }, headers);
  }
});
