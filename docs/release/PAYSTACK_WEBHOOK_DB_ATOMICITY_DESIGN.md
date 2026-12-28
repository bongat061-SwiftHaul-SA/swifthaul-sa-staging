# Paystack webhook database atomicity and access-control design

Status: design only. This document is not an executable migration and does not authorize database changes.

## Why this design is needed

The active staging webhook currently updates refund records directly and then updates payment and booking state in separate requests. A retry or out-of-order provider event can therefore leave related records inconsistent. Existing unique refund references and request/attempt constraints help prevent duplicate records, but they do not deduplicate webhook deliveries or make the multi-row transition atomic.

The live staging tables have RLS enabled and no direct table privileges for `anon` or `authenticated`; service-role access is expected. The function `verify_swifthaul_delivery_payout_signature(uuid,uuid,text)` currently grants EXECUTE to `anon`, which is unnecessary once the worker invokes it using the service-role client.

## Required architecture

### 1. Durable webhook receipt ledger

Create a dedicated private/service-role-only receipt table only after migration lineage has been reconciled. Suggested fields:

- `id`: generated UUID primary key.
- `provider`: fixed to `paystack`.
- `event_key`: unique deterministic key.
- `event_type`: bounded provider event name.
- `provider_reference`: nullable transaction/refund/transfer reference.
- `payload_sha256`: SHA-256 digest of the exact raw request bytes.
- `received_at`, `processed_at`.
- `state`: `received`, `processing`, `processed`, or `failed_retryable`.
- `attempt_count`, bounded error code (never raw payload or secrets).

Do not persist raw webhook bodies, identity documents, bank account data, authorization headers, or signing secrets.

Prefer a provider-supplied immutable event identifier if the current Paystack webhook contract provides one. Otherwise use a versioned deterministic digest key derived from provider + event type + stable provider reference + exact raw-body digest. Do not deduplicate solely by transaction reference: legitimate separate events can refer to the same transaction.

Enforce a unique constraint on `(provider, event_key)`. Concurrent deliveries must race on this constraint and only one transaction may claim the event. A duplicate already marked processed returns success without reapplying effects. A retryable receipt may be reclaimed with a row lock and bounded retry policy.

### 2. Atomic event application

Do not implement idempotency as a separate “insert then update” sequence across HTTP requests. The receipt claim, state transition, and related booking/payment/refund/payout updates must be committed in one database transaction through a narrowly scoped service-role RPC.

The RPC must:
1. Validate provider, event type, normalized references, currency, and integer minor-unit amount.
2. Insert or lock the unique receipt row.
3. Return an idempotent duplicate result when already processed.
4. Lock the relevant refund/payment/booking rows in a consistent order.
5. Verify the refund record belongs to the same refund request, waybill, and original payment reference.
6. Apply only an allowed status transition.
7. Update all related records in the same transaction.
8. Mark the receipt processed only after every required update succeeds.
9. Roll back all business changes if any required update fails.

The Edge Function should acknowledge only after the RPC confirms the receipt was processed or was already processed. Transient RPC/database failures must return a retryable non-2xx response.

### 3. Refund transition policy

The current schema allows `initiating`, `pending`, `processing`, `needs-attention`, `processed`, and `failed`. A database transition function must enforce an explicit transition matrix rather than relying on event arrival order.

Proposed safe policy:

| Current state | Incoming state | Action |
|---|---|---|
| initiating | pending / processing / needs-attention / processed / failed | Allow |
| pending | processing / needs-attention / processed / failed | Allow |
| processing | needs-attention / processed / failed | Allow |
| needs-attention | processing / processed / failed | Allow |
| processed | any different state | Reject as stale/conflicting; retain processed |
| failed | any different state | Quarantine for reconciliation; do not silently reopen or overwrite |

Same-state events are idempotent. A conflicting terminal event must be recorded for review without changing the financial state. A new refund attempt must use a new refund record/reference, not reopen a terminal record.

Before applying a `processed` refund event, verify the original transaction and exact refund reference/amount. Full refunds may mark the booking/payment refunded; partial refunds must remain auditable and must not mark the whole payment refunded.

### 4. Transfer event monotonicity

Apply the same receipt ledger and row-locking discipline to transfer events. A reversed transfer is terminal for that transfer reference. A late success/failure event must not overwrite reversal. A successful transfer must not be downgraded by a later failed event. Conflicting terminal events are quarantined for reconciliation.

### 5. Verifier ACL

After confirming the worker uses the service-role client in the deployed source, a separately reviewed migration should revoke EXECUTE from `PUBLIC` and `anon` on the exact signature:

```sql
REVOKE EXECUTE ON FUNCTION public.verify_swifthaul_delivery_payout_signature(uuid, uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.verify_swifthaul_delivery_payout_signature(uuid, uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.verify_swifthaul_delivery_payout_signature(uuid, uuid, text) TO service_role;
```

Do not run these statements until the exact live function signature, ownership, dependent callers, and effective grants have been rechecked. Preserve postgres/owner access. Check both explicit ACLs and inherited PUBLIC privileges after the change.

## Regression test matrix

Tests must run against an isolated disposable database or transaction rolled back after each case. They must not call Paystack, send notifications, or mutate the staging database.

1. Two concurrent deliveries with the same event key: one applies; the other returns duplicate; exactly one business transition.
2. Same event key with a different digest: quarantine as key collision; no second application.
3. Same transaction reference with distinct legitimate event types: both receipts retained.
4. Database error during any related update: receipt and all business changes roll back together.
5. Duplicate processed refund event: no duplicate ledger/payment/booking effects.
6. Late pending/processing/failed event after processed: processed state retained; conflict recorded.
7. Conflicting event after failed: financial state unchanged; reconciliation required.
8. Valid progression initiating → pending → processing → processed.
9. Valid needs-attention → processing → processed recovery.
10. Wrong refund reference, transaction reference, waybill, currency, or amount: reject without state change.
11. Partial refund: audit reference/amount updated; original payment is not marked fully refunded.
12. Full refund: booking and payment state update atomically only when refund amount covers the original paid amount.
13. Transfer reversed followed by late success/failed: reversed remains terminal.
14. Transfer success followed by failed: success remains terminal.
15. Unauthenticated anon/authenticated roles cannot execute internal receipt-application RPCs or verifier.
16. service_role can execute the narrowly scoped RPC; no direct table grants are introduced.
17. Logs and receipt rows contain no raw body, ID/passport, bank account, bearer token, or secret.

## Migration-lineage gate

The active staging migration ledger has 200 entries while the checked-in integration tree has 121 SQL files, with non-identical identifiers and duplicate-name/timestamp anomalies. Therefore:

- Do not add this design as an executable migration yet.
- Reconstruct a verified mapping using migration identifiers, checksums where available, and live schema/function definitions.
- Identify already-applied equivalent changes and historical migrations missing from Git.
- Resolve duplicate migration filenames/timestamps before choosing a canonical migration sequence.
- Have a reviewer approve the exact SQL diff and rollback/forward-recovery plan.
- Apply only after explicit user approval, using a reviewed maintenance window and a post-change ACL/constraint/function verification.

## Current observed staging facts (read-only audit)

- RLS is enabled on `paystack_refund_records`, `paystack_driver_payout_records`, and `booking_refund_requests`.
- `anon` and `authenticated` have no direct select/insert privileges on those three tables; service_role does.
- Existing uniqueness constraints cover refund reference and refund request/attempt number, and payout reference and payout request/attempt number.
- No dedicated Paystack webhook event receipt table was found in the public/private table inventory.
- No database trigger was found enforcing refund status monotonicity.
- The verifier currently has explicit EXECUTE for `anon` and `service_role`; authenticated does not.
- These are observations from a read-only inspection and must be rechecked immediately before any implementation.

## Safety boundary

This is a documentation-only proposal. It does not contain a runnable migration, does not modify Supabase, and does not authorize deployment. No provider calls, payments, refunds, transfers, payouts, webhook replays, secret access, or notification sends are part of the tests.
