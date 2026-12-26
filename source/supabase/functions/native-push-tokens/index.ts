import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const apps = {
  customer: { packageName: "za.co.swifthaul.customer", roles: ["customer"] },
  driver: { packageName: "za.co.swifthaul.driver", roles: ["driver"] },
  company: { packageName: "za.co.swifthaul.company", roles: ["admin", "dispatcher", "company_admin"] },
} as const;

type AppId = keyof typeof apps;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) {
    console.error("Native push token service is missing Supabase configuration.");
    return reply(500, { error: "server_configuration_error" });
  }

  const bearer = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!bearer) return reply(401, { error: "missing_bearer_token" });

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 8192) return reply(413, { error: "request_too_large" });
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid_body");
  } catch {
    return reply(400, { error: "invalid_json" });
  }

  const action = body.action;
  const appId = body.app_id;
  if (action !== "register" && action !== "remove") {
    return reply(400, { error: "invalid_action" });
  }
  if (typeof appId !== "string" || !Object.hasOwn(apps, appId)) {
    return reply(400, { error: "invalid_app_id" });
  }
  const app = apps[appId as AppId];

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(bearer);
  if (authError || !authData.user) return reply(401, { error: "invalid_or_expired_session" });
  const userId = authData.user.id;

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: profile, error: profileError } = await admin
    .from("user_profiles")
    .select("role, account_status")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) {
    console.error("Native push profile lookup failed:", profileError.message);
    return reply(500, { error: "profile_lookup_failed" });
  }
  if (!profile) return reply(403, { error: "account_profile_required" });

  if (action === "register") {
    if (profile.account_status !== "active") return reply(403, { error: "active_account_required" });
    if (!app.roles.includes(profile.role as never)) return reply(403, { error: "app_role_mismatch" });
  }

  const token = body.token;
  if (typeof token !== "string" || token.length < 20 || token.length > 4096 || token.trim() !== token) {
    return reply(400, { error: "invalid_registration_token" });
  }

  if (action === "register") {
    const now = new Date().toISOString();
    const { error } = await admin.from("native_push_tokens").upsert({
      user_id: userId,
      app_id: appId,
      package_name: app.packageName,
      platform: "android",
      token,
      updated_at: now,
      last_seen_at: now,
    }, { onConflict: "app_id,token" });
    if (error) {
      console.error("Native push token registration failed:", error.message);
      return reply(500, { error: "token_registration_failed" });
    }
    return reply(200, { success: true, registered: true, app_id: appId });
  }

  // Removal is always scoped to the authenticated user; a client cannot remove another
  // account's token, even if it knows the registration token.
  const { error } = await admin.from("native_push_tokens")
    .delete()
    .eq("user_id", userId)
    .eq("app_id", appId)
    .eq("token", token);
  if (error) {
    console.error("Native push token removal failed:", error.message);
    return reply(500, { error: "token_removal_failed" });
  }
  return reply(200, { success: true, removed: true, app_id: appId });
});
