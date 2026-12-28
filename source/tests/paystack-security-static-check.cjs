const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..", "supabase", "functions");
const read = (name) => fs.readFileSync(path.join(root, name, "index.ts"), "utf8");

// Static checks are intentionally offline: no Paystack or Supabase calls are made.
const webhook = read("paystack-webhook");
const manual = read("paystack-driver-payout");
const worker = read("driver-delivery-payout-worker");

function check(condition, message) {
  if (!condition) throw new Error(message);
}

for (const [name, source] of [["manual payout", manual], ["automatic payout worker", worker]]) {
  check(source.includes("/bank/validate"), name + " must validate South African bank accounts before recipient creation");
  check(source.includes("enabled_for_verification=true"), name + " must request only banks supporting verification");
  check(source.includes('country_code:"ZA"'), name + " must explicitly validate a ZA account");
  check(source.includes('account_type:"personal"'), name + " must use the personal account validation type for individual drivers");
  check(source.includes("accountHolderMatch!==true"), name + " must fail closed on account-holder mismatch");
  check(source.includes("accountOpen!==true"), name + " must fail closed for closed accounts");
  check(source.includes("accountAcceptsCredits!==true"), name + " must fail closed when the account cannot receive transfers");
  check(!source.includes("/bank/resolve"), name + " must not use the generic resolve endpoint for ZA payout validation");
  check(source.includes("verified_identity_for_bank_validation"), name + " must fail closed if the encrypted verified identity document is unavailable");
  check(source.includes('startsWith("sk_test_")') && source.includes('configuredMode!=="sandbox"'), name + " must reject live or contradictory staging Paystack configuration");
}

check(worker.includes('db.rpc("verify_swifthaul_delivery_payout_signature"'), "Worker must verify its trigger through the service-role client");
check(!worker.includes("createClient(url,anon"), "Worker must not invoke the SECURITY DEFINER verifier with the anon client");

check(webhook.includes('req.arrayBuffer()'), "Webhook must verify the exact raw request bytes");
check(webhook.includes('req.headers.get("Paystack-Signature")'), "Webhook must support Paystack-Signature");
check(webhook.includes('PAYSTACK_WEBHOOK_SECRET') && webhook.includes('PAYSTACK_WEBHOOK_SECRET_PREVIOUS'), "Webhook must support current and overlap signing secrets");
check(webhook.includes('timestamp)>300') || webhook.includes('timestamp)>300'), "Webhook must enforce the 300-second timestamp window");
check(webhook.includes('timestampText+"."'), "Webhook must sign timestamp dot raw body");
check(webhook.includes('x-paystack-signature'), "Webhook must retain legacy signature fallback during dashboard transition");
check(webhook.includes('startsWith("sk_test_")') && webhook.includes('configuredMode!=="sandbox"'), "Staging webhook must reject live or contradictory Paystack configuration");
check(webhook.includes('domain==="live"'), "Staging webhook must reject live-domain events");

console.log("Paystack staging security static checks passed.");
