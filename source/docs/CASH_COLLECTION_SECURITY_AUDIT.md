# SwiftHaul SA cash collection and deposit security audit

**Environment:** linked Supabase staging project `swift-haul-sa-staging`  
**Audit date:** 2026-12-28  
**Method:** read-only inspection of live schema, RLS, grants, functions, triggers, Storage policies/buckets, Edge Functions and checked-in source. No customer, driver, deposit, receipt or payment rows were read. No secrets or bank details were accessed.

## Executive assessment

The current cash flow has meaningful server-side controls. A cash booking cannot be picked up until the assigned approved driver has recorded the exact booking total after arrival at pickup, with a customer-signature image owned by that driver. Customer cash is recorded as a positive company cash-clearing liability, not as driver earnings. Driver deposits reduce that liability only after an active admin reconciles a submitted proof against a bank-statement reference. Automatic delivery payouts are held while the driver's cash-clearing balance remains positive.

The main remaining risks are reconciliation assurance and auditability, not an obvious anonymous-access bypass. In particular, the bank-statement reference is not unique or independently verified; a single admin can reconcile a deposit; deposit instructions have no expiry timestamp or scheduled expiry job; and the customer signature is captured on the driver's device rather than independently confirmed by the customer.

This is a staging code/security review, not a penetration test, bank-statement verification, or live transaction test.

## Verified safeguards

### 1. Cash is collected at pickup, before the parcel is released

- The deployed `dispatch-operations` Edge Function is active at version 84 with JWT verification enabled.
- The live pickup transition checks that the driver has recorded arrival at pickup and that `paid_at` is set. If cash is still unpaid, it returns `cash_receipt_required_before_pickup`.
- The live `record_driver_cash_receipt` function requires the caller to be the assigned, active, approved driver; the booking must be a cash booking in `accepted` state with `arrived_pickup_at` set; and the booking must not already be paid.
- The amount must exactly equal `customer_total_cents`, falling back to the confirmed booking price in cents. A customer signature image must exist in the private receipt bucket, be owned by the driver, and be under that driver's storage folder.
- The function serializes receipt activity with per-driver and per-waybill advisory locks, creates a unique receipt, adds a unique cash-ledger event, and only then sets `paid_at` and `payment_source='cash'`.
- The receipt table has a unique waybill constraint, and the cash-clearing ledger has a unique event-key constraint. These prevent a second receipt/ledger credit for the same waybill.
- The cash receipt migration is present in the staging ledger under `20261224205549 / require_cash_receipt_before_pickup`. The live function and deployed dispatch gate were inspected directly.

### 2. Cash deposits are constrained and reconciled server-side

- `create_driver_cash_deposit` accepts only an active, approved driver, positive amounts, and the `eft` or `participating_store` channel.
- It locks per driver, permits only one open instruction in `awaiting_deposit` or `proof_submitted`, and prevents an instruction larger than the driver's current positive cash-held balance.
- Deposit references are unique. The deposit proof RPC verifies the uploaded object is in the private deposit-proof bucket, belongs to the authenticated driver, and is for that driver's pending instruction.
- `reconcile_driver_cash_deposit` requires an active `admin` account, locks the deposit and driver, only accepts a `proof_submitted` deposit, requires a non-empty bank-statement reference, and rejects amounts larger than the remaining cash liability.
- Reconciliation updates the deposit and inserts the negative cash-clearing ledger event in the same database transaction. The ledger event key is unique. Partial deposits do not release delivery earnings.
- Deposit and receipt status changes emit deduplicated admin operations events.

### 3. Database and Storage access controls

- RLS is enabled on `driver_cash_deposits`, `driver_cash_receipts`, `driver_cash_clearing_ledger`, `driver_earnings_ledger`, and the related booking/payment tables inspected.
- Drivers can directly read only their own cash deposits, receipts and cash-clearing ledger rows. There are no direct `anon` table privileges and authenticated users have no direct insert/update privileges on the cash tables.
- Cash receipt and deposit-proof Storage buckets are private. The receipt bucket is limited to 5 MB and JPEG/PNG/WebP; the deposit-proof bucket is limited to 10 MB and JPEG/PNG/WebP/PDF.
- Upload policies restrict drivers to their own folder. Read policies permit the owner and active admins. The Company Admin UI creates short-lived signed URLs (300 seconds) to view evidence.
- Cash RPCs are not executable by `anon`. Authenticated execution is intentional for the app, with role/ownership checks inside the security-definer functions. Do not blanket-revoke these app RPCs without replacing their authenticated workflow.

### 4. Payouts are held while cash is owed to SwiftHaul

- The driver delivery payout batch-claim function checks the cash-clearing ledger under a per-driver advisory lock. A positive cash liability moves queued payouts to `held` with reason `cash_liability_outstanding`.
- The same claim function also requires an active approved driver, approved onboarding, a valid non-expired PrDP, and structurally valid encrypted bank details before creating an approved payout batch.
- The cash reconciliation trigger only queues cash-delivery earnings when the driver's entire cash-clearing balance reaches zero, the booking is delivered and paid, the booking is not refunded, the driver matches, and the recipient PIN is verified.
- Manual `paystack-driver-payout` checks the cash-clearing balance before creating a transfer. The normal driver payout request/review path also has the cash-liability guard.
- The legacy `paystack-payouts` Edge Function keeps history reads but returns HTTP 410 for new direct payout requests. This is important because the old service-role-only `reserve_paystack_driver_payout` RPC does not itself check cash liability.

## Findings and recommended safeguards

### High priority — bank-statement reference reuse is not prevented

The reconciliation function accepts a text bank-statement reference and records it, but the database has no unique index/constraint on `bank_statement_reference`, and the function does not check whether the same statement reference was already used for another deposit. It also does not query a bank feed or provider to verify the reference/amount independently.

**Risk:** the same bank credit/reference could be entered against more than one driver deposit, reducing more than one cash liability against one real deposit.

**Recommended control:** add a normalized, unique bank transaction/reference key (scoped by bank account/provider where appropriate), store statement date and credited amount, and make reconciliation claim that bank transaction atomically. Where a bank feed is unavailable, require a second-person review for duplicate references and material amounts. Do not treat a screenshot or driver-submitted proof as bank confirmation.

### High priority — no maker/checker approval on cash reconciliation

The current RPC requires one active admin but does not require a different second admin to approve the same reconciliation. No step-up/MFA check was confirmed in this RPC path.

**Risk:** a compromised or mistaken admin account can clear a driver's liability without independent review.

**Recommended control:** introduce maker/checker separation for cash reconciliation, at least above a configurable threshold; record submitter, reviewer, timestamps, source statement reference and any variance. Require recent MFA/step-up authentication for the final approval if supported by the account setup.

### Medium priority — cash receipt signature is driver-captured, not independently confirmed

The signature image is uploaded by the driver and stored privately. The database verifies ownership and presence, but cannot prove that the customer personally signed it or independently agreed to the amount.

**Recommended control:** retain the signed receipt but add an independent customer confirmation where practical (for example, an in-app confirmation or one-time confirmation code delivered to the customer's verified contact). Keep the delivery recipient PIN separate; it is for delivery completion, not proof of cash payment.

### Medium priority — deposit instructions have no expiry mechanism

The deposit table has no `expires_at` column. A status named `expired` exists, but no cash-deposit expiry function or scheduled `cron.job` was found. The create RPC blocks another instruction while one remains `awaiting_deposit` or `proof_submitted`.

**Risk:** an abandoned instruction can leave the driver unable to create a replacement and leave the admin queue cluttered.

**Recommended control:** add a defined expiry time, scheduled expiry/retry process, and an explicit driver/admin cancellation path. Expiring an instruction must not reduce the cash liability.

### Medium priority — fleet-contract cash payouts need an explicit hold review

The normal cash-delivery payout queue is released only after the cash liability is zero. However, `settle_driver_delivery_earning` also creates `fleet_payout_transfers` for fleet-contract allocations. The cash-reconciliation queue selects the normal `paid-delivery:<waybill>` earnings key, while fleet-driver earnings use a different key. No active fleet payout Edge Function/worker was found in the current function list.

**Risk:** a future or external fleet-transfer processor could pay a fleet/driver allocation without applying the same cash-liability check, or fleet-contract cash earnings may not follow the same post-reconciliation release path.

**Recommended control:** before any fleet transfer is processed, verify the driver's cash-clearing balance is zero and the relevant booking is delivered, paid, unrefunded and PIN-verified. Add explicit fleet-contract cash tests and a documented/manual reconciliation route. Do not enable an external fleet payout worker until this gate is verified.

### Medium priority — legacy payout reservation RPC should remain disabled or be hardened

`reserve_paystack_driver_payout` is service-role-only and reserves from the earnings ledger, but it does not check the cash-clearing liability. The active legacy `paystack-payouts` Edge Function returns HTTP 410 for new POST payout requests, and the current payout paths have their own cash checks.

**Recommended control:** keep the 410 retirement in place. Before any internal caller reuses the legacy RPC, add the same per-driver lock and cash-liability check or remove the obsolete function through a separately reviewed migration after migration history is reconciled.

### Medium priority — uploaded evidence can become orphaned

The driver UI uploads the signature/proof object before calling the receipt/deposit RPC. A later validation failure can leave an unused private object. No per-user upload rate limit or cash-evidence cleanup job was confirmed.

**Recommended control:** add rate/volume limits and a scheduled cleanup for unreferenced objects, with a safe retention window and audit trail. Keep the existing private bucket size/MIME limits.

### Source parity issue — checked-in cash Edge Function would fail its profile lookup if redeployed

The deployed `driver-cash-operations` Edge Function is active at version 19 with JWT verification enabled. It validates the caller token first, then reads the caller's profile through the service-role client. The checked-in source instead tries to read `user_profiles` through `userClient`. Live privileges confirm authenticated users have no direct SELECT privilege on `user_profiles`.

**Risk:** redeploying the checked-in source as-is would return `profile_lookup_failed` for legitimate users.

**Resolution in this draft:** synchronize the checked-in Edge Function with the currently deployed implementation. The service client is used only after `auth.getUser(token)` validates the caller and the lookup is restricted to that verified user ID. Cash mutation RPCs continue using `userClient` with the caller JWT so `auth.uid()` and database role/ownership checks remain effective. This source change is not deployed.

## Test requirements before enabling live cash collection

Use a disposable staging project and test at least:

1. Cash receipt before arrival, after pickup, wrong driver, wrong amount, missing signature and duplicate waybill.
2. Two concurrent receipt submissions and receipt-vs-payout approval for the same driver.
3. One open deposit instruction, partial deposit, full deposit, over-deposit, duplicate proof and rejected proof.
4. Reuse of the same bank-statement reference across two drivers (must be rejected after the reference-uniqueness safeguard is implemented).
5. A second admin attempting to approve/review a reconciliation created by the first admin.
6. Positive cash liability blocking manual, automatic and any fleet payout path.
7. Cash liability reaching exactly zero only after confirmed reconciliation; partial reconciliation must keep all eligible cash earnings held.
8. Customer signature and deposit-proof object isolation, signed URL expiry, and orphan upload cleanup.
9. Deposit expiry without reducing the driver's cash liability.
10. Fleet-contract cash delivery settlement and payout release after reconciliation.

## Safety boundary

This document and associated draft changes do not modify the live Supabase project. No customer/driver records, bank statements, cash deposits, receipts, ledger balances or payment rows were read. No secrets were accessed. No cash receipt, deposit, reconciliation, payment, refund, payout, bank transfer, notification, Edge Function deployment, migration, APK build, merge or release was performed.


### Additional operational and auditability notes

- The database accepts `participating_store` as a deposit channel, but no connected retail deposit network/provider integration was identified in the inspected Edge Functions. Treat this as a manual channel label only until a real provider agreement, reference format, settlement feed and reconciliation process are configured and tested.
- Rejected deposits currently store the rejection text in the `bank_statement_reference` field using a `REJECTED:` prefix. A dedicated `rejection_reason` field would keep rejection notes separate from actual bank evidence and improve audit/reporting clarity.
