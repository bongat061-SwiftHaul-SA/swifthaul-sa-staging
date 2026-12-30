# Cash exposure and payout safety gates — January 2027 beta

**Status:** design/review artifact only. This document does not implement a database migration, change a function, configure a provider, or authorize live money movement.

**Baseline:** current `main` at `f0c8d206e5c8535c9471287206efc43d94ef8989` (2026-12-30 review). Findings below are based on the read-only staging review and source inspections recorded in the January beta readiness work. Re-run all source and schema checks against the exact release candidate before implementation.

## Release decision

Do not enable real cash dispatch, cash reconciliation, or cash-funded driver payouts until the invariants and acceptance tests below are implemented and proven against PostgreSQL concurrency. A static source check or in-memory lock simulation is not sufficient evidence.

The staging snapshot reviewed on 2026-12-29 contained no cash bookings, receipts, ledger entries, deposits, payout queue items, payout requests, driver payout records, fleet transfers, or `driver_cash_exposures` relation. This is an empty staging baseline, not proof that production has no exposure. Do not backfill synthetic balances or infer cash status from a null payment source.

## 1. Canonical accounting model

Create one authoritative, auditable exposure model per driver and currency. The database transaction—not an Edge Function read followed by REST writes—must own the state transition.

At minimum, distinguish these amounts rather than collapsing them into one balance:

- **Cash collected:** verified customer cash received by the driver for a specific waybill.
- **Cash deposited:** funds independently confirmed as credited to the company account and allocated to specific receipt/waybill records.
- **Cash still due:** collected cash less verified, allocated deposits and approved reversals.
- **Cash payout held:** delivery earnings that cannot be released while the driver's cash due, deposit discrepancy, unresolved custody, or reconciliation exception is non-zero.
- **Payout reserved / submitting / provider-unknown / paid:** distinct payout lifecycle states. A request or provider timeout is not proof of payment.

Use integer minor units (ZAR cents), immutable ledger events, stable event keys, and explicit provenance. Never use floating-point arithmetic for money. Ledger corrections must be compensating events; do not rewrite or delete historical entries.

A driver's exposure must be calculated from the canonical ledger and reservation records under a consistent lock. Cached totals may accelerate reads but must be reconciled against the ledger before money-moving transitions. Define the treatment of refunds, chargebacks, partial deposits, reversals, fees, and adjustments before rollout.

## 2. Required transaction invariants

### CEX-01 — single serialization boundary

Every operation that can create, transfer, reduce, or settle driver cash exposure must acquire the same canonical driver-level advisory/row lock in a consistent order. The lock key and ordering must be shared by dispatch, cash receipt, deposit allocation, reassignment, delivery completion, and payout reservation. Existing split lock namespaces (dispatch seed `20261219` versus cash/payout seed `0`) are not a common serialization boundary.

Lock all affected drivers in stable sorted order for reassignment or cross-driver transfers. Lock the booking/waybill and relevant deposit/payout rows in a documented global order to avoid deadlocks. Enforce uniqueness at the database level as the final idempotency barrier.

### CEX-02 — reserve exposure before dispatch acceptance

A cash booking must reserve its maximum collectible exposure against the assigned driver's available cash-exposure capacity in the same transaction that assigns/accepts the booking. The configured exposure limit must be an explicit business policy, not a hard-coded guess. If the limit is absent, invalid, exceeded, or cannot be read, fail closed for cash dispatch.

Concurrent offers and manual assignment must use the same reservation transaction. Stacking must account for all open cash reservations, not just active-delivery count or vehicle capacity.

### CEX-03 — payment-method changes are atomic

Changing a booking between cash and electronic payment must atomically release or create the appropriate exposure reservation and update the booking payment state. The operation must reject races with Paystack, PayFast, EFT, webhook callbacks, offer acceptance, pickup, and manual assignment. Unknown provider outcomes must not restore cash eligibility.

### CEX-04 — pickup receipt is idempotent and exact

Cash collection is permitted only for the assigned, eligible driver and the correct waybill, after the required arrival/pickup state. The receipt amount must equal the booking's authorized cash amount and currency. Require a stable client operation ID/idempotency key bound server-side to driver, booking, amount, and payload digest. Repeating the same request returns the original result; reusing the key with different data is rejected and audited.

The transaction must create the receipt and ledger event, mark the booking paid by cash, and transition the reservation/exposure exactly once. A partial write must roll back completely.

### CEX-05 — custody and reassignment are explicit

A failed, cancelled, or reassigned delivery does not prove that cash was never collected or that custody ended. Reassignment must transfer an uncollected reservation or preserve a collected-cash liability according to verified custody evidence, within one transaction and with both drivers locked. Never clear a driver's exposure merely because a booking status changed.

### CEX-06 — deposits require independent bank-credit evidence

A driver-uploaded proof image or a supplied bank reference is not bank-credit verification. Reconciliation must require a trusted bank statement/import or independently verified transaction record, unique external credit identity, exact amount/currency, credited account, timestamp, and allocation to one or more identified receipts. Prevent double allocation of one credit and over-allocation of a receipt.

Support partial deposits only with explicit allocation rows and remaining balances. Record maker, checker, evidence source, decision, and reason. Where maker-checker is required, the depositor/submitter cannot approve their own reconciliation. Reversals must be separate audited events with linked original allocations.

### CEX-07 — exposure and ledger must reconcile before release

A payout eligibility transaction must verify the driver's ledger balance, deposit allocations, open reservations, unresolved discrepancies, custody exceptions, refunds/reversals, and all payout reservations. Missing ledger rows, duplicate keys, negative/inconsistent totals, unavailable schema, or failed reconciliation must block release. A test such as `sum(amount_cents) > 0` is not a safe completeness check.

For the beta's conservative policy, any unresolved cash due or reconciliation exception blocks cash-funded driver payout. Do not allow unrelated positive and negative entries to offset without event-level allocation and provenance.

### CEX-08 — payout reservation is atomic and unique

Create a durable payout intent and reserve the exact eligible amount under the same canonical driver lock. Enforce one active intent per source earning/waybill and prevent the same earning from being reserved through delivery payout, manual payout, weekly batch, legacy `driver_payouts`, or fleet-transfer paths. Every payout writer and callback must consult the same guard.

### CEX-09 — provider outcomes are not binary on timeout

Use durable states such as `queued`, `submitting`, `provider_unknown`, `succeeded`, `failed_definitive`, and `manual_review`. Persist the provider idempotency/reference before submission where supported. A timeout, connection reset, malformed response, or lost acknowledgement after request submission is `provider_unknown`, not definitive failure. Reconcile by the same provider reference before any retry. Never create a new transfer blindly after an ambiguous outcome.

### CEX-10 — webhook and callback transitions are monotonic

Persist provider event identity and payload digest under a unique constraint. Duplicate identical events are acknowledged idempotently; reused event IDs with different payloads are quarantined. State transitions must be atomic and monotonic; stale or contradictory callbacks cannot regress a successful transfer or refund. Refund/reversal transitions need their own event ledger and must not silently mutate original cash receipts.

## 3. Existing source-level gaps to close

The reviewed source showed the following areas requiring a single canonical design and regression coverage:

- `dispatch-offers` acceptance uses an atomic route-proof RPC, but no cash-exposure reservation check was found.
- `dispatch-operations` manual assignment uses multiple REST writes and lacks a common driver dispatch/cash lock; partial route/event writes are possible.
- `dispatch-routes` route creation is atomic, but the reviewed flow lacked a shared driver cash-exposure/capacity/stacking guard.
- Failed-delivery reassignment has sorted driver locks but does not transfer or validate cash exposure/custody.
- `customer-portal` payment-method selection and Paystack/PayFast/EFT initialization include read-then-write paths; payment callbacks are additional competing writers.
- `record_driver_cash_receipt` validates important booking/driver/pickup/amount conditions and writes a receipt plus ledger event, but lacks a stable caller idempotency key/fingerprint and exposure reservation.
- Deposit proof submission establishes storage ownership, not actual bank credit. Reconciliation accepts admin action but does not independently verify bank credit or preserve full allocation provenance.
- The reconciliation trigger that enqueues cash delivery payouts checks a ledger sum but does not enforce the complete exposure model.
- `claim_driver_delivery_payout_batch` has a positive-only ledger check; missing or negative/inconsistent ledger states can pass.
- Manual payout request/review and legacy reservation paths do not consistently use a canonical cash-exposure guard.
- Guard coverage must include `driver_payouts`, `fleet_payout_transfers`, payout callbacks, refund/reversal callbacks, and any legacy or externally callable RPC path—not only the current Edge Function entry points.
- The current staging database review found no `driver_cash_exposures` relation. Existing migrations and the applied migration ledger were not one-to-one; do not invent a migration number or apply a guessed migration until lineage is reconciled.

These are review findings, not a claim that all paths are reachable in production. Reconfirm active callers, grants, RLS, function versions, and deployed source before remediation.

## 4. Minimum PostgreSQL acceptance test matrix

Tests must run against a disposable PostgreSQL/Supabase environment with the actual schema, constraints, RPCs, and transaction semantics. In-memory mocks are supplementary only.

| ID | Concurrent / failure scenario | Required outcome |
|---|---|---|
| PG-CEX-01 | Two cash offers accepted concurrently for one driver, together exceeding configured exposure limit | At most one commits; other receives safe capacity rejection |
| PG-CEX-02 | Manual assignment races with offer acceptance for same driver | Same lock/reservation boundary; no overbooking |
| PG-CEX-03 | Cash-to-card change races with cash receipt and payment initialization | Exactly one valid payment state; no duplicate exposure or receipt |
| PG-CEX-04 | Duplicate receipt request with same key and same payload | One receipt/ledger event; stable original response |
| PG-CEX-05 | Same idempotency key reused with different amount/waybill | Reject, audit, no ledger mutation |
| PG-CEX-06 | Receipt transaction fails between receipt, ledger, booking, and reservation writes | Full rollback |
| PG-CEX-07 | Driver reassignment races with receipt or deposit reconciliation | Consistent custody and exposure; no loss/double transfer |
| PG-CEX-08 | Deposit proof uploaded without matching bank-credit evidence | Remains pending; no exposure reduction |
| PG-CEX-09 | Same bank credit imported twice or allocated beyond its value | Unique credit and allocation constraints reject duplicate/over-allocation |
| PG-CEX-10 | Partial deposit followed by second deposit and reversal | Correct per-receipt outstanding balance with immutable provenance |
| PG-CEX-11 | Missing ledger, negative ledger, duplicate event, or inconsistent cached total at payout claim | Payout blocked and exception surfaced |
| PG-CEX-12 | Two payout paths reserve the same earning concurrently | One unique reservation; no double payout |
| PG-CEX-13 | Payout provider accepts request but response times out | Durable `provider_unknown`; no blind second transfer |
| PG-CEX-14 | Duplicate, stale, out-of-order, or conflicting provider callbacks | Idempotent monotonic transition; conflict quarantined |
| PG-CEX-15 | Refund/reversal races with payout reservation | Serialization prevents release of reversed/ineligible earning |
| PG-CEX-16 | Driver has unresolved cash due while non-cash earnings are available | Conservative beta policy blocks payout pending reconciliation |
| PG-CEX-17 | Lock acquisition in opposite-driver reassignment order | Stable sorted locking; no deadlock or partial reassignment |
| PG-CEX-18 | Every legacy RPC, fleet payout and callback entry point invoked directly | Same exposure and idempotency controls apply or invocation is denied |

For each test capture transaction result, resulting booking state, reservation rows, immutable ledger events, payout intent, provider reference state, and audit event. Assert invariants after both successful and rejected transactions.

## 5. Rollout gates

1. Reconcile migration history and schema lineage; identify the authoritative current migration head.
2. Inventory every deployed writer, RPC grant, trigger, callback, scheduled worker, and legacy payout path against live source snapshots.
3. Agree and document exposure limit, currency, deposit allocation policy, maker-checker roles, refund treatment, and exception handling. Do not infer these business policies.
4. Implement one canonical database transaction/RPC and shared lock strategy; migrate all writers to it.
5. Add unique constraints and durable provider-outcome/idempotency records. Prove migration compatibility and rollback strategy on disposable staging clone.
6. Run the PostgreSQL concurrency matrix above, including fault injection and provider sandbox simulations with controlled sinks.
7. Reconcile staging data read-only before and after tests; test data must be synthetic and isolated.
8. Obtain explicit approval for applying staging migrations and deploying staging functions. Production remains separately gated.
9. Perform a controlled cash lifecycle rehearsal with no real money first. Only separately approved real-money tests may proceed after all preceding gates pass.

## 6. Explicitly out of scope

This document does not authorize or perform:
- database writes, schema migrations, grants, RLS changes, or backfills;
- Supabase function deployment or provider dashboard changes;
- Paystack recipient creation, bank validation requests, transfers, payouts, refunds, or webhook replays;
- driver/customer notifications, dispatches, or real cash collection;
- changes to published tariffs, exposure limits, or legal terms.

## 7. Beta go/no-go checklist

- [ ] Canonical exposure ledger and reservation model reviewed and approved.
- [ ] All dispatch, payment, cash, deposit, reassignment, payout, refund, and callback writers inventoried.
- [ ] One shared transaction/lock boundary implemented and verified.
- [ ] Deposit credits independently verified and allocated exactly once.
- [ ] Missing/negative/inconsistent ledger states fail closed.
- [ ] All payout paths and legacy entry points covered by the same guard.
- [ ] Durable provider-unknown recovery and webhook deduplication implemented.
- [ ] PostgreSQL concurrency and failure matrix passes on disposable staging clone.
- [ ] Migration lineage reconciled and rollback tested.
- [ ] Staging rollout separately approved and verified.
- [ ] Production rollout separately approved; no implicit promotion from staging.


## 8. Follow-up deployed payout and migration-lineage audit (2026-12-30)

The following points were verified against the active staging Edge Function source and live PostgreSQL function definitions after the baseline review above.

### Deployed provider-outcome handling

- `driver-delivery-payout-worker` is deployed at version 13. Its transfer submission is followed by a catch path that marks the transfer record and related payout queue rows `failed` for caught errors. Because the transfer request may have reached Paystack before a timeout, connection failure, or lost acknowledgement, this state transition is not safe for an ambiguous provider outcome. The worker needs a durable provider-unknown/verification path keyed by the already-persisted reference; no new transfer should be submitted until the existing reference is reconciled.
- `paystack-driver-payout` is deployed at version 31. Its explicit verification action checks the existing transfer reference, amount, and ZAR currency, and leaves state unchanged when verification is unavailable or processing. However, the initial transfer submission path marks a non-success Paystack response failed. Review which provider response classes are definitive versus ambiguous, and route ambiguous responses to verification rather than definitive failure.
- These are source-level findings. No Paystack request, transfer, webhook replay, or provider-side change was performed during this audit.

### Legacy RPC caller status

- The live `public.reserve_paystack_driver_payout(uuid,bigint,text)` is SECURITY DEFINER, with EXECUTE granted to `postgres` and `service_role` only. Its body reserves earnings and inserts a `driver_payouts` row but does not check cash liability.
- A repository-wide search of the current default branch did not locate a caller. This does not prove that no caller exists: service-role code, scheduled jobs, external integrations, older deployed function versions, or out-of-repository callers still need to be ruled out. Keep the function and `driver_payouts` writer in scope until that inventory is complete.

### Migration lineage clarification

- Repository migration `20261130010000_harden_paystack_driver_payout_reversals.sql` defines the live `guard_driver_payout_cash_liability()` function body, including the reversal-reopen and confirmed-Paystack-success exceptions.
- The staging migration ledger did not show that exact repository migration version/name in the previously inspected payout-related range. The live function body nevertheless matches the migration's function definition. This establishes that the function logic exists in staging, but does not establish whether it was applied under a different migration identity, applied manually, or introduced by another migration.
- Do not reapply this migration merely to reconcile the ledger: first compare the live check constraint, complete migration ledger, function body and schema history to identify the actual provenance. A duplicate application may be harmless for this specific `CREATE OR REPLACE FUNCTION`, but the migration also changes a check constraint and should not be replayed without a complete compatibility review.

### Additional acceptance criteria

- [ ] A worker timeout after Paystack may have accepted a transfer results in a durable provider-unknown state, not `failed`.
- [ ] Retry/recovery verifies the original reference and exact amount/currency before any resubmission.
- [ ] Non-success provider responses are classified as definitive only where Paystack semantics prove no transfer was created.
- [ ] All callers of `reserve_paystack_driver_payout` and all writers to `driver_payouts` are identified, or the legacy path is explicitly retired with verified access controls.
- [ ] The provenance of `20261130010000_harden_paystack_driver_payout_reversals.sql` is reconciled without blindly replaying it.

- A read-only scan of PostgreSQL function/procedure definitions and `cron.job` commands found no other database function or scheduled SQL job referencing this RPC. This narrows the known database-side callers but does not cover service-role clients, external schedulers, or callers in deployed Edge Function source.


## 9. Deployed payout, refund, and webhook writer inventory (2026-12-30)

### Legacy and current payout writers

- `driver-payouts` v45 creates manual requests through `request_driver_payout` and reviews them through `review_driver_payout`. The database trigger on `driver_payout_requests` is the only inspected table-level cash-liability guard for this flow; its positive-only test still permits negative non-zero ledger balances.
- `paystack-payouts` v30 is read-only for legacy `driver_payouts` history and returns HTTP 410 for new direct/weekly payouts. This is a useful API retirement control, but it does not remove the legacy table or RPC.
- `paystack-webhook` v46 calls `apply_paystack_payout_event` for legacy `driver_payouts` references. The live RPC locks the payout row, updates its status, and on failure inserts a payout-reversal earnings ledger event. It has no cash-liability check. Its EXECUTE ACL is postgres/service_role only. This proves a deployed webhook caller remains for the legacy table, even though the direct payout API is disabled. It does not prove a currently active transfer exists.
- The same webhook directly updates `fleet_payout_transfers` after the legacy RPC returns false. No trigger was found on `fleet_payout_transfers`; no shared cash-exposure guard is applied in that Edge Function branch. Fleet payout eligibility and reserve creation must be audited separately before treating it as safe.

### Refund flow

- `refund-admin` v34 calls `review_booking_refund`. The database function locks the refund request and booking row. Wallet refunds are applied transactionally; provider refunds move the request to `provider_pending`; externally completed refunds set booking/payment/request refund state.
- `paystack-refund-admin` v26 checks the requested amount against the original completed Paystack payment and sums other active/processed refund attempts before submitting. It creates a unique reference and attempt row. However, the cumulative-refund check and subsequent attempt creation are not one database transaction or one per-payment lock boundary. Concurrent admin requests for separate refund requests against the same payment could both pass the pre-check. Add a payment-reference lock and perform cumulative reservation atomically before provider submission.
- The refund submitter has a partial recovery path for an existing `initiating` record and Paystack HTTP 409. Other non-success outcomes return an error while retaining the attempt record with a failure message. A timeout/lost response can leave provider state ambiguous; recovery must query the original refund reference before creating a new attempt or declaring failure.
- `paystack-webhook` v46 updates refund record, booking, payment transaction, and refund request in separate REST operations. A mid-sequence failure can leave partial internal state until webhook retry/reconciliation. Add an atomic idempotent database reconciliation RPC for the complete event and verify the event's amount/currency/transaction identity against the stored refund attempt before finalizing.
- The inspected payout/refund tables have unique references and attempt-number constraints, but no database triggers were found on `driver_payouts`, `fleet_payout_transfers`, `paystack_driver_payout_records`, `paystack_refund_records`, or `booking_refund_requests`. Their constraints provide uniqueness/integrity, not cash-exposure or cross-row cumulative-refund enforcement.

### Additional beta no-go criteria

- [ ] Legacy `driver_payouts` webhook/RPC path is guarded by the same cash-liability policy or retired with verified provider and caller reconciliation.
- [ ] Fleet payout reservation, approval, submission, reversal, and webhook writers use one atomic exposure/reservation policy.
- [ ] Cumulative refunds are reserved atomically per original payment; concurrent refund attempts cannot exceed the captured amount.
- [ ] Refund timeout/unknown outcomes are reconciled by the original refund reference before retry.
- [ ] Refund webhook reconciliation is atomic, idempotent, and validates exact payment/refund amount, currency, and reference before marking a booking refunded.
- [ ] The absence of triggers on legacy payout/refund tables is addressed by shared transactional RPCs or equivalent enforced database guards, not merely by Edge Function checks.


## 10. Fleet payout lifecycle audit (2026-12-30)

This section records a read-only review of the live staging schema and deployed Edge Function source. No fleet transfer was created, submitted, retried, reversed, or reconciled.

### Live table and database controls

- public.fleet_payout_transfers exists with waybill, optional fleet_id, beneficiary_type, beneficiary_user_id, optional recipient_code, positive amount_cents, unique reference, status, transfer code, failure reason, and timestamps.
- Allowed beneficiary types are fleet_owner and driver. Allowed statuses are queued, processing, success, failed, and needs_recipient. There is no reversed or provider_unknown state.
- Unique constraints cover provider reference and (waybill, beneficiary_type). The amount check is positive-only. These constraints do not prove that the beneficiary is entitled to the amount, that the amount matches the underlying earning, or that the same earning is not reserved through another payout path.
- RLS is enabled, but no pg_policies entry exists for this table. Table privileges inspected were granted to postgres and service_role only. This restricts ordinary client roles, but service-role writers bypass RLS and still need enforced database invariants.
- No trigger was found on fleet_payout_transfers, and the read-only scan of public payout/fleet function definitions found no fleet-specific reserve, approve, submit, reverse, or reconciliation RPC. No matching payout/fleet command was found in cron.job.

### Deployed webhook behavior

- paystack-webhook v46 is the confirmed deployed writer found for fleet transfer status callbacks. It first attempts the legacy apply_paystack_payout_event RPC; if no legacy driver_payouts reference is found, it looks up fleet_payout_transfers by provider reference and directly updates the row through the service-role client.
- The fleet branch maps transfer.success to success and maps every other transfer event reaching that branch—including transfer.reversed—to failed. It therefore loses the distinction between a definitive failure and a reversal after success. The schema cannot represent a reversed state.
- The fleet callback update does not call a database transaction/RPC and does not atomically reconcile a corresponding earning reservation, fleet balance, driver balance, or remittance ledger. It also does not validate the callback's amount/currency against the stored transfer row in this branch, nor does it persist a provider-event identity/digest. Repeated callbacks may rewrite status without a monotonic transition guard.
- The callback path is therefore a status updater, not a complete payout lifecycle. It does not establish who created or approved a fleet transfer, when funds were reserved, how retries are authorized, or how failed/reversed funds are restored exactly once.

### Submission and caller inventory boundary

- Inspected deployed admin-financials v40, paystack-admin-balance v27, paystack-payouts v30, driver-payouts v45, and company-overview-admin v6 source did not contain a fleet_payout_transfers writer or fleet beneficiary submission flow.
- The live public payout/fleet function-definition scan and cron command scan likewise found no fleet-specific database submitter or scheduled job. This is not proof that no other service-role client, dashboard action, external scheduler, or out-of-repository caller exists. The complete producer/approval path remains unlocated.
- Because the producer path has not been established, do not infer that the current table rows are actively submitted or that fleet payouts are currently enabled. Confirm the source of every inserted row and the exact Paystack submission caller before implementation.

### Required fleet-specific remediation and tests

1. Introduce a single database-owned fleet payout intent/reservation transaction that validates the waybill, fleet membership/beneficiary entitlement, source earning, exact amount/currency, recipient, and available balance; lock the waybill, beneficiary, and any affected driver in the canonical order.
2. Make payout intent creation, source earning reservation, and state transition atomic. Enforce unique reservation of each source earning across driver, fleet, manual, weekly, and legacy payout paths.
3. Add durable provider_unknown and reversed lifecycle states (or equivalent append-only event model). Never translate reversal into generic failure or release/reuse a reservation until the provider outcome is reconciled.
4. Replace the webhook's direct fleet REST update with an atomic idempotent RPC that validates reference, amount, currency, beneficiary, and event identity; applies only allowed monotonic transitions; and posts the corresponding ledger/reservation effects in the same transaction.
5. Identify and document the actual producer, approval authority, submission worker, retry policy, and reconciliation process. If no supported producer exists, formally retire the unused table/path rather than leave an undocumented service-role write surface.

Additional acceptance tests:
- [ ] Fleet transfer reservation races with driver payout reservation for the same underlying earning; only one can reserve it.
- [ ] Fleet callback with mismatched amount/currency/beneficiary is rejected without changing payout or ledger state.
- [ ] Duplicate and out-of-order success/failure/reversal callbacks are idempotent and cannot regress a terminal state.
- [ ] A Paystack timeout after possible acceptance remains provider-unknown and is reconciled by the original reference before retry.
- [ ] Reversal restores the exact reserved amount once and preserves an immutable audit trail.
- [ ] Direct service-role writes cannot bypass the canonical fleet payout reservation and cash-exposure policy.

### 10.1 Producer-path correction after tracing the delivery trigger

The earlier statement that the producer path was unlocated is narrowed by a follow-up trace of the live database trigger chain:

- customer_bookings has an AFTER UPDATE OF status trigger named credit_driver_earning_after_delivery. It fires on the transition to delivered and invokes credit_driver_earning_on_delivery().
- The deployed trigger function is SECURITY DEFINER and delegates to settle_driver_delivery_earning(waybill). The deployed settlement function locks the booking row and requires delivered status, non-null paid_at, no refund, an assigned driver, positive price, and verified recipient PIN before crediting earnings.
- For a matching active fleet contract/vehicle, the deployed settlement function calculates the 75% post-platform pool, allocates it between fleet and driver using the percentage-split or weekly-rental contract, writes the fleet wallet and/or driver earning ledger entries, then inserts fleet_payout_transfers rows as queued or needs_recipient. The unique waybill/beneficiary constraint and event-key checks provide some idempotency at the earning/row level.
- The live function ACL is postgres and service_role only; it is SECURITY DEFINER with search_path=public. The trigger itself is the automatic invocation path; this does not establish a general client-facing RPC.
- A read-only count at audit time returned zero rows in fleet_payout_transfers. Therefore this is a real configured producer path, but there were no existing fleet transfer rows in the inspected staging table.

This corrects the earlier inventory wording: fleet payout intent creation is implemented in the delivery-settlement database path. The remaining gap is downstream: no supported fleet-specific approval/submission worker or database reconciliation lifecycle was identified. The deployed webhook is the only confirmed downstream fleet status writer in this audit.

Important residual risks in the producer:
- The booking/contract lock and event-key checks are not a substitute for an explicit source-earning reservation shared with the driver payout paths. Fleet transfers are not included in the existing driver cash-exposure trigger or payout request reservation mechanism.
- The function writes fleet_wallet_ledger, driver earnings and fleet transfer intents in one database function transaction, but does not create an independently auditable reserve/release ledger for the fleet transfer. fleet_wallet_ledger is an earning allocation ledger, not a payout settlement ledger.
- The weekly-rental contract's current_week_collected_zar is updated while the fleet wallet entry is inserted only when the calculated fleet share is positive. Contract week rollover and earning allocation need concurrency tests across multiple deliveries for the same contract.
- needs_recipient has no verified path found that safely adds/updates a recipient and requeues the existing intent.
- No supported admin approval, Paystack transfer initiation, ambiguous-timeout recovery, or reversal restoration path was found for these fleet rows. Do not wire the existing driver payout submitter to fleet rows without a separate design and shared reservation guard.

Additional tests:
- [ ] Concurrent delivered bookings for one fleet contract serialize weekly-rental target allocation without exceeding the target or losing driver surplus.
- [ ] Replaying delivery settlement for a waybill cannot double-credit either wallet or create duplicate beneficiary transfers.
- [ ] A fleet contract/vehicle change racing with delivery settlement yields one deterministic contract snapshot and beneficiary allocation.
- [ ] A fleet intent cannot be paid while the same source earning is reserved or paid through a driver/manual payout path.
- [ ] Missing recipient can be resolved through an audited, authorised transition without changing the amount, beneficiary, or reference.

### 10.2 Fleet contract administration, recipient setup, and access-path audit

A follow-up read-only inspection of the current repository, deployed database metadata, and active Edge Functions narrows the administration finding:

- The migration `20261112010000_fleet_owner_portal_and_split_earnings.sql` explicitly enables RLS on `fleets`, `fleet_vehicles`, `fleet_driver_contracts`, `fleet_wallet_ledger`, and `fleet_payout_transfers`; revokes all table privileges from `anon` and `authenticated`; and grants table privileges to `service_role`. Live `pg_policies` inspection returned no policies for these five tables. The live grants inspection showed only `postgres` and `service_role` table grants. Thus ordinary browser/mobile clients have no direct table access path; any supported access must be a deliberately authenticated server-side operation.
- The current fleet Next.js application has fleet-owner route aliases for the generic root, drivers, vehicles, and earnings pages. The fleet dashboard route currently renders the fleet SOS panel. The inspected `/api/admin/*` routes are limited to growth metrics, tax-document invoices/exports, and tariff administration/simulation. No fleet contract create/update/deactivate, fleet vehicle assignment/approval, fleet-owner recipient setup, payout approval, or fleet transfer submission API route was found in the repository tree.
- The shared `requireCompanyAdmin` helper validates the bearer session, then requires an active `user_profiles.role='admin'` profile before server-side privileged operations. That helper is used by the inspected admin routes, but no fleet-specific route currently invokes it because no fleet-management API route was found.
- The live `driver-admin` Edge Function (v55) does have a carefully gated driver-recipient setup path as part of driver activation: it requires an active Company Admin actor, approved driver documents including a valid PrDP, criminal-background clearance, and validated bank details before calling Paystack `transferrecipient`; it then saves the recipient code to `driver_profiles`. This is a driver-only recipient workflow. It does not set `fleets.paystack_recipient_code`, and it does not resolve or requeue a fleet-owner `needs_recipient` transfer.
- Live fleet-owner recipient storage is only the nullable `fleets.paystack_recipient_code` column. No deployed fleet-specific recipient creation/verification function, owner self-service recipient workflow, or audited recipient-change path was found. The deployed delivery settlement function copies this nullable value into a newly created fleet transfer; if absent, the row becomes `needs_recipient`.
- Database function-definition search found the fleet settlement producer and the generic driver payout reservation function, but no fleet contract/recipient administration function. The fleet tables have no user-facing RLS policies and no table triggers. This is consistent with an incomplete fleet owner portal rather than a hidden direct-client write path.

Operational interpretation:
1. Do not ask fleet owners to update recipient details directly in the database or expose a service-role key in the portal.
2. Do not reuse the driver activation recipient workflow for fleet owners: owner identity, bank-account verification, recipient ownership, consent, and audit requirements need their own controlled flow.
3. Keep fleet contract creation/change, vehicle assignment/approval, and recipient changes unavailable for live payout until a Company Admin-only server route or a narrowly scoped database RPC is implemented with immutable audit records and role/ownership checks.
4. A `needs_recipient` transfer must remain held. A future resolution flow must verify that the new recipient belongs to the recorded beneficiary, preserve amount/waybill/reference, append who/when/why, and only then permit an atomic, idempotent queue transition.
5. Add acceptance tests for unauthorised fleet-owner access, cross-fleet ID substitution, admin audit attribution, recipient mismatch, recipient replacement after intent creation, and duplicate resolution attempts.

This is a repository-and-live-metadata audit, not proof that no external service-role caller exists outside the inspected repository and Supabase project. No table writes, recipient creation, Paystack calls, migrations, deployments, or payout actions were performed.

### 10.3 Fleet portal readiness, authentication, and SOS access boundary

A final pass through the current fleet web application and deployed `sos-operations` function establishes the present portal state:

- The owner-facing overview, drivers, vehicles, and earnings pages are presentation placeholders, not connected management screens. The overview shows em-dash metrics and explicitly says the fleet data connection is pending. Driver invitations and vehicle registration controls are disabled. Driver lists state that records will load after fleet-owner authorization is connected. Earnings and CSV reporting state that the authenticated reporting API is pending.
- The earnings page describes percentage split and weekly rental choices, but it does not persist or edit contracts. The driver/vehicle pages likewise do not create assignments. This matches the absence of fleet CRUD routes in the app API tree.
- The root layout renders a shared navigation shell with fleet-owner and Company Admin links, but the inspected fleet app tree contains no login page, middleware, auth provider, or fleet session bootstrap. The SOS panel creates a Supabase public client and calls `sos-operations`; the function itself correctly requires a valid bearer token and active profile. A protected backend check does not, by itself, provide a working sign-in/session experience to this portal.
- The deployed `sos-operations` function (read-only source inspection) scopes fleet-owner incident listing and actions to active fleet IDs owned by the caller. This is a useful existing example of server-side tenant scoping. It also treats `admin`, `company_admin`, and `dispatcher` as global administrators who can see and act on incidents across all fleets. Confirm that this broad dispatcher access is an intentional policy before extending the same role set to fleet contracts, recipient banking, or payout approval.
- SOS actions are written to `sos_incident_actions` with actor ID, action type, notes, and timestamp. However, the function updates incident state and inserts the action log in separate requests, so the state change and its audit record are not atomic. This is a separate incident-response integrity issue, not a reason to reuse the SOS path for financial actions.
- The live schema has uniqueness for one fleet/driver contract and one transfer per waybill/beneficiary type, but it has no explicit unique constraint enforcing one active contract per driver across different fleets. The settlement producer selects the most recently updated matching active contract/assigned active vehicle. Contract/vehicle changes therefore need a single serialized admin workflow and an invariant preventing a driver from being simultaneously active under multiple fleets.
- The existing fleet migration accepts legacy vehicle type labels (`bike`, `van`, `truck`, `hatchback/sedan`, `motorbike`, `4-ton`, `8-ton`) as well as `bakkie`; this is not yet aligned with the canonical Customer booking categories. Do not expose free-form vehicle category choices or silently map these labels into booking IDs. Add an explicit reviewed mapping and compatibility tests before enabling assignments.

Minimum safe implementation sequence (design recommendation; no code or live changes made):
1. Add a dedicated fleet sign-in/session bootstrap and server-side route guard; hide protected portal navigation until session state is established. Every route must verify active account, `fleet_owner` role, and ownership of the requested fleet ID.
2. Implement read-only fleet overview, driver, vehicle, contract, earnings, and payout-status endpoints first. Return only the caller's own fleet data; redact banking details and recipient codes from all browser responses.
3. Add Company Admin-only onboarding and review endpoints for fleet creation, vehicle/document verification, driver assignment, and contract activation. Use transactionally written audit events and prevent multiple active fleet contracts/vehicle assignments.
4. Build fleet-owner recipient onboarding as a separate verified process. Store encrypted bank details and recipient metadata server-side; expose only masked status. Keep recipient changes separate from transfer records and require a reviewed beneficiary match before resolving `needs_recipient`.
5. Keep transfer creation/submission disabled until the shared cash-exposure reservation, provider-unknown recovery, idempotent webhook reconciliation, reversal handling, and fleet/driver double-payment exclusion gates in this document are implemented and tested.
6. Make SOS incident state changes and their audit events atomic; separately confirm whether dispatcher global access is intended and document least-privilege role scopes.

The current portal should therefore be treated as a UI scaffold plus an existing fleet-owner-scoped SOS example, not a functioning fleet administration or payout product. No sign-in was attempted, no SOS action was taken, and no fleet, contract, recipient, or payout data was changed.
