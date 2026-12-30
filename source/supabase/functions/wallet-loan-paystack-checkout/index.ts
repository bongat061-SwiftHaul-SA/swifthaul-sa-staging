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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });

  const token = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "missing_bearer_token" });

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!url || !anon || !service) return reply(500, { error: "server_configuration_error" });
  if (!secret) return reply(503, { error: "paystack_secret_not_configured" });
  const mode = Deno.env.get("PAYSTACK_MODE");
  if (!secret.startsWith("sk_test_") || (mode && mode !== "sandbox"))
    return reply(503, { error: "staging_requires_paystack_test_mode" });

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "invalid_or_expired_session" });
  const user = authData.user;
  if (!user.email || !user.email_confirmed_at)
    return reply(403, { error: "verified_customer_email_required" });

  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile, error: profileError } = await db.from("user_profiles")
    .select("role,account_status").eq("id", user.id).maybeSingle();
  if (profileError) return reply(503, { error: "customer_profile_lookup_failed" });
  if (!profile || profile.role !== "customer" || profile.account_status !== "active")
    return reply(403, { error: "active_customer_account_required" });
  const { data: deletion, error: deletionError } = await db.from("customer_deletions")
    .select("owner_hash").eq("owner_hash", user.id).maybeSingle();
  if (deletionError) return reply(503, { error: "account_status_check_failed" });
  if (deletion) return reply(403, { error: "profile_deletion_pending" });

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 4096) return reply(413, { error: "request_too_large" });
    body = JSON.parse(raw);
  } catch { return reply(400, { error: "invalid_json" }); }
  if (typeof body.loan_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.loan_id))
    return reply(400, { error: "valid_loan_id_required" });

  const reserve = async () => {
    const candidate = "shwlr_" + crypto.randomUUID().replaceAll("-", "");
    const { data, error } = await db.rpc("reserve_wallet_loan_paystack_payment", {
      p_owner_hash: user.id,
      p_loan_id: body.loan_id,
      p_reference: candidate,
    });
    if (error || !data) return { error: true as const };
    return { data: data as Record<string, unknown> };
  };

  let reserved = await reserve();
  if ("error" in reserved) return reply(409, { error: "wallet_loan_unavailable_or_payment_reservation_failed" });
  let payment = reserved.data;
  let reference = String(payment.reference || "");
  let amountCents = Number(payment.amount_cents);
  if (!/^shwlr_[a-f0-9]{32}$/.test(reference) ||
      !Number.isSafeInteger(amountCents) || amountCents < 100 || amountCents > 50000)
    return reply(503, { error: "invalid_wallet_payment_reservation" });

  if (payment.reused === true) {
    const verification = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), {
      headers: { Authorization: "Bearer " + secret },
      signal: AbortSignal.timeout(12000),
    });
    const verified = await verification.json().catch(() => null);
    if (!verification.ok || verified?.status !== true || verified?.data?.reference !== reference)
      return reply(503, { error: "existing_repayment_could_not_be_verified_retry_later" });
    const providerStatus = String(verified.data.status || "").toLowerCase();
    if (providerStatus === "success") {
      if (verified.data.currency !== "ZAR" || Number(verified.data.amount) !== amountCents)
        return reply(409, { error: "verified_repayment_details_do_not_match_contact_support" });
      const { data: applied, error } = await db.rpc("apply_wallet_loan_paystack_repayment", {
        p_reference: reference,
        p_amount_cents: amountCents,
        p_payload: { verified: true, reference, amount_cents: amountCents, currency: "ZAR", source: "checkout_recovery" },
      });
      if (error || applied !== true)
        return reply(503, { error: "payment_verified_but_wallet_update_needs_retry" });
      return reply(200, { provider: "paystack", payment_confirmed: true, mode: "sandbox" });
    }
    if (["failed", "abandoned"].includes(providerStatus)) {
      const { data: superseded, error } = await db.rpc("supersede_wallet_loan_paystack_payment", {
        p_owner_hash: user.id,
        p_reference: reference,
      });
      if (error || superseded !== true)
        return reply(409, { error: "old_repayment_attempt_could_not_be_closed_safely_contact_support" });
      reserved = await reserve();
      if ("error" in reserved) return reply(409, { error: "new_repayment_attempt_could_not_be_reserved" });
      payment = reserved.data;
      reference = String(payment.reference || "");
      amountCents = Number(payment.amount_cents);
      if (!/^shwlr_[a-f0-9]{32}$/.test(reference) ||
          !Number.isSafeInteger(amountCents) || amountCents < 100 || amountCents > 50000)
        return reply(503, { error: "invalid_wallet_payment_reservation" });
    } else {
      const checkoutUrl = typeof payment.checkout_url === "string" ? payment.checkout_url : "";
      if (checkoutUrl) {
        try {
          const parsed = new URL(checkoutUrl);
          if (parsed.protocol === "https:" && parsed.hostname === "checkout.paystack.com")
            return reply(200, { provider: "paystack", authorization_url: parsed.href, reference, amount_cents: amountCents, mode: "sandbox" });
        } catch { /* fail closed below */ }
      }
      return reply(409, { error: "existing_repayment_is_processing_retry_shortly_or_contact_support" });
    }
  }

  const customerUrl = Deno.env.get("SWIFTHAUL_CUSTOMER_URL");
  if (!customerUrl) return reply(503, { error: "customer_return_url_not_configured" });
  let callbackUrl: string;
  try {
    const callback = new URL(customerUrl);
    callback.searchParams.set("payment", "wallet-return");
    callback.searchParams.set("reference", reference);
    callback.hash = "wallet";
    callbackUrl = callback.href;
  } catch { return reply(503, { error: "customer_return_url_invalid" }); }

  const initialized = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: user.email,
      amount: amountCents,
      currency: "ZAR",
      reference,
      callback_url: callbackUrl,
      metadata: { wallet_loan_repayment: true, wallet_loan_reference: reference, platform: "swifthaul_sa" },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const payload = await initialized.json().catch(() => null);
  if (!initialized.ok || payload?.status !== true || typeof payload?.data?.authorization_url !== "string")
    return reply(502, { error: "paystack_initialization_failed_retry_or_contact_support" });

  let checkoutUrl: string;
  try {
    const parsed = new URL(payload.data.authorization_url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "checkout.paystack.com")
      return reply(502, { error: "unexpected_paystack_checkout_address" });
    checkoutUrl = parsed.href;
  } catch { return reply(502, { error: "invalid_paystack_checkout_address" }); }

  const { error: saveError } = await db.from("wallet_payments")
    .update({ checkout_url: checkoutUrl })
    .eq("reference", reference).eq("owner_hash", user.id).eq("state", "created");
  if (saveError) return reply(503, { error: "checkout_created_but_payment_record_update_failed" });

  return reply(200, { provider: "paystack", authorization_url: checkoutUrl, reference, amount_cents: amountCents, mode: "sandbox" });
});
