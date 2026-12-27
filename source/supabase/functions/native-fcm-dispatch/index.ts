import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const responseHeaders = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, x-swifthaul-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: responseHeaders });

const apps = {
  "za.co.swifthaul.customer": { id: "customer", roles: ["customer"] },
  "za.co.swifthaul.driver": { id: "driver", roles: ["driver"] },
  "za.co.swifthaul.company": { id: "company", roles: ["admin", "dispatcher", "company_admin"] },
} as const;

type AppPackage = keyof typeof apps;
type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
};

let cachedAccessToken = "";
let cachedAccessTokenExpiry = 0;

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemBytes(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");
  const binary = atob(body);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  // Copy into a standalone ArrayBuffer for strict TypeScript BufferSource compatibility.
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function googleAccessToken(account: ServiceAccount): Promise<string> {
  if (cachedAccessToken && Date.now() < cachedAccessTokenExpiry - 60_000) return cachedAccessToken;

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = base64Url(new TextEncoder().encode(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: account.token_uri || "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })));
  const unsigned = header + "." + claims;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemBytes(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  ));
  const assertion = unsigned + "." + base64Url(signature);
  const tokenUri = account.token_uri || "https://oauth2.googleapis.com/token";
  const tokenResponse = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const tokenBody = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || typeof tokenBody.access_token !== "string") {
    throw new Error("google_oauth_token_exchange_failed");
  }
  cachedAccessToken = tokenBody.access_token;
  cachedAccessTokenExpiry = Date.now() + Number(tokenBody.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

function safeDeepLink(value: unknown): string {
  if (typeof value !== "string" || value.length > 1000) return "./";
  if (!(value.startsWith("./") || (value.startsWith("/") && !value.startsWith("//")))) return "./";
  if (value.split(/[?#]/)[0].split("/").includes("..")) return "./";
  return value;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: responseHeaders });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const firebaseRaw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (!supabaseUrl || !serviceKey) return reply(500, { error: "server_configuration_error" });
  if (!firebaseRaw) return reply(503, { error: "firebase_service_account_not_configured" });

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 4096) return reply(413, { error: "request_too_large" });
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid_body");
  } catch {
    return reply(400, { error: "invalid_json" });
  }

  const notificationId = body.notification_id;
  const signature = req.headers.get("x-swifthaul-signature") || "";
  if (typeof notificationId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(notificationId)) {
    return reply(400, { error: "invalid_notification_id" });
  }
  if (!/^[0-9a-f]{64}$/i.test(signature)) return reply(401, { error: "invalid_internal_signature" });

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: verified, error: verifyError } = await admin.rpc(
    "verify_swifthaul_user_notification_signature",
    { p_notification_id: notificationId, p_signature: signature },
  );
  if (verifyError || verified !== true) return reply(401, { error: "invalid_internal_signature" });

  const { data: notice, error: noticeError } = await admin.from("user_notifications")
    .select("id,user_id,app_id,category,title,message,deep_link")
    .eq("id", notificationId)
    .maybeSingle();
  if (noticeError) {
    console.error("Native FCM notification lookup failed:", noticeError.message);
    return reply(500, { error: "notification_lookup_failed" });
  }
  if (!notice) return reply(404, { error: "notification_not_found" });

  if (typeof notice.app_id !== "string" || !Object.hasOwn(apps, notice.app_id)) return reply(200, { success: true, skipped: "unsupported_app" });
  const app = apps[notice.app_id as AppPackage];

  const { data: profile, error: profileError } = await admin.from("user_profiles")
    .select("role,account_status")
    .eq("id", notice.user_id)
    .maybeSingle();
  if (profileError) {
    console.error("Native FCM recipient profile lookup failed:", profileError.message);
    return reply(500, { error: "recipient_profile_lookup_failed" });
  }
  if (!profile || profile.account_status !== "active" || !app.roles.includes(profile.role as never)) {
    return reply(200, { success: true, skipped: "recipient_not_active_for_app" });
  }

  const { data: devices, error: deviceError } = await admin.from("native_push_tokens")
    .select("id,token")
    .eq("user_id", notice.user_id)
    .eq("app_id", app.id);
  if (deviceError) {
    console.error("Native FCM device lookup failed:", deviceError.message);
    return reply(500, { error: "device_lookup_failed" });
  }
  if (!devices?.length) return reply(200, { success: true, sent: 0, skipped: "no_native_devices" });

  let account: ServiceAccount;
  try {
    account = JSON.parse(firebaseRaw);
  } catch {
    return reply(500, { error: "firebase_service_account_invalid_json" });
  }
  if (account.project_id !== "swifthaul-sa" || !account.client_email || !account.private_key) {
    return reply(500, { error: "firebase_service_account_invalid" });
  }

  let accessToken: string;
  try {
    accessToken = await googleAccessToken(account);
  } catch {
    console.error("Native FCM Google OAuth token exchange failed.");
    return reply(502, { error: "firebase_authentication_failed" });
  }

  const title = String(notice.title || "SwiftHaul//SA").slice(0, 100);
  const message = String(notice.message || "").slice(0, 300);
  const deepLink = safeDeepLink(notice.deep_link);
  let sent = 0;
  let removed = 0;
  let failed = 0;

  for (const device of devices) {
    const result = await fetch(
      "https://fcm.googleapis.com/v1/projects/swifthaul-sa/messages:send",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + accessToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token: device.token,
            notification: { title, body: message },
            data: {
              notification_id: notice.id,
              category: String(notice.category || "system").slice(0, 40),
              deep_link: deepLink,
            },
            android: { priority: "HIGH" },
          },
        }),
      },
    );
    if (result.ok) {
      sent++;
      continue;
    }

    const errorBody = await result.json().catch(() => ({}));
    const errorDetails = Array.isArray(errorBody?.error?.details) ? errorBody.error.details : [];
    const unregistered = errorDetails.some(
      (detail: Record<string, unknown>) => detail?.errorCode === "UNREGISTERED",
    );
    if (unregistered) {
      await admin.from("native_push_tokens").delete().eq("id", device.id);
      removed++;
    } else {
      failed++;
      console.error("Native FCM delivery failed:", result.status);
    }
  }

  return reply(200, { success: failed === 0, sent, removed, failed });
});
