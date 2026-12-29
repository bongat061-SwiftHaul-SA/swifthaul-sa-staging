"use strict";

// Provider-agnostic, offline-only payout recovery decision seam.
// This module has no Supabase, Paystack, environment, or network dependencies.

function cashLiabilityGate(evidence) {
  if (!evidence || evidence.readStatus !== "ok") {
    return { allowed: false, reason: "cash_evidence_unavailable" };
  }

  if (evidence.ledgerState === "empty") {
    if (evidence.emptyLedgerApproved !== true) {
      return { allowed: false, reason: "empty_ledger_semantics_unapproved" };
    }
    return { allowed: true, reason: "approved_empty_ledger_zero" };
  }

  if (evidence.ledgerState !== "rows" || !Number.isSafeInteger(evidence.amountCents)) {
    return { allowed: false, reason: "cash_balance_malformed_or_missing" };
  }

  if (evidence.amountCents !== 0) {
    return { allowed: false, reason: "cash_balance_not_exact_zero" };
  }

  return { allowed: true, reason: "authoritative_exact_zero" };
}

function matchesTransfer(attempt, result) {
  return Boolean(
    result &&
    result.reference === attempt.reference &&
    result.amountCents === attempt.amountCents &&
    result.currency === attempt.currency
  );
}

async function recoverPayoutAttempt({ attempt, provider, persistence }) {
  if (!attempt || typeof attempt.reference !== "string" || !attempt.reference ||
      !Number.isSafeInteger(attempt.amountCents) || attempt.amountCents <= 0 ||
      attempt.currency !== "ZAR" || !provider || !persistence) {
    return { decision: "hold", reason: "invalid_attempt_or_adapter" };
  }

  // Once an initiation intent exists, every retry verifies the same reference.
  // It must never submit a second transfer merely because the first result is unknown.
  if (["initiating", "pending", "unknown"].includes(attempt.state)) {
    let verified;
    try {
      verified = await provider.verifyTransfer(attempt.reference);
    } catch {
      return { decision: "hold", reason: "verification_unavailable", reference: attempt.reference };
    }

    if (!verified || verified.status === "processing" || verified.status === "not_found") {
      return { decision: "hold", reason: "verification_not_final", reference: attempt.reference };
    }

    if (!matchesTransfer(attempt, verified)) {
      return { decision: "hold", reason: "verification_mismatch", reference: attempt.reference };
    }

    if (!["success", "failed", "reversed"].includes(verified.status)) {
      return { decision: "hold", reason: "unrecognized_provider_status", reference: attempt.reference };
    }

    try {
      await persistence.save({ ...attempt, state: verified.status });
    } catch {
      return { decision: "hold", reason: "reconciliation_persistence_failed", reference: attempt.reference };
    }

    return { decision: "reconcile", status: verified.status, reference: attempt.reference };
  }

  if (attempt.state !== "new") {
    return { decision: "hold", reason: "unsupported_attempt_state" };
  }

  // Persist the stable reference and initiation intent before the provider side effect.
  const intent = { ...attempt, state: "initiating" };
  try {
    await persistence.save(intent);
  } catch {
    return { decision: "hold", reason: "intent_persistence_failed", reference: attempt.reference };
  }

  let submitted;
  try {
    submitted = await provider.submitTransfer({
      reference: attempt.reference,
      amountCents: attempt.amountCents,
      currency: attempt.currency
    });
  } catch {
    return { decision: "hold", reason: "provider_outcome_unknown", reference: attempt.reference };
  }

  if (submitted && submitted.definitiveNoAcceptance === true) {
    try {
      await persistence.save({ ...intent, state: "failed" });
    } catch {
      return { decision: "hold", reason: "rejection_persistence_failed", reference: attempt.reference };
    }
    return { decision: "terminal_failure", reference: attempt.reference };
  }

  if (!submitted || !["accepted", "pending"].includes(submitted.status)) {
    return { decision: "hold", reason: "provider_outcome_unknown", reference: attempt.reference };
  }

  try {
    await persistence.save({ ...intent, state: "pending" });
  } catch {
    return { decision: "hold", reason: "provider_accepted_persistence_failed", reference: attempt.reference };
  }

  return { decision: "pending", reference: attempt.reference };
}

module.exports = { cashLiabilityGate, recoverPayoutAttempt };
