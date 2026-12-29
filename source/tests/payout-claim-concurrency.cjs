"use strict";

// In-memory transaction/lock model only. This is NOT a PostgreSQL advisory-lock
// implementation and does not certify the deployed RPC or database schema.

class KeyedMutex {
  constructor() { this.tails = new Map(); }

  async run(key, operation) {
    const previous = this.tails.get(key) || Promise.resolve();
    let release;
    const current = new Promise(resolve => { release = resolve; });
    this.tails.set(key, current);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.tails.get(key) === current) this.tails.delete(key);
    }
  }
}

class InMemoryPayoutLedger {
  constructor({ cashBalanceCents = 0, emptyLedgerApproved = false } = {}) {
    this.cashBalanceCents = cashBalanceCents;
    this.emptyLedgerApproved = emptyLedgerApproved;
    this.mutex = new KeyedMutex();
    this.reservations = new Map();
    this.history = [];
  }

  async claim({ driverId, claimId, channel }) {
    return this.mutex.run(driverId, async () => {
      const existing = this.reservations.get(driverId);
      if (existing && ["reserved", "initiating", "pending"].includes(existing.state)) {
        this.history.push({ op: "claim", channel, result: "held_existing_claim" });
        return { allowed: false, reason: "payout_claim_already_reserved" };
      }

      if (!Number.isSafeInteger(this.cashBalanceCents)) {
        this.history.push({ op: "claim", channel, result: "held_malformed_cash" });
        return { allowed: false, reason: "cash_balance_malformed" };
      }

      if (this.cashBalanceCents !== 0) {
        this.history.push({ op: "claim", channel, result: "held_nonzero_cash" });
        return { allowed: false, reason: "cash_balance_not_exact_zero" };
      }

      if (this.history.length === 0 && !this.emptyLedgerApproved && this.cashBalanceCents === 0) {
        // A zero constructor value models an explicit row-backed balance, not
        // an empty ledger. Empty-ledger semantics are tested in the separate gate.
      }

      const reservation = { driverId, claimId, channel, state: "reserved" };
      this.reservations.set(driverId, reservation);
      this.history.push({ op: "claim", channel, result: "reserved", claimId });
      return { allowed: true, reservation: { ...reservation } };
    });
  }

  // Models preventing new cash-on-delivery exposure while a payout is reserved.
  // It does not model a driver already holding cash from an active job.
  async authorizeNewCashExposure({ driverId, amountCents }) {
    return this.mutex.run(driverId, async () => {
      const reservation = this.reservations.get(driverId);
      if (reservation && ["reserved", "initiating", "pending"].includes(reservation.state)) {
        this.history.push({ op: "cash_exposure", result: "held_payout_reserved" });
        return { allowed: false, reason: "payout_reservation_active" };
      }
      if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
        return { allowed: false, reason: "invalid_cash_exposure" };
      }
      this.cashBalanceCents += amountCents;
      this.history.push({ op: "cash_exposure", result: "recorded", amountCents });
      return { allowed: true, balanceCents: this.cashBalanceCents };
    });
  }

  async reconcileCashDeposit({ driverId, amountCents }) {
    return this.mutex.run(driverId, async () => {
      if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
        return { allowed: false, reason: "invalid_deposit" };
      }
      this.cashBalanceCents -= amountCents;
      this.history.push({ op: "cash_deposit", result: "recorded", amountCents });
      return { allowed: true, balanceCents: this.cashBalanceCents };
    });
  }

  async markInitiating({ driverId, claimId }) {
    return this.mutex.run(driverId, async () => {
      const reservation = this.reservations.get(driverId);
      if (!reservation || reservation.claimId !== claimId || reservation.state !== "reserved") {
        return { allowed: false, reason: "reservation_not_owned" };
      }
      if (this.cashBalanceCents !== 0) {
        reservation.state = "held";
        return { allowed: false, reason: "cash_balance_changed_before_initiation" };
      }
      reservation.state = "initiating";
      this.history.push({ op: "initiate", result: "authorized", claimId });
      return { allowed: true };
    });
  }
}

module.exports = { KeyedMutex, InMemoryPayoutLedger };
