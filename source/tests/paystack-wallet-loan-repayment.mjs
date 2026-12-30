import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read("../supabase/migrations/20261230020000_paystack_wallet_loan_repayment.sql");
const checkout = read("../supabase/functions/wallet-loan-paystack-checkout/index.ts");
const webhook = read("../supabase/functions/paystack-webhook/index.ts");
const wallet = read("../public/wallet.js");

test("wallet repayment RPCs are service-role only", () => {
  for (const name of [
    "reserve_wallet_loan_paystack_payment",
    "supersede_wallet_loan_paystack_payment",
    "apply_wallet_loan_paystack_repayment",
  ]) {
    assert.match(migration, new RegExp("revoke all on function public\\." + name));
    assert.match(migration, new RegExp("grant execute on function public\\." + name + ".*to service_role", "i"));
  }
  assert.match(migration, /for update/i);
  assert.match(migration, /gen_random_uuid\(\), v_payment\.owner_hash/);
  assert.match(migration, /on conflict \(event_key\) do nothing/i);
});

test("checkout is authenticated, customer-owned, ZAR and sandbox-only", () => {
  assert.match(checkout, /auth\.getUser\(token\)/);
  assert.match(checkout, /user\.email_confirmed_at/);
  assert.match(checkout, /profile\.role !== "customer"/);
  assert.match(checkout, /customer_deletions/);
  assert.match(checkout, /secret\.startsWith\("sk_test_"/);
  assert.match(checkout, /currency: "ZAR"/);
  assert.match(checkout, /reserve_wallet_loan_paystack_payment/);
  assert.match(checkout, /supersede_wallet_loan_paystack_payment/);
});

test("webhook settles only verified Paystack wallet-loan references", () => {
  assert.match(webhook, /x-paystack-signature/);
  assert.match(webhook, /transaction\/verify\//);
  assert.match(webhook, /apply_wallet_loan_paystack_repayment/);
  assert.match(webhook, /wallet_payments/);
  assert.match(webhook, /currency/);
});

test("customer wallet offers Paystack repayment only", () => {
  assert.match(wallet, /wallet-loan-paystack-checkout/);
  assert.match(wallet, /Repay with Paystack/);
  assert.doesNotMatch(wallet, /PayFast/);
  assert.match(wallet, /Contact Support Centre/);
  assert.match(wallet, /status\.append\(document\.createTextNode\(/);
  assert.match(checkout, /existing_repayment_is_processing_retry_shortly_or_contact_support/);
});
