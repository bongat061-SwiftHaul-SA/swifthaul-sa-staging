import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const checkout = readFileSync("source/supabase/functions/driver-membership-checkout/index.ts", "utf8");
const migration = readFileSync("source/supabase/migrations/20261230030000_driver_membership_paystack_checkout_recovery.sql", "utf8");

test("Driver Premium checkout requires a confirmed email", () => {
  assert.match(checkout, /!user\.email\s*\|\|\s*!user\.email_confirmed_at/);
});

test("Driver Premium persists the validated Paystack checkout URL", () => {
  assert.match(checkout, /provider_checkout_url:\s*checkoutUrl/);
  assert.match(checkout, /select\("id"\)\.maybeSingle\(\)/);
  assert.match(checkout, /!savedMembership/);
  assert.match(checkout, /checkoutHost!=="checkout\.paystack\.com"/);
  assert.match(migration, /add column if not exists provider_checkout_url text/i);
});

test("Driver Premium recovery verifies the same reference and only resumes a valid pending Paystack URL", () => {
  assert.match(checkout, /transaction\/verify\//);
  assert.match(checkout, /previousPayload\?\.data\?\.reference!==pending\.provider_reference/);
  assert.match(checkout, /previousStatus==="pending"/);
  assert.match(checkout, /savedHost==="checkout\.paystack\.com"/);
  assert.match(checkout, /recovered:true/);
  assert.match(checkout, /previousStatus!=="failed"&&previousStatus!=="abandoned"/);
});
