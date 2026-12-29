"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { InMemoryPayoutLedger } = require("./payout-claim-concurrency.cjs");

test("manual and automatic claims for one driver serialize; only one reserves", async () => {
  const ledger = new InMemoryPayoutLedger({ cashBalanceCents: 0 });
  const results = await Promise.all([
    ledger.claim({ driverId: "driver-a", claimId: "manual-1", channel: "manual" }),
    ledger.claim({ driverId: "driver-a", claimId: "auto-1", channel: "automatic" })
  ]);
  assert.equal(results.filter(x => x.allowed).length, 1);
  assert.equal(results.filter(x => !x.allowed && x.reason === "payout_claim_already_reserved").length, 1);
});

test("cash exposure recorded before claim makes both claim paths hold", async () => {
  const ledger = new InMemoryPayoutLedger({ cashBalanceCents: 0 });
  const exposure = await ledger.authorizeNewCashExposure({ driverId: "driver-b", amountCents: 4500 });
  assert.equal(exposure.allowed, true);

  const [manual, automatic] = await Promise.all([
    ledger.claim({ driverId: "driver-b", claimId: "manual-2", channel: "manual" }),
    ledger.claim({ driverId: "driver-b", claimId: "auto-2", channel: "automatic" })
  ]);
  assert.equal(manual.allowed, false);
  assert.equal(automatic.allowed, false);
  assert.equal(manual.reason, "cash_balance_not_exact_zero");
  assert.equal(automatic.reason, "cash_balance_not_exact_zero");
});

test("cash exposure cannot be newly authorized after payout reservation", async () => {
  const ledger = new InMemoryPayoutLedger({ cashBalanceCents: 0 });
  const claim = await ledger.claim({ driverId: "driver-c", claimId: "auto-3", channel: "automatic" });
  assert.equal(claim.allowed, true);

  const exposure = await ledger.authorizeNewCashExposure({ driverId: "driver-c", amountCents: 7000 });
  assert.equal(exposure.allowed, false);
  assert.equal(exposure.reason, "payout_reservation_active");
});

test("deposit reconciliation and claim share one per-driver serialization boundary", async () => {
  const ledger = new InMemoryPayoutLedger({ cashBalanceCents: 8500 });
  const deposit = await ledger.reconcileCashDeposit({ driverId: "driver-d", amountCents: 8500 });
  assert.equal(deposit.allowed, true);
  const claim = await ledger.claim({ driverId: "driver-d", claimId: "manual-4", channel: "manual" });
  assert.equal(claim.allowed, true);
});

test("cash liability changing before provider initiation invalidates reservation", async () => {
  const ledger = new InMemoryPayoutLedger({ cashBalanceCents: 0 });
  const claim = await ledger.claim({ driverId: "driver-e", claimId: "auto-5", channel: "automatic" });
  assert.equal(claim.allowed, true);

  // Simulate an already-existing cash liability becoming visible before the
  // provider boundary (e.g. an active cash job omitted from the claim snapshot).
  ledger.cashBalanceCents = 1200;
  const initiation = await ledger.markInitiating({ driverId: "driver-e", claimId: "auto-5" });
  assert.equal(initiation.allowed, false);
  assert.equal(initiation.reason, "cash_balance_changed_before_initiation");
});

test("different drivers do not block one another", async () => {
  const ledger = new InMemoryPayoutLedger({ cashBalanceCents: 0 });
  const results = await Promise.all([
    ledger.claim({ driverId: "driver-f", claimId: "claim-f", channel: "manual" }),
    ledger.claim({ driverId: "driver-g", claimId: "claim-g", channel: "automatic" })
  ]);
  assert.equal(results.every(x => x.allowed), true);
});
