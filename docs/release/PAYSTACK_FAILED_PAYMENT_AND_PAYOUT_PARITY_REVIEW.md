# Paystack failed-payment and payout parity review

**Status:** Draft source audit and implementation gates. No runtime, database, provider, or payment changes.

## Scope and evidence

Reviewed the main-branch source on 2026-12-29:

- `source/supabase/functions/paystack-webhook/index.ts`
- `source/supabase/functions/paystack-driver-payout/index.ts`
- `source/supabase/functions/paystack-payouts/index.ts`
- `source/netlify/functions/payment-webhook.mts`
- `source/netlify/lib/payment-events.mts`

Also compared the open draft PR #152 branch `fix/paystack-staging-payout-webhook-guards-20261228` with main. PR #152 adds South African bank-account verification before recipient creation and a timestamped HMAC webhook verification path. It remains unmerged and is not deployed evidence. The current main payout function still uses the South African bank-list lookup and recipient creation without the new account-holder validation.

## Findings requiring remediation

### 1. Failed charge events are not handled explicitly

The Supabase Paystack webhook has a `charge.success` handler but no explicit `charge.failed` branch. Failed payment attempts therefore do not receive a first-class, idempotent failure record/state transition from that event path.

Required behavior:
- Verify webhook authenticity before processing any event.
- Resolve the payment by exact provider reference; do not match a failed event to a booking using only an untrusted waybill.
- Record provider failure code/message, event time, and raw-event digest in a durable event/audit record with strict size and privacy limits.
- Apply a conditional state transition only while the payment is eligible for failure. Never downgrade a completed or refunded payment because a delayed failure event arrived.
- Keep failed payment separate from booking cancellation, refund, driver assignment, or cash collection.
- Make duplicate and out-of-order delivery idempotent and return a retryable response only when persistence failed.

### 2. Driver cash guard is not fail-closed for every non-zero balance

Both main and the current PR #152 payout-worker source calculate the signed cash-ledger balance and block only when `outstandingCash > 0`. A negative balance is also a non-zero unreconciled ledger state and must not be silently treated as clear.

Required behavior:
- Block when the signed balance is not exactly zero.
- Reject malformed/non-integer ledger values and query failures.
- Ensure the balance check and payout claim are atomic under a per-driver lock; a read followed by an independent transfer call is not a sufficient concurrency guard.
- Recheck the guard at the final claim boundary immediately before a payout can be initiated.
- Test positive, zero, negative, duplicate, and concurrent cash-ledger updates without initiating transfers.

### 3. Bank verification changes are still draft-only

PR #152 adds a South African personal bank-account validation step using encrypted identity-document data, and fails closed when validation is unavailable or mismatched. The PR is not merged or deployed. Do not claim this protection is active in staging until source review, CI, schema/secret readiness, and an approved deployment have been completed.

Required checks:
- Confirm the actual supported document types and Paystack response contract against current provider documentation before implementation.
- Verify identity-document provenance and encryption key access; never log or expose decrypted identity or account numbers.
- Confirm bank validation applies only to the intended personal-account payout flow. Do not silently reject legitimate account types without an explicit supported policy.
- Test unsupported banks, unavailable provider, name mismatch, closed account, and non-credit-capable account using mocks only.
- Ensure a failed verification creates no transfer recipient and no transfer.

### 4. Webhook database updates need stronger atomicity

The current webhook handler performs multiple related writes for payout and refund state transitions. For example, a refund event updates the refund record and then separately updates payment/booking/refund-request state. A partial failure can leave related records inconsistent.

Required behavior:
- Use an idempotent database RPC/transaction for each financial event's complete state transition.
- Enforce uniqueness on provider + event identity/reference where appropriate.
- Persist an event receipt before acknowledging successful processing, with replay-safe processing status.
- Apply legal state transitions conditionally and reject stale events without overwriting a later terminal state.
- Ensure retries after an uncertain response cannot double-credit, double-release, or double-reserve ledger entries.
- Keep notification/tax-document side effects behind a transactional outbox or idempotent post-commit delivery; never make financial correctness depend on an external notification succeeding.

### 5. Netlify webhook is a separate payment path

The Netlify webhook handles `shp-` wallet payment references and `shw-` wallet withdrawal references, while the Supabase webhook handles the booking, membership, driver payout, refund, and fleet payout flows. Do not assume one handler's changes protect the other. Preserve each path's reference namespace and verify all amount/currency checks and state transitions independently.

## Required automated tests

- Valid and invalid provider signatures; expired timestamp; future timestamp; malformed/multiple signature fields; secret rotation.
- `charge.failed` before success, success before delayed failure, duplicate failure, and conflicting references.
- Exact amount/currency mismatch and missing/invalid waybill metadata.
- Refund pending/processing/processed/failed/replayed and partial/full refund transitions.
- Transfer pending/success/failed/reversed, late success after admin rejection, and duplicate webhook delivery.
- Cash liability values: positive, zero, negative, malformed, and concurrent change between eligibility and claim.
- Bank validation unavailable/mismatch/unsupported and ensure no recipient/transfer side effect.
- Atomic rollback of linked payment, booking, refund, payout, and ledger updates.
- Notification/tax-document failure after committed financial state; retry must not repeat financial effects.

All provider calls must be mocked or routed to a controlled test sink. No real payments, transfers, refunds, payouts, customer notifications, or production secrets in tests.

## Dependency and release gates

1. Reconcile deployed Edge Function versions and source checksums against the repository and PR #151/#152. A GitHub source diff is not proof of deployment.
2. Review PR #152's exact timestamp-signature protocol against Paystack's currently documented webhook signing contract; do not assume a timestamped header is native Paystack behavior unless the configured sender actually emits it.
3. Reconcile migration lineage and inspect existing RPCs, constraints, triggers, and RLS before adding any database function or migration.
4. Implement failed-charge and financial event transitions with atomic/idempotent database operations.
5. Add and pass the full static/mock test suite.
6. Obtain explicit approval before any staging deployment or test that could create a real provider-side object.

## Release status

No database changes, Edge Function deployments, provider calls, transactions, refunds, payouts, notifications, or migrations were performed for this review. Keep all payout and payment release paths blocked until the above controls are proven. Do not run live transfers or use production credentials in staging.

## Live staging verification (read-only, 2026-12-29)

The staging project `swift-haul-sa-staging` is active and its live migration ledger was inspected read-only. The deployed Edge Function versions and database definitions were retrieved directly; no endpoint was invoked and no write was performed.

### Deployed provider handlers

- `paystack-webhook` is deployed at version 42. Its `charge.success` path validates the verified transaction, amount and currency, then calls `apply_paystack_payment` RPC. The RPC locks the payment and booking rows, checks pending state, amount, prior payment/refund/terminal booking state, writes the completed payment and paid booking state in one database transaction, records a delivery event, and creates the next driver offer. Replayed completed references return success only for the same provider reference.
- The inspected version 42 source has no explicit `charge.failed` event branch. A first-class failed-charge receipt/state transition remains outstanding.
- `driver-delivery-payout-worker` is deployed at version 9. Its current bank path calls Paystack `/bank` to match the bank name and then `/bank/resolve` for account-name resolution. It does not include the PR #152 South African bank-account validation change. Do not describe that change as active in staging.
- `claim_driver_delivery_payout_batch` uses a per-driver advisory transaction lock, checks active/approved driver status, current approved PrDP, encrypted bank details, eligible delivered/paid/non-refunded bookings, earning evidence, and existing payout requests. It currently blocks only when the signed cash-ledger balance is **greater than zero**. It does not block a negative non-zero balance; the required release invariant is exact zero. The database claim and worker version 9 therefore remain unsafe for payout release until corrected and verified.
- The claim reserves earnings and marks queue rows initiating before the worker calls Paystack. Preserve this reservation/idempotency sequence when designing remediation; do not create a parallel payout path.

### Fleet payout separation

- The live `settle_driver_delivery_earning` function verifies delivery, payment, refund state and recipient PIN evidence, then creates driver/fleet earning ledger rows and queued `fleet_payout_transfers`.
- That settlement function does not check the driver's `driver_cash_clearing_ledger` balance before creating fleet payout transfers.
- The live Edge Function inventory contains no dedicated fleet payout worker/consumer. The webhook can update a matching fleet transfer after a Paystack transfer event, but that is not evidence that queued fleet transfers are safely claimed or initiated.
- The existing `guard_driver_payout_cash_liability` trigger applies to `driver_payout_requests`; the inspected trigger inventory does not show an equivalent guard on `fleet_payout_transfers`. Fleet payout must remain disabled/held until its consumer and final atomic exact-zero cash guard are identified and proven.

### Cash reconciliation

The live `reconcile_driver_cash_deposit` RPC serializes deposit reconciliation with a per-driver advisory lock, checks the submitted deposit does not exceed outstanding cash liability, and posts the corresponding negative ledger entry. The cash ledger enqueue trigger is present. This is useful evidence for deposit reconciliation, but does not close the separate fleet payout guard gap or the negative-balance issue in automatic delivery payouts.

### Required release invariants from the live definitions

1. Ordinary and fleet payout final claims must require a signed cash-ledger balance exactly equal to zero; positive, negative, malformed, missing, and failed reads all hold.
2. The balance check and payout claim must be atomic under the same per-driver serialization boundary, with no race between eligibility and transfer initiation.
3. Fleet payout queue creation/consumption must have an identified, idempotent worker and the same final cash guard; no direct transfer from an unguarded queued row.
4. Failed charge events need durable, replay-safe state handling that cannot downgrade a completed payment.
5. Preserve the existing verified-payment RPC and payout reservation design while adding tested failure-event handling; do not bypass the ledger.

This section is an evidence update only. No payout queue was claimed, no bank/Paystack endpoint was called, and no migration, deployment, refund, transfer, or payment action was performed.
