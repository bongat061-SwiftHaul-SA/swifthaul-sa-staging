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


## Migration-lineage reconciliation update (2026-12-28)

A fresh read-only comparison was performed against the staging migration ledger and the repository tree at the Paystack source-parity base commit.

### Counts and anomalies

- Staging ledger: 200 applied records, versions from `20261106125449` through `20261227224913`.
- Repository integration tree: 121 SQL migration files.
- Normalized filename/name comparison: 100 repository files have a same-name ledger entry; 21 repository files do not. Conversely, 100 ledger entries have no same-name repository file. This is a naming comparison only, not proof that the SQL changes are absent.
- The repository contains two duplicate timestamp groups:
  - `20261128210000`: `customer_dash_voucher_booking_checkout` and `dash_voucher_approval_crypto_schema_fix`.
  - `20261129120000`: `driver_four_mandatory_documents_policy` and `harden_driver_offer_acceptance`.
- The staging ledger contains three duplicated names: `atomic_admin_dispatch_assignment`, `driver_offer_capacity_confirmation_and_defer`, and `encrypt_complete_driver_bank_details`.

### Stronger evidence from stored migration SQL

The staging `supabase_migrations.schema_migrations` table stores a `statements` array. Exact byte-for-byte comparisons confirm that these checked-in Paystack migrations are already represented in the staging ledger despite their applied version/name identifiers differing from the repository filenames:

| Repository migration | Staging ledger record | Result |
|---|---|---|
| `20261116001000_apply_paystack_driver_membership.sql` | `20261116153152 / apply_paystack_driver_membership` | Exact SQL match (1,911 characters) |
| `20261116002000_paystack_refund_records.sql` | `20261116155141 / 20261116002000_paystack_refund_records` | Exact SQL match (1,350 characters) |
| `20261116003000_paystack_driver_payout_records.sql` | `20261116155309 / 20261116003000_paystack_driver_payout_records` | Exact SQL match (1,376 characters) |

This proves why filename-only comparison overstates the amount of missing migration history. It also confirms the ledger's stored SQL is useful evidence for further reconciliation.

### Unmatched Paystack payout-hardening migration

The repository file `20261130010000_harden_paystack_driver_payout_reversals.sql` has no same-name ledger record. However, read-only inspection confirms the live staging database currently has:

- The `driver_earnings_ledger_event_type_check` constraint allowing `payout_reversal`.
- The current `guard_driver_payout_cash_liability()` definition containing the Paystack-success reconciliation guard and reversal-reopen logic.

The ledger statement that originally introduced `guard_driver_payout_cash_liability()` is recorded under `20261107235657 / driver_cash_collection_reconciliation`; that stored statement does not contain the later `v_confirmed_paystack_success` or `payout_reversal` additions. The live function and constraint therefore show that the relevant runtime safeguards exist, but their later provenance is not represented by a same-name migration record. Do not assume the missing migration file was applied verbatim or mark it as reconciled.

### Remaining reconciliation work

1. Compare the stored SQL statements against all 121 repository files by exact content/hash, not only normalized names.
2. For any unmatched runtime object, identify whether it came from a renamed migration, a later consolidated migration, a manual SQL change, or a missing historical file.
3. Preserve all 200 ledger entries and the two duplicate timestamp groups until their provenance and intended order are independently established.
4. Do not create or apply a Paystack migration until the relevant source-to-ledger mapping and current schema diff have been reviewed.

This update is evidence-only. No staging schema, migration ledger, functions, secrets, or payment records were changed.


### Exact-content hash check of the 21 unmatched repository files

A second read-only pass computed an MD5 over each complete SQL file and compared it with the stored SQL statement for every staging ledger entry. None of the 21 repository files lacking a normalized same-name ledger entry had an exact whole-file statement match. This does not establish that their effects are absent: a file may have been edited before application, split or consolidated, or its SQL may have been applied manually. It does mean there is no exact whole-file match in the stored ledger statements to use as provenance evidence for those 21 files.

The three Paystack migrations listed above remain positive exact-content matches. The payout-hardening migration remains a distinct unresolved case: the current live function/constraint contain the expected safeguards, but neither the filename nor its full SQL body has an exact migration-ledger match.


### Paystack-related migration content audit

The same whole-file MD5 comparison was extended to the Paystack/refund/payout migration set. Eight source migrations have exact stored-statement matches in staging:

- `booking_refund_requests_and_admin_review`
- `harden_refund_requests_and_indexes`
- `harden_driver_payout_request_concurrency`
- `include_premium_rewards_in_driver_payout_balance`
- `apply_paystack_driver_membership`
- `paystack_refund_records`
- `paystack_driver_payout_records`
- `encrypt_driver_payout_request_accounts`

Four further source files have same-name ledger records, but their complete SQL hashes do not match the stored statement:

- `fix_paystack_page_booking_payment`
- `index_cash_and_payout_foreign_keys`
- `index_driver_upload_payout_and_document_audit_fks`
- `get_driver_payout_available_balance`

These four need a statement-level diff before their source can be considered reconciled. A name match alone is insufficient.

The fifth file in this comparison, `20261130010000_harden_paystack_driver_payout_reversals.sql`, has neither a same-name ledger entry nor an exact whole-file statement match. Its expected function/constraint behavior is present in the live schema, but the migration provenance remains unresolved as described above.

This narrows the Paystack history investigation, but does not clear the migration-lineage gate. No live database changes were made.


### Follow-up statement-level diffs

The four same-name/hash-mismatched Paystack-related files were compared directly with their stored ledger SQL. After removing SQL line comments and normalizing whitespace, all four bodies match exactly. The differences are comments/formatting only; these four are now content-equivalent for this audit:

- `fix_paystack_page_booking_payment`
- `index_cash_and_payout_foreign_keys`
- `index_driver_upload_payout_and_document_audit_fks`
- `get_driver_payout_available_balance`

The unmatched payout-reversal migration was also compared against the live function and constraint. After removing comments and normalizing whitespace, the source function body and live `guard_driver_payout_cash_liability()` definition match except for the final statement terminator emitted by the source file. The live `driver_earnings_ledger_event_type_check` definition also matches the source migration's allowed event types, including `payout_reversal`.

This establishes that the migration's expected function/constraint effects are present in the current database. It still does **not** establish which migration execution introduced them: the ledger has no same-name record and no exact whole-file statement match. Preserve this as a provenance/history anomaly, not as evidence that the runtime safeguard is missing.
