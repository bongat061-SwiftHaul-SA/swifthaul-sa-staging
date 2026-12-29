"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cashLiabilityGate, recoverPayoutAttempt } = require("./payout-recovery-decision.cjs");

function fakeAdapters() {
  const calls = { submit: [], verify: [] };
  const records = new Map();
  let failNextSave = false;
  let saveCount = 0;
  let failOnSaveNumber = null;

  const persistence = {
    async save(attempt) {
      saveCount += 1;
      if (failNextSave || saveCount === failOnSaveNumber) {
        failNextSave = false;
        throw new Error("synthetic persistence failure");
      }
      records.set(attempt.reference, { ...attempt });
    }
  };

  const provider = {
    async submitTransfer(request) {
      calls.submit.push({ ...request });
      records.set("provider:" + request.reference, {
        reference: request.reference,
        amountCents: request.amountCents,
        currency: request.currency,
        status: "success"
      });
      return { status: "accepted" };
    },
    async verifyTransfer(reference) {
      calls.verify.push(reference);
      const result = records.get("provider:" + reference);
      return result || { status: "not_found" };
    }
  };

  return {
    calls, records, persistence, provider,
    failNextSave() { failNextSave = true; },
    failSaveOn(number) { failOnSaveNumber = number; },
    setProviderResult(reference, result) { records.set("provider:" + reference, result); }
  };
}

const fresh = () => ({
  id: "synthetic-payout-001",
  reference: "sh-test-reference-001",
  amountCents: 12500,
  currency: "ZAR",
  state: "new"
});

test("only an authoritative exact zero passes the cash gate", () => {
  assert.equal(cashLiabilityGate({ readStatus: "ok", ledgerState: "rows", amountCents: 0 }).allowed, true);
  for (const amountCents of [1, -1, null, undefined, "0", NaN, Infinity]) {
    assert.equal(cashLiabilityGate({ readStatus: "ok", ledgerState: "rows", amountCents }).allowed, false);
  }
});

test("unavailable, missing and unapproved empty-ledger evidence hold", () => {
  assert.equal(cashLiabilityGate({ readStatus: "error", ledgerState: "rows", amountCents: 0 }).allowed, false);
  assert.equal(cashLiabilityGate({ readStatus: "ok", ledgerState: "missing", amountCents: 0 }).allowed, false);
  assert.equal(cashLiabilityGate({ readStatus: "ok", ledgerState: "empty", emptyLedgerApproved: false }).allowed, false);
  assert.equal(cashLiabilityGate({ readStatus: "ok", ledgerState: "empty", emptyLedgerApproved: true }).allowed, true);
});

test("accepted-then-timeout recovers by verifying the same reference, never resubmitting", async () => {
  const f = fakeAdapters();
  const firstProvider = {
    async submitTransfer(request) {
      f.calls.submit.push({ ...request });
      f.setProviderResult(request.reference, {
        reference: request.reference, amountCents: request.amountCents,
        currency: request.currency, status: "success"
      });
      throw new Error("synthetic client timeout after provider acceptance");
    },
    verifyTransfer: f.provider.verifyTransfer
  };
  const first = await recoverPayoutAttempt({ attempt: fresh(), provider: firstProvider, persistence: f.persistence });
  assert.equal(first.reason, "provider_outcome_unknown");
  const stored = f.records.get(fresh().reference);
  assert.equal(stored.state, "initiating");

  const second = await recoverPayoutAttempt({ attempt: stored, provider: f.provider, persistence: f.persistence });
  assert.equal(second.decision, "reconcile");
  assert.equal(second.status, "success");
  assert.equal(f.calls.submit.length, 1);
  assert.deepEqual(f.calls.verify, [fresh().reference]);
});

test("provider acceptance followed by local persistence failure does not submit twice", async () => {
  const f = fakeAdapters();
  f.failSaveOn(2); // Fail the pending-state write after the durable initiating intent.
  const first = await recoverPayoutAttempt({ attempt: fresh(), provider: f.provider, persistence: f.persistence });
  assert.equal(first.reason, "provider_accepted_persistence_failed");
  assert.equal(f.calls.submit.length, 1);

  const stored = f.records.get(fresh().reference);
  assert.equal(stored.state, "initiating");
  const second = await recoverPayoutAttempt({ attempt: stored, provider: f.provider, persistence: f.persistence });
  assert.equal(second.decision, "reconcile");
  assert.equal(f.calls.submit.length, 1);
  assert.deepEqual(f.calls.verify, [fresh().reference]);
});

test("verification unavailable or processing remains held on the same reference", async () => {
  const f = fakeAdapters();
  const attempt = { ...fresh(), state: "initiating" };
  const unavailable = await recoverPayoutAttempt({
    attempt,
    provider: { async verifyTransfer() { throw new Error("synthetic unavailable"); } },
    persistence: f.persistence
  });
  assert.equal(unavailable.reason, "verification_unavailable");

  const processing = await recoverPayoutAttempt({
    attempt,
    provider: { async verifyTransfer() { return { status: "processing" }; } },
    persistence: f.persistence
  });
  assert.equal(processing.reason, "verification_not_final");
  assert.equal(f.calls.submit.length, 0);
});

test("mismatched reference, amount or currency never reconciles", async () => {
  for (const override of [
    { reference: "other-reference" },
    { amountCents: 12501 },
    { currency: "USD" }
  ]) {
    const f = fakeAdapters();
    const attempt = { ...fresh(), state: "pending" };
    const result = await recoverPayoutAttempt({
      attempt,
      provider: { async verifyTransfer() { return {
        reference: attempt.reference, amountCents: attempt.amountCents,
        currency: attempt.currency, status: "success", ...override
      }; } },
      persistence: f.persistence
    });
    assert.equal(result.reason, "verification_mismatch");
  }
});

test("definitive rejection is terminal only when provider proves no acceptance", async () => {
  const f = fakeAdapters();
  const result = await recoverPayoutAttempt({
    attempt: fresh(),
    provider: { async submitTransfer() { return { definitiveNoAcceptance: true }; } },
    persistence: f.persistence
  });
  assert.equal(result.decision, "terminal_failure");
  assert.equal(f.records.get(fresh().reference).state, "failed");
});

test("a duplicate trigger on an existing attempt verifies; it does not submit again", async () => {
  const f = fakeAdapters();
  const attempt = { ...fresh(), state: "pending" };
  f.setProviderResult(attempt.reference, {
    reference: attempt.reference, amountCents: attempt.amountCents,
    currency: attempt.currency, status: "success"
  });
  const result = await recoverPayoutAttempt({ attempt, provider: f.provider, persistence: f.persistence });
  assert.equal(result.decision, "reconcile");
  assert.equal(f.calls.submit.length, 0);
  assert.deepEqual(f.calls.verify, [attempt.reference]);
});

test("failure to persist the initial intent prevents any provider call", async () => {
  const f = fakeAdapters();
  f.failNextSave();
  const result = await recoverPayoutAttempt({ attempt: fresh(), provider: f.provider, persistence: f.persistence });
  assert.equal(result.reason, "intent_persistence_failed");
  assert.equal(f.calls.submit.length, 0);
});
