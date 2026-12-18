import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const jsonHeaders = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: jsonHeaders });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply(405, { error: { http_code: 405, message: "Method not allowed." } });

  const hookSecret = Deno.env.get("BEFORE_USER_CREATED_HOOK_SECRET");
  if (!hookSecret) {
    console.error("Before-user-created hook secret is not configured.");
    return reply(500, { error: { http_code: 500, message: "Signup verification is temporarily unavailable." } });
  }

  let event: any;
  try {
    const payload = await req.text();
    const wh = new Webhook(hookSecret.replace(/^v1,whsec_/, ""));
    event = wh.verify(payload, Object.fromEntries(req.headers));
  } catch (_error) {
    return reply(401, { error: { http_code: 401, message: "Invalid authentication hook signature." } });
  }

  const user = event?.user;
  if (!user || typeof user !== "object") {
    return reply(400, { error: { http_code: 400, message: "Invalid signup request." } });
  }

  const appType = user.user_metadata?.app_type;
  const isCustomerOrDriver = appType === "customer" || appType === "driver";

  // Company access is invitation-only. Preserve administrator invitations;
  // all public Customer/Driver signups must pass Turnstile, including requests
  // that omit app_type (the database otherwise defaults new profiles to customer).
  if (!isCustomerOrDriver && user.invited_at) return reply(200, {});
  if (!isCustomerOrDriver) {
    return reply(400, { error: { http_code: 400, message: "Please register through the SwiftHaul Customer or Driver sign-up page." } });
  }

  const turnstileSecret = Deno.env.get("CLOUDFLARE_TURNSTILE_SECRET_KEY");
  const token = user.user_metadata?.turnstile_token;
  if (!turnstileSecret || typeof token !== "string" || !token.trim()) {
    return reply(400, { error: { http_code: 400, message: "Please complete the human verification and try again." } });
  }

  const formData = new FormData();
  formData.append("secret", turnstileSecret);
  formData.append("response", token);
  const ip = event?.metadata?.ip_address;
  if (typeof ip === "string" && ip.length < 64) formData.append("remoteip", ip);

  try {
    const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(8000)
    });
    if (!verification.ok) throw new Error("Turnstile verification service returned an error.");
    const outcome = await verification.json();
    if (outcome?.success !== true) {
      return reply(400, { error: { http_code: 400, message: "Human verification expired or failed. Please try again." } });
    }
  } catch (error) {
    console.error("Turnstile verification unavailable:", error instanceof Error ? error.message : "unknown error");
    return reply(503, { error: { http_code: 503, message: "Human verification is temporarily unavailable. Please try again shortly." } });
  }

  return reply(200, {});
});
