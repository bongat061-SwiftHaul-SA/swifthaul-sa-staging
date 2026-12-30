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


### 10.4 Fleet-owner account registration and role-assignment audit

This section records a read-only inspection of the active staging database, its migration ledger, and the deployed account-related Edge Functions. No account, profile, role, fleet, or authentication record was changed.

#### Live profile contract and signup behavior

- The staging `public.user_profiles` table has a text `role` column defaulting to `customer`. Its live CHECK constraint currently permits only `customer`, `driver`, `dispatcher`, and `admin`. It does **not** permit `fleet_owner`.
- The separate `account_status` CHECK constraint permits `active`, `suspended`, and `pending`. Profile IDs are foreign-keyed to `auth.users(id)`.
- Aggregate role counts at audit time were 6 customers, 2 drivers, and 2 admins; no dispatcher or fleet-owner profile was present. These are aggregate counts only; no personal account records were read for this report.
- The live `on_auth_user_created_swifthaul` trigger invokes `public.handle_new_auth_user()`. That SECURITY DEFINER function inserts a profile with role hard-coded to `customer`, regardless of user-editable signup metadata. It copies only bounded city/province and full name fields. This prevents a public signup payload from self-selecting `admin`, `dispatcher`, `driver`, or `fleet_owner` through this trigger.
- The only live `user_profiles` INSERT policy found is for `supabase_auth_admin` to create signup profiles. There are no ordinary `anon` or `authenticated` table grants or direct-client profile update policies. The inspected table grants were limited to `postgres`, `service_role`, and the Auth service's INSERT privilege.

#### Existing role transition and admin paths

- The driver signup-intent flow is the only dedicated non-customer role transition identified in the inspected live database functions. `claim_driver_signup_intent` is SECURITY DEFINER and service-role-only; it locks and validates a short-lived, unconsumed intent, checks the newly created user's confirmed email and creation window, requires an active customer profile, then changes that profile to `driver` and consumes the intent in the same transaction. The deployed `driver-signup-claim` Edge Function checks the caller's authenticated identity and active customer profile before invoking this claim path. It does not allow the caller to choose an arbitrary role.
- The deployed `driver-admin` Edge Function has an active-admin gate for driver administration and a driver-only recipient setup path. The deployed `customer-directory-admin` is explicitly scoped to customer profiles. The signup notification/admin function reads customer and driver registrations and checks admin/company-admin roles for its administrative operations; it is not a fleet-owner account provisioning flow.
- The shared Company Admin access pattern inspected elsewhere in the repository requires a bearer-authenticated session and an active `admin` profile. No fleet-owner onboarding, fleet-owner role assignment, owner invitation, or fleet owner identity-verification endpoint was found in the deployed Edge Function set reviewed for this task.
- The fleet-owner portal has no login/session bootstrap, and the live `fleets` table contained zero rows at audit time. There is therefore no existing fleet-owner account population or active fleet record to attach to a portal session in this staging snapshot.
- One existing growth-milestone trigger function contains a branch that counts `fleet_owner` roles, but the current profile role CHECK constraint prevents such a profile from being inserted or updated. This is leftover forward-looking logic, not evidence that fleet-owner role assignment is currently supported.
- A similar compatibility mismatch exists for `company_admin`: several deployed handlers (including the SOS and signup-notification paths) recognise that string, but the live `user_profiles.role` CHECK constraint does not permit it. Treat `admin` as the currently valid Company Admin role unless and until a reviewed migration and role policy explicitly add a separate `company_admin` role; do not rely on handler allow-lists as proof that a role can exist.

#### Security conclusion and required design

The existing identity system should remain the single source of authentication. Do not introduce a separate fleet-owner password store or a second auth provider. However, the current schema and flows do not yet support a fleet-owner identity: simply adding `fleet_owner` to the role CHECK would be insufficient and would create a role with no verified onboarding, assignment, or session lifecycle.

Before enabling the fleet portal:

1. Define the legal/business evidence required to onboard a fleet entity and verify the natural-person representative, contact channel, authority to act, and beneficial ownership as appropriate. Keep this policy separate from driver PrDP verification.
2. Add a Company Admin-only invitation/onboarding flow that creates or links a normal Supabase Auth user, then assigns `fleet_owner` only through a narrowly scoped server-side transaction after review. Never accept role or fleet ownership from public signup metadata or browser-supplied profile updates.
3. In that transaction, enforce the role constraint, create the fleet record, bind `owner_user_id` to the verified Auth user, record who approved it and when, and write an immutable audit event. Make retries idempotent and prevent an existing user from being silently rebound to another fleet.
4. Decide whether one user may own multiple fleets and whether an owner may also hold a customer or driver role. If multiple roles are required, use a separate role-membership model rather than repeatedly overwriting the single `user_profiles.role` field.
5. Ensure every fleet endpoint verifies the current Auth user, active account status, fleet-owner entitlement, and ownership of the requested fleet on the server. Do not trust user-editable `user_metadata` or a client-supplied actor ID for authorization. Keep service-role credentials server-side.
6. Add audit and regression tests for unauthorised self-promotion, forged signup metadata, inactive/suspended owner, cross-fleet ID substitution, duplicate invitation/claim, revoked ownership, role downgrade, and a user who also has another platform role.
7. Reconcile the migration source path and exact current migration lineage before proposing a schema change. The live staging migration ledger contains the fleet foundation migration, but the repository file lookup for its historical path was not available in this pass; do not invent a migration filename or replay an unverified migration.

**Release status:** fleet-owner identity onboarding is not ready. Keep fleet portal sign-in, fleet CRUD, contract management, recipient setup, and payout actions unavailable until the role and ownership model is implemented, reviewed, and tested. No live schema change or deployment was made.


### 10.5 Existing Company Admin account provisioning and invitation process

This follow-up traces the Company app's actual authentication UI, its account validation path, the PIN migration, and the deployed admin-facing account functions. This is a source/metadata audit only; no invitation, account, password, PIN, role, or Auth user was created or changed.

#### Company app authentication behaviour

- `source/apps/company/public/auth.js` uses the normal Supabase Auth client with email/password sign-in, session persistence, token refresh, password recovery, and reset. It does not call `auth.admin.createUser`, `inviteUserByEmail`, or any account-invitation endpoint.
- The Company app's signup mode is deliberately blocked: when the form is submitted in signup mode, it throws `Company accounts are created by an administrator.`; the signup control is hidden for the Company app. The same file only exposes public self-registration for the Driver app.
- After password or PIN sign-in, the client calls the deployed `account-me` function. The Company app accepts only `admin` and `dispatcher` roles, then requires `accountStatus === 'active'`. Suspended accounts are rejected by the server; pending accounts are returned by `account-me` but are rejected by the Company client.
- Company PIN setup is a convenience for an already authenticated Company account. The live PIN migration limits Company PIN eligibility to active `admin` or `dispatcher` profiles with confirmed email. PIN setup does not create an account or grant a role.

#### Administrative account creation and role assignment

- The deployed Edge Function inventory and inspected Company/Admin functions did not reveal a supported Company Admin invitation, Auth user creation, role assignment, or role revocation workflow. The inspected `driver-admin` is gated by an already-active `admin` profile and manages driver onboarding; it is not an admin-user manager.
- The signup notification/admin function reads existing customer and driver accounts for review and sends notifications to existing active admin recipients. It does not create Company accounts or promote users.
- The live profile table grants direct profile writes only to `postgres`, `service_role`, and the Supabase Auth service's signup INSERT policy. There is no ordinary authenticated-client profile update policy. The only identified application-level role promotion is the tightly scoped customer-to-driver signup-intent claim; it cannot create an admin or dispatcher.
- Consequently, the Company app proves that Company accounts are administrator-created, but the reviewed repository and deployed functions do not establish *how* the existing admin/dispatcher Auth users were originally provisioned. They may have been created out of band (for example through a controlled Supabase Auth administration process), but that provenance must be confirmed from the authorised account-provisioning records rather than assumed. No account-level audit log or invitation record was found in the inspected flow.

#### Role-scope inconsistency

- The Company login UI and Company PIN migration permit both `admin` and `dispatcher` to enter the Company workspace.
- Several sensitive Company Admin endpoints and database functions require exactly `admin`, while dispatch operations explicitly permit `admin` and `dispatcher`. Some other handlers also test the unsupported `company_admin` alias. This means that successful Company sign-in is not proof that a user is authorised for every Company workspace action. The effective role matrix needs to be documented per capability and enforced server-side.
- The shared fleet app helper `requireCompanyAdmin` currently requires exactly an active `admin` profile. Do not broaden it to `dispatcher` or `company_admin` simply to make fleet pages work.

#### Recommended reuse for fleet-owner onboarding

1. Reuse the same Supabase Auth identity and email-confirmation/session model. Fleet owners should not receive a second password store or a client-side role selector.
2. Add an explicit Company Admin-only invitation workflow as a new, separately reviewed capability. It should create an Auth invitation or a restricted pending account without granting fleet-owner access until the invitation is accepted and the legal/business checks are complete.
3. Make the final owner-role assignment a single server-side transaction/RPC with an explicit, authenticated active-admin actor; verify the invited Auth user, confirmed email, pending state, reviewed evidence, and fleet ownership binding. Write an immutable audit event and enforce idempotency.
4. Keep role creation/revocation separate from the public signup trigger. Never let a user promote themselves by changing signup metadata, user-editable profile fields, or a request body.
5. Define and test the permission matrix for `admin`, `dispatcher`, and `fleet_owner`. Separate operational dispatch privileges from company-wide financial, recipient-bank, contract, and payout controls. Do not inherit the broad SOS dispatcher scope for financial access.
6. Add an auditable process for invitation expiry, resend, cancellation, owner departure, account suspension, fleet ownership transfer, and role revocation. Revoke fleet access server-side immediately when the account is suspended or ownership is removed.
7. Before implementation, identify the documented provisioning method and approval trail for the current two admin accounts, without exposing account email addresses or other personal information in this release document.

**Release conclusion:** the existing Company app is an authenticated, invitation-only workspace, but the invitation/provisioning mechanism itself is not represented in the inspected application code or deployed functions. Treat manual/out-of-band account setup as unverified until its controlled process and audit trail are confirmed. Fleet-owner onboarding should extend the existing Supabase Auth model with a new audited invitation and approval workflow; it must not reuse the driver self-signup claim or grant owner access at initial account creation.


### 10.6 Company Admin capability-level permission matrix

This section compares the Company sign-in role set with deployed Edge Function authorization checks and the live profile role constraint. It is a read-only audit of the current staging snapshot. No account, role, permission, payout, refund, dispatch, SOS incident, or database object was changed.

#### Verified deployed capability checks

| Capability / endpoint | Active role accepted by deployed handler | Observed scope and notes |
|---|---|---|
| Company workspace sign-in (account-me + auth.js) | admin, dispatcher | Both roles can enter the workspace; the client also requires active account status. Workspace entry is not a global permission grant. |
| Dispatch operations (dispatch-operations v88) | admin, dispatcher; assigned driver for driver actions | Admin and dispatcher share dispatch review/assignment powers in the inspected handler: counter-offer decisions, assistance decisions, failed-delivery reassignment and assignment. Drivers are scoped to their own assigned deliveries and perform delivery lifecycle actions. |
| Route planning (dispatch-routes v33) | admin, dispatcher; assigned driver for route execution | Both admin and dispatcher can create/reorder routes. Driver route start/sync is restricted to the authenticated assigned driver. |
| Company overview (company-overview-admin v6) | admin, company_admin | Read-only dashboard handler; company_admin is not allowed by the current profile CHECK constraint. |
| Financial overview (admin-financials v40) | admin only | GET-only financial reporting endpoint; dispatcher is rejected. |
| Driver payout requests/review (driver-payouts v45) | Driver and admin | Driver sees/requests own payout. Admin sees broader payout list and can approve, reject or mark paid through the review RPC. Dispatcher is rejected. Cash reconciliation is checked in the review path. |
| Paystack payout history (paystack-payouts v30) | Driver and admin | Driver query is self-scoped; admin can read the broader history. The deployed endpoint does not provide a general new payout submission path (legacy direct/weekly submission responds 410). |
| Booking refund review (refund-admin v34; paystack-refund-admin v26) | admin only | Refund review and provider-refund initiation/completion are restricted to active admin. Dispatcher is rejected. |
| Customer directory (company-customer-directory v15) | admin, company_admin | Read-only customer directory. The company_admin alias is currently schema-ineligible; dispatcher is rejected. |
| Legal acceptance register (admin-legal-register v19) | admin only | Read-only legal acceptance evidence register; dispatcher is rejected. |
| Marketing consent register (admin-marketing-consent v13) | admin only | Reads consent records and permits authenticated admin export/email actions with audit-event writes. Dispatcher is rejected. |
| Support-agent administration (support-agent-admin v12) | admin, company_admin | Active Company Admin can list/add/remove support agents. It protects the support administrator account from removal/change. Alias is currently schema-ineligible; dispatcher is rejected. |
| SOS operations (sos-operations v24) | admin, company_admin, dispatcher; fleet owners are scoped to owned active fleets | All three recognised role strings receive global incident scope. Fleet owners are limited to their active owned fleet IDs. This is materially broader for dispatcher than the finance/refund/legal handlers. Alias remains schema-ineligible. |
| Driver insurance administration (driver-insurance-admin v30) | admin only | Inspected deployed handler checks active admin before listing/reviewing insurance records. |
| Cash deposit/reconciliation database functions | Authenticated callers can EXECUTE selected SECURITY DEFINER functions | The live ACL exposes create_driver_cash_deposit, reconcile_driver_cash_deposit, record_driver_cash_receipt, and related cash functions to the generic authenticated database role. Their function bodies and caller identity checks must be reviewed individually; an EXECUTE grant alone is not an admin-role boundary. Do not infer Company Admin-only access from function names. |

#### Database permission observations

- The live user_profiles_role_check allows only customer, driver, dispatcher, and admin; the status CHECK allows active, suspended, and pending. Therefore, handler allow-lists that include company_admin are inconsistent with the actual supported role schema.
- Several sensitive RPCs are service-role-only at the database ACL, including review_driver_payout, review_booking_refund, reserve_paystack_driver_payout, and apply_paystack_payout_event. Their Edge Function wrappers perform the user-role check before calling them. Keep service-role credentials server-side and preserve that wrapper boundary.
- Route RPCs such as create_dispatch_route and reorder_dispatch_route are also service-role-only; the route Edge Function performs active-session and admin/dispatcher checks before invoking them.
- Some cash-related SECURITY DEFINER functions have authenticated EXECUTE grants. The database ACL therefore does not itself distinguish driver from dispatcher/admin. Require explicit caller identity, booking ownership/driver assignment, and permitted action checks inside each function, or route privileged actions through a server-only RPC wrapper. Verify this before treating the cash workflow as least-privilege.
- The audit queried function ACL metadata and selected deployed function bodies. It did not exhaustively prove every caller of every SECURITY DEFINER function or every external service-role integration. Treat uninspected callers as unknown, not absent.

#### Recommended target matrix (policy proposal; not current behaviour)

| Capability | Admin | Dispatcher | Fleet owner |
|---|---:|---:|---:|
| Company-wide operational dashboard | Allow | Limited operational view | No |
| View/assign/reassign deliveries and manage routes | Allow | Allow, audited | No; only own-fleet operational view if separately approved |
| Customer directory and personal-data export | Allow, purpose/audit logged | No by default | No |
| Finance overview, cash exposure, reconciliation approval | Allow, dual-control for high-risk actions | No | Own-fleet read-only statements only after owner portal controls exist |
| Driver payout approval / bank-recipient changes | Allow with step-up and audit | No | No |
| Refund approval / provider refund | Allow with reason, idempotency and audit | No | No |
| Tariff and platform-fee changes | Allow with change approval and effective dating | No | No |
| Legal / POPIA / marketing consent evidence export | Allow, purpose-limited and audited | No by default | No |
| Support-agent administration | Allow | No | No |
| SOS incident response | Allow | Allow operational response, but no financial or identity privileges | Own-fleet incidents only |
| Fleet onboarding, ownership transfer, contract and recipient management | Allow with separate approval/audit | No | Own fleet read/update only after verified owner model exists |
| User-role, Company Admin and fleet-owner provisioning/revocation | Dedicated highest-trust admin workflow; ideally two-person approval | No | No |

The target matrix is a recommended least-privilege baseline for review, not a grant of permissions. Any dispatcher exception for customer data, exports, SOS global access, or fleet operations must be explicitly justified, bounded, logged and tested.

#### Release blockers and implementation sequence

1. Normalize the role vocabulary. Decide whether admin is the sole Company Admin role or whether a separate company_admin role is genuinely required. Do not add the alias merely to satisfy current handler allow-lists. If adopted, add it through a reviewed migration, controlled provisioning and a complete permission matrix.
2. Separate dispatch from administration. Keep dispatcher limited to dispatch/route tasks. Remove dispatcher from global SOS scope unless an approved incident-response policy requires it; if retained, make it an explicit operational permission rather than an accidental inheritance of admin powers.
3. Close the cash RPC boundary. Review every authenticated-executable SECURITY DEFINER cash function and prove its actor/driver/booking constraints. Revoke generic authenticated EXECUTE where browser access is not required; route privileged reconciliation and deposit approvals through active-admin wrappers.
4. Protect high-risk actions. Require reason codes, immutable actor/time audit, idempotency, and step-up or two-person approval for payout, refund, bank-recipient, tariff, role, and fleet-ownership changes. Read-only views must not imply approval rights.
5. Make the UI follow the backend matrix. Hide or disable controls that a role cannot use, but treat the server-side handler/RPC as the authoritative enforcement. Add role-by-action integration tests for both allowed and denied roles.
6. Audit data minimisation. Customer directory, legal, marketing and finance views should expose only fields required for the task; exports need purpose, actor, scope and event history. Dispatcher access should not inherit company-wide personal-data exports.
7. Complete a source/caller inventory. Trace every authenticated-executable cash function, SECURITY DEFINER function, service-role caller, and admin route before declaring the Company Admin permission model complete.

**Release conclusion:** the current Company workspace has a mixed role model: dispatch is shared by admin/dispatcher, while financial, refund, legal, marketing, insurance and payout approvals are generally admin-only. Several handlers accept the schema-invalid company_admin alias, and SOS grants dispatcher global incident scope. These inconsistencies must be resolved before fleet-owner access or broader Company Admin delegation is enabled. No live permission, schema, account or deployment change was made.


### 10.7 Authenticated cash RPC, RLS and application-caller audit

Read-only review of live database function definitions, EXECUTE ACLs, table grants/RLS policies, triggers, and deployed Edge Function `driver-cash-operations` v23 (source digest `d1fb452a4383a49180602f331025739f81e07635ad7667e9d412a1249948f292`). No RPC was invoked and no cash record was read at row level or changed.

#### Function-by-function authorization

| Database function | EXECUTE ACL | Internal authorization and invariant |
|---|---|---|
| `record_driver_cash_receipt(waybill, amount, signed_name, signature_object)` | authenticated, service_role, postgres | Derives actor from `auth.uid()`; requires active approved driver, signature object owned by that driver in the dedicated storage bucket, locks driver and booking, requires the assigned driver, cash payment, accepted booking and recorded pickup arrival, exact confirmed booking total, and unpaid booking. Writes receipt + positive cash-clearing ledger entry and marks booking paid in one transaction. |
| `create_driver_cash_deposit(amount, channel)` | authenticated, service_role, postgres | Derives actor from `auth.uid()`; active approved driver only; channel allow-list; per-driver advisory lock; rejects another awaiting/proof-submitted deposit; requires positive amount no greater than outstanding cash liability. |
| `submit_driver_cash_deposit_proof(deposit_id, proof_object, note)` | authenticated, service_role, postgres | Derives actor from `auth.uid()`; active approved driver; verifies proof object belongs to that driver in the dedicated bucket; updates only that driver's own awaiting-deposit record. |
| `reconcile_driver_cash_deposit(id, action, bank_reference, reason)` | authenticated, service_role, postgres | Derives actor from `auth.uid()`; requires active `admin` (not dispatcher); locks deposit then driver; only proof-submitted records; rejection requires a reason; reconciliation requires bank-statement reference and deposit amount not greater than outstanding liability; writes status and negative clearing-ledger event transactionally. |
| `get_driver_cash_held_balance()` | authenticated, service_role, postgres | Uses `auth.uid()`; active approved driver only; returns only that driver's ledger balance. |
| `get_admin_driver_cash_balances()` | authenticated, service_role, postgres | Explicitly requires active `admin`; returns non-zero aggregate balances across drivers. Dispatcher is rejected. |
| `enqueue_reconciled_cash_delivery_payouts()` | trigger execution; service_role/postgres ACL | Trigger-only producer: after a cash-deposit-reconciled ledger event, serializes on driver, checks total cash-clearing balance is exactly zero, then queues eligible delivered/paid/unrefunded cash bookings with verified recipient PIN. Uses waybill conflict protection. |
| `emit_admin_cash_deposit_event()` | trigger execution; service_role/postgres ACL | Trigger-only event producer for deposit proof/reconcile/reject/expire state changes; event key is unique/idempotent. |
| `guard_driver_payout_cash_liability()` | trigger function | Enforces positive outstanding cash exposure before payout request insert/approval/manual paid transition, with a narrow verified Paystack-success/reversal exception. Trigger function is not an application RPC. |

The three driver RPCs that mutate receipt/deposit state and the two balance RPCs have generic `authenticated` EXECUTE grants, but their bodies derive the actor from `auth.uid()` and perform role/status/ownership checks. The active-admin reconciliation and aggregate-balance checks are inside the database functions as well as the Edge Function. This is materially safer than relying only on a client-side role check.

#### Deployed application boundary

- `driver-cash-operations` v23 validates the bearer token with Supabase Auth, then reads the caller's active profile using a server-side service client. It permits only `driver` or `admin`.
- Driver GET is scoped by RLS and explicit `driver_user_id = auth.uid()`; Driver POST exposes only receipt, deposit creation and proof submission actions.
- Admin GET uses the service client for bounded reconciliation queues (up to 200 deposits and 100 receipts) only after the active-admin profile check, and calls `get_admin_driver_cash_balances()` using the caller's JWT. Admin POST exposes only deposit reconcile/reject and the database function independently requires active admin.
- Dispatcher has no cash-reconciliation role in this handler. The Company Admin permission boundary is `admin`, consistent with the database function checks.
- Repository code-search did not return indexed direct RPC caller matches. The deployed Edge Function is the confirmed application caller for the inspected flow; absence of other callers is not proven. Any other service-role caller must preserve the same actor/action boundary.

#### Table access and RLS

- `driver_cash_clearing_ledger`, `driver_cash_deposits`, and `driver_cash_receipts` have RLS enabled and authenticated SELECT policies restricted to `driver_user_id = auth.uid()`.
- Authenticated table grants on those three tables are SELECT only; no authenticated INSERT/UPDATE/DELETE grant was found. Driver writes therefore pass through the checked RPCs rather than direct table mutation.
- `driver_delivery_payout_queue` and `driver_earnings_ledger` have RLS enabled with no ordinary authenticated policies in the live policy catalogue. The queue is not directly exposed to ordinary authenticated table access.
- The cash RPCs are SECURITY DEFINER with an empty search_path and schema-qualified object references in the inspected definitions. Continue to preserve this pattern and never expose the service-role key to app clients.

#### Settlement and payout-release observations

- The cash receipt marks the booking paid at pickup but does not itself credit driver earnings because the settlement trigger requires delivered status. On delivery, more than one legacy/current booking trigger invokes `settle_driver_delivery_earning(waybill)`. The settlement function locks the booking and exits if the canonical driver/fleet earning event already exists, so repeated trigger invocation is guarded by the ledger idempotency check. This is currently redundant trigger wiring; consolidate only through a separately tested migration after confirming historical trigger ownership.
- The reconciliation trigger queues cash-delivery earnings only when the driver's entire clearing-ledger balance equals zero; a partial deposit does not release the queue. Queue insertion is `ON CONFLICT (waybill) DO NOTHING`. This is a queue-release rule, not proof that the later payout worker has safely reserved or paid the funds.
- The inspected cash RPC path is actor-bound and fail-closed for the stated checks. This does not close previously recorded payout-worker/provider-unknown risks, the separate fleet payout lifecycle gaps, or prove all external service-role callers.

#### Remaining verification / beta gates

1. Add automated database tests for each RPC with no JWT, customer, unapproved driver, suspended driver, another driver's waybill/deposit/proof, dispatcher, inactive admin, partial deposit, duplicate receipt, stale deposit, and concurrent receipt/deposit/reconciliation attempts.
2. Test RLS from real authenticated Customer, Driver, Dispatcher and Admin JWTs; verify no direct table write is possible and no driver can read another driver's rows.
3. Verify storage bucket policies for both cash receipt signatures and deposit proofs (owner-bound upload, no public listing/read, constrained MIME/size, retention and deletion policy).
4. Inventory all service-role callers, scheduled jobs and database triggers that can mutate cash tables or payout queues; service-role bypasses RLS and must be treated as a separate privileged trust boundary.
5. Keep payout queue consumption blocked until reservation, duplicate-submit prevention, provider-unknown recovery, webhook idempotency, reversal restoration and cash exposure reconciliation pass the existing payout gates.
6. Review and consolidate the redundant booking settlement triggers in a separate change with before/after trigger inventory and idempotency/concurrency tests. Do not remove triggers ad hoc.
7. No live mutation is recommended from this audit alone. Current evidence supports the narrow cash RPC role/ownership checks, but does not constitute end-to-end payout certification.

**Release conclusion:** the deployed cash RPCs and `driver-cash-operations` v23 enforce active-driver ownership and active-admin reconciliation at both the application and database layers. RLS limits driver reads to their own cash rows and direct authenticated table writes were not granted. This resolves the earlier concern that a generic authenticated EXECUTE grant automatically implied broad cash access: the inspected function bodies provide additional authorization. Remaining blockers are full JWT/RLS adversarial tests, storage-policy verification, exhaustive service-role caller inventory, redundant settlement-trigger cleanup, and the separate payout-worker/provider-unknown and fleet payout controls. No live data, schema, function, role, or deployment was changed.


### 10.8 Cash evidence storage policy and privacy boundary

Read-only inspection of the two live Supabase Storage buckets and `storage.objects` RLS policies. No object contents, customer signatures, proof documents, or personal records were downloaded or changed.

| Bucket | Public | Upload limit | Allowed MIME types | Driver access | Admin access |
|---|---:|---:|---|---|---|
| `driver-cash-receipts` | No | 5 MiB | JPEG, PNG, WebP | Authenticated upload/read restricted to first path folder = own auth UID | Authenticated SELECT policy requires active `admin` and authenticated-object access |
| `driver-cash-deposit-proofs` | No | 10 MiB | JPEG, PNG, WebP, PDF | Authenticated upload/read restricted to first path folder = own auth UID | Authenticated SELECT policy requires active `admin` and authenticated-object access |

- Both buckets are private. The inspected policies provide authenticated INSERT and SELECT only; no authenticated UPDATE or DELETE policy was found for these two buckets.
- Both admin-read policies require a matching `user_profiles` row with `role='admin'` and `account_status='active'`. Dispatcher is not included.
- The corresponding RPCs additionally verify that the submitted object path begins with the authenticated driver's UID and that the exact object exists in the expected bucket with that driver's `owner_id`.
- The Driver cash receipt endpoint returns the receipt signature object key only to the owning driver; the Company Admin reconciliation endpoint retrieves deposit proof/receipt metadata after an active-admin profile check. Storage policy separately gates actual object reads.
- Bucket-level MIME allow-lists and size limits are present. The policies reviewed do not establish a retention schedule, lifecycle deletion, malware scanning, image/PDF content validation, or a requirement that the object be immutable after upload. These need explicit operational/privacy decisions.
- The folder-prefix policies enforce UID namespace isolation but do not by themselves prove the uploader is an active approved driver. The RPC enforces active approved-driver status when the object is attached to a cash receipt/deposit. Keep the bucket private and do not treat an uploaded but unattached object as valid financial evidence.

#### Remaining evidence-handling gates

1. Define and document retention periods for signature images and bank-deposit proof, including lawful purpose, access logging, deletion/hold rules and POPIA data-subject request handling.
2. Add content validation/malware scanning and reject mismatched file signatures (not just browser MIME labels); keep the existing bucket size/MIME caps.
3. Confirm the Company Admin UI uses authenticated storage reads or short-lived signed URLs and never makes either bucket public.
4. Test storage access with owner driver, another driver, dispatcher, active admin, suspended admin and anonymous sessions; test path traversal/UID-prefix spoofing and object replacement attempts.
5. Consider whether active admin read access should be narrower (e.g. only assigned finance/reconciliation administrators) and audit every proof/signature retrieval.
6. Keep evidence object keys out of public tracking, customer-facing APIs, logs, notifications and analytics payloads.

**Release conclusion:** cash evidence is stored in two private buckets with explicit size/MIME limits, owner-folder upload/read rules, and active-admin read policies. This is a sound baseline, but it is not full privacy certification until retention, malware/content validation, read-access logging and real-session adversarial storage tests are complete. No storage policy, bucket setting, object, or user record was changed.

### 10.9 Cash delivery payout queue consumer and automatic worker audit (2026-12-30)

Read-only inspection of the live driver_delivery_payout_queue triggers, claim/signature RPCs, queue columns, and deployed Edge Function driver-delivery-payout-worker v14. No RPC was invoked, no queue row or payout request was read at row level or changed, and no Paystack endpoint was called.

#### Queue production and invocation

- enqueue_reconciled_cash_delivery_payouts() is a trigger-only producer. After a reconciled cash-deposit ledger event, it takes the driver advisory transaction lock, requires the driver's total cash-clearing ledger sum to equal zero, and inserts eligible delivered, paid, unrefunded cash waybills with verified recipient PIN. ON CONFLICT (waybill) DO NOTHING prevents duplicate queue rows.
- driver_delivery_payout_queue has two live triggers: admin_driver_payout_event (admin event on insert/status change) and driver_delivery_payout_worker_hook (worker invocation on insert/status change).
- invoke_driver_delivery_payout_worker() only sends a worker request for rows whose new status is queued. It reads the HMAC and publishable API key from Vault, marks the row held if either is unavailable, signs driver ID + queue ID, and calls the worker through net.http_post with a 5-second request timeout. The trigger function does not inspect or persist the HTTP response. No matching pg_cron job was found; invocation is trigger-driven, not cron-driven.
- The live worker is ACTIVE at version 14 (not v13 as stated in the earlier baseline paragraph; the deployed version has since advanced). JWT verification is disabled at the platform layer, but the handler requires a valid internal HMAC checked by the database signature RPC before it proceeds. It requires a Paystack test secret key and refuses a non-test key.

#### Claim transaction and reservation

- claim_driver_delivery_payout_batch(driver_id, trigger_queue_id) takes a per-driver advisory transaction lock, validates that the triggering queue row belongs to that driver and is queued, and checks active driver role, approved driver onboarding/profile, current approved PrDP, cash-clearing balance, open payout request, encrypted/validated bank details, and continued booking/payment/delivery/earning eligibility.
- It then locks all currently queued, unassigned rows for that driver with FOR UPDATE SKIP LOCKED, sums them, enforces a R10.00 minimum, creates an auto-approved driver_payout_requests row, inserts a negative payout_reserved earnings-ledger event, and links those queue rows to the request with status initiating. This is a meaningful atomic batch-claim/reservation boundary and serializes competing worker invocations for the same driver.
- The claim checks the cash-clearing ledger sum is not positive, rather than requiring a separately reconciled, fully allocated exposure model. This remains weaker than the canonical exposure invariant in sections 1–2; negative/inconsistent balances and missing provenance must not be treated as proof of zero cash due.
- The queue table includes status, hold reason, payout request ID, transfer reference/code, attempt count and failure message, but the inspected schema has no explicit provider_unknown or manual_review queue state. The claim function also only selects queued rows; failed/held/initiating rows are not automatically recovered by this claim path.

#### Paystack submission and ambiguous outcomes

- Worker v14 loads the approved auto-delivery payout request, decrypts the stored bank account, resolves the bank and account name through Paystack, and creates a transfer recipient before inserting a local payout transfer record.
- It uses a deterministic transfer reference derived from the payout request ID and attempt suffix _1, then submits the transfer. However, no pre-submit lookup of that reference is performed in this worker. Recipient creation occurs before the local transfer record is inserted; a retry can create another recipient.
- The worker treats any thrown error or unsuccessful response in its encompassing catch path as a failure. The catch path marks an existing local transfer record failed (if one was inserted) and marks queue rows for the payout request failed. A timeout, connection reset, malformed response, or lost acknowledgement after Paystack accepted the transfer can therefore be recorded as failed even though the provider may have initiated the transfer.
- If Paystack accepts the transfer but the subsequent local transfer-record update or queue update fails, the catch path can also mark local records failed despite a transfer having been accepted. The stable reference is useful for later reconciliation, but the worker does not itself query that reference before retrying.
- The catch path does not restore the payout_reserved earnings-ledger event, mark the payout request definitively failed, or create a durable provider-unknown/manual-review state. The reserved earnings can therefore remain deducted while the queue is failed. This needs a designed, atomic failure/reversal path; do not simply delete or rewrite the reservation.
- A Paystack recipient creation or bank-resolution failure before transfer submission is different from a transfer-submission timeout. The worker currently funnels both through the same failed queue outcome; remediation should classify pre-submit definitive failures separately from ambiguous post-submit outcomes.
- The database trigger's 5-second net.http_post timeout is shorter than the worker's individual Paystack request timeout of 15 seconds. The trigger does not consume the response, so the database-side request timeout/response lifecycle is not an end-to-end success signal. Add durable worker execution status, bounded retries, and operational monitoring rather than relying on the trigger call return.
- The worker uses a fixed transfer attempt suffix _1; do not increment the suffix or submit a new transfer after an ambiguous result until the existing reference is verified with Paystack and reconciled against webhook/provider status.

#### Beta blockers and required tests

1. Add a durable provider-outcome state and recovery RPC/worker that verifies the same persisted reference before any resubmission; distinguish pre-submit failures from ambiguous post-submit outcomes.
2. Make transfer-intent/reference persistence precede provider submission, with a uniqueness constraint covering provider + reference and a durable idempotency key. Verify how Paystack handles duplicate references before relying on provider-side deduplication.
3. Make payout reservation, queue claim, payout-request state and any definitive reservation release/reversal one atomic database lifecycle. A failed queue must not leave a silently stranded reserved earning.
4. Add explicit recovery for failed/held rows, with admin review and auditable requeue rules. Never make a generic retry button blindly submit a second transfer.
5. Add fault-injection tests for: worker not reachable; Vault secret missing; HMAC invalid; duplicate trigger delivery; two simultaneous triggers for one driver; trigger timeout; bank resolution failure; recipient creation success/local insert failure; transfer accepted/response lost; transfer accepted/local update failure; webhook before worker acknowledgement; duplicate webhook; reversal; and recovery after reserved earnings remain held.
6. Test that every queue row in a batch is linked exactly once, the request total equals the sum of its queue items, each source earning has one reservation across all payout paths, and all queue/request/transfer/ledger states reconcile after each injected failure.
7. Inspect the exact provider webhook path for this worker's transfer references and prove it performs an atomic, monotonic update of transfer record, queue rows, payout request and reservation ledger. The current review does not certify that end-to-end callback lifecycle.
8. Verify the full deployed function version and source digest against the release candidate before rollout; version 14 is the current staging evidence in this review.

**Release conclusion:** the queue has a real trigger-driven worker and a useful per-driver atomic claim/reservation transaction, but the deployed worker's catch path collapses ambiguous transfer outcomes into failed, does not restore/reconcile the reservation, and does not verify the stable reference before retry. The cash delivery automatic payout path remains a beta no-go until durable provider-unknown recovery, reservation reconciliation and webhook lifecycle tests are implemented. No provider request, money movement, database write, function deployment or schema change was performed.


### 10.10 Paystack webhook reconciliation for automatic delivery payouts (2026-12-30)

Read-only review of deployed paystack-webhook v46 (source SHA e3a86fbe70abc3e00115ddc2991f6bbdbba11d75b1c261b4539faea873da3ba3), automatic delivery worker v14 (source SHA 3cdd325a1bcea1cf8ceda54e2bb531298069eabe7c48fa4ecbe09d753fb4b18e), live apply_paystack_payout_event() definition, and payout queue/transfer indexes. No webhook was replayed, no provider verification request was made, and no database row was changed.

#### Webhook authentication and record matching

- paystack-webhook v46 validates the Paystack x-paystack-signature HMAC-SHA512 against the raw request body before parsing or processing events. The endpoint has platform JWT verification disabled, so the HMAC check is the effective provider-authentication boundary.
- For transfer.success, transfer.failed and transfer.reversed, the handler looks up paystack_driver_payout_records by the exact provider reference. The table has a unique reference index and a unique (payout_request_id, attempt_number) index; this prevents duplicate local transfer references/attempt numbers.
- The automatic worker persists a stable reference and a local transfer record before calling Paystack, which is a useful correlation foundation. The webhook branch does not independently compare event amount or currency with the stored amount_cents/currency, nor does it verify the transfer with Paystack before changing the local transfer state. The signed event proves origin/integrity, but the handler should still validate reference, amount, currency, transfer code and expected request/recipient linkage before applying a financial transition.
- The webhook has no provider event ID/payload-digest insert or unique event ledger in this path. Repeated events are partly guarded by current status and idempotent reservation keys, but there is no durable event-level deduplication/quarantine record.

#### Non-atomic state updates and late-event inconsistencies

For an automatic delivery transfer record, the webhook performs separate REST updates to the transfer record, driver_payout_requests, and driver_delivery_payout_queue. These are not one PostgreSQL transaction/RPC. A later failure can leave a partially updated financial lifecycle; retrying the webhook may or may not repair the exact partial state.

- On transfer.success, the handler first marks the transfer record success, then marks the payout request paid, then updates queue rows to paid only when their current status is initiating or pending.
- The worker v14 catch path marks queue rows failed and marks an existing transfer record failed for caught errors, including errors after a transfer may already have been accepted by Paystack. If a later transfer.success webhook arrives, the handler can mark the transfer record success and the payout request paid, but its queue update excludes rows already marked failed. The resulting state can be transfer=success, request=paid, queue=failed.
- On transfer.failed, the handler marks the transfer record failed and queue rows failed (only from initiating/pending), while intentionally retaining the payout reservation. This is safer than releasing earnings on an uncertain failure, but the queue has no explicit provider_unknown/manual_review state and the failure is not distinguished as definitive versus ambiguous.
- On transfer.reversed, the handler marks the transfer record reversed and attempts to mark queue rows reversed only from initiating/pending. A queue row already marked paid by an earlier success callback is therefore not changed to reversed. The handler can nevertheless reopen a paid payout request to approved and clear its paid_at/admin_reference fields. This can leave transfer=reversed, request=approved, queue=paid.
- The reversal branch keeps the payout amount reserved, which avoids immediately returning potentially disputed earnings to the available balance. However, the reopened request/queue state is not reconciled atomically and needs a deliberate reversal ledger/state transition and admin review workflow.
- Status checks are not a complete monotonic state machine. The handler ignores failed events after a success, and it prevents a later success after a finalized reversal, but it permits a success after a failed state and permits reversal after success. Those transitions may be legitimate provider corrections, but they must be applied as explicit, audited transitions that reconcile all related records together.
- The queue status predicates are the critical late-event gap: success/failure/reversal updates only target initiating/pending rows, while worker failure can already have changed rows to failed and success can already have changed them to paid. The webhook does not reconcile every row by reference/request across all valid predecessor states.

#### Scope distinction: legacy and fleet payout paths

- If no paystack_driver_payout_records row matches, the handler calls apply_paystack_payout_event() for the legacy driver_payouts table. That RPC locks the legacy payout row and inserts a positive payout_reversal ledger event on failed status, but it accepts only success/failed and does not implement the automatic delivery queue/request lifecycle or a reversed state.
- If the legacy RPC reports no match, the handler falls back to fleet_payout_transfers and updates that row directly. The current fleet branch maps transfer.reversed to failed, rather than reversed, and does not update a fleet payout settlement ledger or perform an atomic fleet lifecycle transition. Fleet payout callback handling remains separately blocked as documented in section 10.
- Do not treat successful legacy payout RPC behavior as proof that automatic delivery or fleet payout callbacks are safe; they are separate record families and state machines.

#### Required remediation and tests

1. Replace the automatic delivery transfer webhook's sequence of REST updates with one SECURITY DEFINER, service-role-only database RPC that locks the transfer record, payout request and all linked queue rows in a documented order and commits the entire transition atomically.
2. Validate the signed event's reference, amount in cents, ZAR currency, transfer code and local request/recipient association against the persisted transfer intent. Where provider event fields are incomplete, verify the exact transfer reference through Paystack before changing a financial state.
3. Persist provider event identity and payload digest under a unique constraint. Exact duplicate events must return the prior result; reused event IDs with changed payloads must be quarantined.
4. Define explicit allowed transitions for initiating, pending, provider_unknown, succeeded, failed_definitive, reversed and manual_review. Late success after local timeout/failure must reconcile the queue and request as well as the transfer; reversal after success must update all three and create an immutable compensating event.
5. Ensure queue rows are reconciled by payout_request_id/reference across every valid predecessor state, with an audit trail. A stale queue status must never conceal a successful or reversed provider transfer.
6. Make reservation handling atomic with the transition. Keep funds reserved during unknown/failure/reversal review; release only after an independently verified definitive failure and an approved, idempotent compensating ledger event.
7. Add PostgreSQL integration tests for success-before-worker-acknowledgement, webhook-before-local-worker-update, failure-then-late-success, success-then-reversal, duplicate success, duplicate reversal, stale failure after success, conflicting event IDs, mismatched amount/currency/reference, partial DB update fault injection, and concurrent worker/webhook delivery.
8. Include queue, payout request, transfer record, reservation ledger and provider event ledger in a single reconciliation report and alert on any impossible combination.

**Release conclusion:** Paystack webhook signature validation and unique transfer references provide a sound starting point, but the automatic delivery webhook is not atomic and does not validate event amount/currency against the stored transfer. More importantly, late success after the worker marks a queue failed can produce a paid request and successful transfer while the queue remains failed; reversal after success can reopen the request while the queue remains paid. The automatic cash/delivery payout path remains a beta no-go until a single atomic, idempotent, amount-validated state transition and PostgreSQL race/fault tests are in place. No webhook, provider, payout, database, or deployment action was performed.


### 10.11 Admin payout approval/rejection, reservation release and transfer-start race (2026-12-30)

Read-only review of deployed `driver-payouts` v45, `paystack-driver-payout` v31, `paystack-payouts` v30, live `review_driver_payout(uuid,uuid,text,text)`, its ACL, and payout ledger/transfer constraints. No payout was approved, rejected, marked paid, submitted, verified with Paystack, or changed in the database.

#### Company Admin review guard and database boundary

- `driver-payouts` v45 accepts only an active admin for review actions. Before `reject` or manual `paid`, it reads the latest `paystack_driver_payout_records` row and returns HTTP 409 only when that row is `initiating`, `pending`, or `success`. This is a useful UI/API safeguard, but it is an Edge Function pre-read separate from the subsequent database RPC.
- The guard does not block latest transfer status `failed` or `reversed`. A rejection can therefore proceed for either state; the manual-paid action can also proceed when the latest transfer is failed or reversed, provided the request remains approved and an admin reference is supplied.
- Live `review_driver_payout` locks the payout request row and checks its request status. On rejection it changes the request to rejected and inserts one positive `payout_released` ledger event keyed `payout-release:<request UUID>`, using `ON CONFLICT(event_key) DO NOTHING`. This is idempotent for repeated release attempts, but the function does not inspect or lock the Paystack transfer record, does not check its provider outcome, and does not condition release on a definitive provider failure.
- The live RPC is not SECURITY DEFINER; its EXECUTE ACL is only `postgres` and `service_role`. The Edge Function invokes it with the service-role client. This prevents ordinary authenticated clients from calling it directly, but any service-role caller can bypass the Edge Function's transfer-status pre-read unless it implements the same guard itself.
- The request-row lock serializes review RPC calls against each other. It does not serialize the Edge Function's preceding transfer-history read with transfer creation/submission, because the transfer-start path does not acquire that same request-row lock in a database transaction with the review operation.

#### Failed and reversed statuses are not safe release signals

- `paystack-driver-payout` v31 inserts a local transfer record with status `initiating` before the Paystack transfer POST. If the Paystack HTTP response is unsuccessful, it marks the record `failed` and returns an error. The code does not establish that every unsuccessful HTTP/API response proves Paystack did not accept or begin processing the transfer. The verification action only queries records in `initiating` or `pending`; a record already marked `failed` is returned as already final and cannot be reconciled through that action.
- A thrown network/timeout error in the transfer submission path is also not converted into a durable `provider_unknown` state by a dedicated recovery path. The record can remain `initiating` if the exception escapes after provider submission, or other post-submit local failures can leave a partially reconciled state. These are not definitive-failure proofs.
- The verification action does verify the same reference, exact amount and ZAR currency before synthesizing a signed internal webhook event for the provider's verified terminal status. But it refuses to query a record already labelled failed/reversed, which removes the recovery route precisely when the local status may be least trustworthy.
- The transfer table permits `initiating`, `pending`, `success`, `failed`, and `reversed`; it has unique reference and unique (payout_request_id, attempt_number) constraints. It has no `provider_unknown` or `manual_review` state. The earnings ledger has a unique event key and non-zero amount constraint, but no database constraint tying a payout release to a definitive provider outcome.
- Consequently, a failed/reversed local record can pass the Edge Function rejection guard and cause the request's reserved amount to be credited back while a provider transfer may still exist, may later succeed, or may have been reversed after an earlier success. The existing webhook inconsistencies in section 10.10 make this more than a theoretical status-label concern.

#### Transfer-start versus rejection race

The current operations are not one serialized transaction:

1. The payout worker reads an approved request and the latest transfer history.
2. Separately, the Admin review endpoint reads transfer history and sees no active transfer (or a previously failed/reversed record).
3. The Admin RPC locks the request, marks it rejected, and releases the reservation.
4. The worker, which already passed its approved-request read, may insert an `initiating` transfer record and submit the transfer after the rejection transaction has committed.

The inverse ordering is also possible: transfer submission can begin after the Admin pre-read but before the rejection RPC. Because the RPC itself does not inspect/lock transfer intent, the request-row lock alone does not close this race. A rejected request and a live provider transfer can therefore coexist. A subsequent success callback could then mark a rejected request paid or otherwise create a conflicting request/ledger state, depending on the webhook path and current predicates.

#### Other payout writer observations

- `paystack-payouts` v30 returns HTTP 410 for new legacy direct/weekly payout submissions, retaining only history reads. This reduces one exposed route but does not remove legacy database objects or service-role RPCs from the inventory.
- Live `reserve_paystack_driver_payout` remains SECURITY DEFINER with EXECUTE restricted to postgres/service_role, and the earlier audit found no current repository caller. Its caller inventory is still not complete for external/service-role integrations.
- `review_driver_payout` manual `paid` action changes request status and payment reference but does not insert a new payout reservation/release event. The amount was already reserved when the request was created. It must not be treated as proof that a Paystack transfer was reconciled; it is an admin-recorded bank-payment assertion.
- The live staging payout tables returned no row-level status distribution in the read-only query; the ledger event-type query returned one `earning` row and no observed payout reservation/release rows. This is only the current staging data snapshot, not a substitute for lifecycle tests or a production inventory.

#### Required remediation and PostgreSQL tests

1. Move approve/reject/manual-paid/transfer-start eligibility into database transactions that lock the same payout request and transfer-intent key in one documented order. The transfer intent must be durably created under that lock before any provider request can begin.
2. Make rejection impossible once any transfer intent exists in `initiating`, `pending`, `provider_unknown`, `success`, or `reversed`. Permit reservation release only after a provider-verified definitive failure, no possible outstanding transfer, and a single atomic compensating ledger event.
3. Do not treat HTTP non-success, timeout, connection reset, malformed response, local persistence failure, `failed`, or `reversed` labels as sufficient proof for release. Keep the reservation held and route unresolved outcomes to `provider_unknown` / `manual_review`.
4. Let the same-reference verification/reconciliation path inspect ambiguous local `failed` and `reversed` records; do not return early as already-final until provider state and linked request/queue/ledger state have been reconciled.
5. Add database-level transition guards or one service-role-only RPC so a direct service-role caller cannot reject/release a request while a transfer intent exists. Inventory every service-role caller and remove/deny obsolete RPC entry points where safe.
6. Add immutable release provenance linking the release event to the provider verification evidence, transfer reference, exact amount/currency, reviewer and decision. A unique event key remains necessary but is not sufficient proof.
7. Add PostgreSQL concurrency/fault tests for: worker reads approved then Admin rejects; Admin reads no transfer while worker creates intent; transfer submission accepted but HTTP response lost; provider returns unsuccessful/ambiguous response; late success after local failed; rejection racing webhook success; reversal followed by attempted rejection; direct service-role RPC invocation; duplicate rejection; manual-paid while a transfer is unknown; and release-event replay.
8. Assert after every test that request status, every transfer attempt, payout queue, reservation/release ledger, and provider outcome agree. No rejected request may have an active/unknown provider transfer, and no released earning may later be paid without a separately recorded compensating debit/reconciliation.

**Release conclusion:** the current API guard is helpful but insufficient. It allows rejection after local `failed` or `reversed`, and its pre-read is not atomic with transfer creation or the database review RPC. The review RPC itself does not inspect transfer state; service-role callers can invoke it without the Edge Function guard. The Paystack submission path also makes some failed records ineligible for same-reference verification. Manual payout approval/rejection and automatic Paystack transfer initiation therefore remain a beta no-go until one atomic database lifecycle serializes intent, review, provider outcome, and reservation release. No database write, provider call, payout action, deployment, or merge was performed.


### 10.12 Legacy payout entry points, database RPC ACLs and service-role writer inventory (2026-12-30)

Read-only inventory of the live Edge Function catalogue, deployed legacy `paystack-payouts` v30, current `driver-payouts` v45 / `paystack-driver-payout` v31 / automatic worker v14 / `paystack-webhook` v46, relevant public database functions, table grants and payout triggers. No RPC was invoked and no table or provider state was changed.

#### Legacy HTTP/API entry points

- Deployed `paystack-payouts` v30 allows authenticated active drivers/admins to read legacy `driver_payouts` history. Every POST returns HTTP 410 `legacy_direct_payout_disabled`; the source explicitly routes new withdrawals through the driver request + Company Admin approval + current Paystack transfer flow. It does not submit a new transfer in the inspected deployed version.
- The current `driver-payouts` v45 is the only identified active Company Admin request-review Edge Function. The current `paystack-driver-payout` v31 is the identified manual Paystack submission/verification function. The automatic delivery path is the separate `driver-delivery-payout-worker` v14.
- The deployed `paystack-webhook` v46 still contains two materially different legacy/current payout reconciliation branches: the current `paystack_driver_payout_records` path and the legacy `driver_payouts` path through `apply_paystack_payout_event`. The legacy table is therefore not inert history: provider callbacks can still mutate its rows and add earnings-ledger reversal events.
- The database still contains `request_driver_payout`, `request_driver_payout_secure`, and `reserve_paystack_driver_payout`. The first is non-SECURITY-DEFINER; the latter two are SECURITY DEFINER. All three have EXECUTE granted only to postgres/service_role in the inspected ACL. No current deployed Edge Function caller was identified for these legacy RPCs in the inspected source set. This is not proof that no external service-role integration, scheduled job, unpublished function or operator script can call them.
- `apply_paystack_payout_event` remains SECURITY DEFINER and EXECUTE is postgres/service_role only. It locks a legacy `driver_payouts` row by reference, accepts only success/failed, treats an already success/failed row as complete, and on failed inserts one positive `payout_reversal` ledger event keyed by reference. It does not validate the webhook amount/currency, and its terminal-state short circuit prevents a later event from correcting a previously stored legacy terminal status.
- `reserve_paystack_driver_payout` remains SECURITY DEFINER/service-role-only and writes the legacy `driver_payouts` table plus a negative `payout_reserved` ledger event. It checks approved active driver/recipient and available earnings under a per-driver advisory lock, but it does not use the current request/transfer intent lifecycle or the current cash-liability guard. Its old caller inventory remains unproven.

#### Database table grants and triggers

- The inspected payout tables `driver_payout_requests`, `paystack_driver_payout_records`, `driver_earnings_ledger`, `driver_delivery_payout_queue`, and legacy `driver_payouts` grant table-level DML to `service_role` and postgres. No ordinary authenticated/anon table grants appeared in the inspected role-table-grant result. This reduces direct client write exposure but leaves service-role writes powerful by design; service-role code must be inventoried and narrowed.
- The `driver_payout_requests` trigger `guard_driver_payout_cash_liability` fires BEFORE INSERT/UPDATE. It takes a per-driver advisory transaction lock and rejects request creation/approval/manual-paid state while the driver's cash clearing balance is positive, with narrow Paystack-success and reversal-reopen exceptions. It is a cash-liability guard, not a transfer lifecycle lock: it does not prevent rejection/release when an unresolved transfer exists and does not serialize the Paystack intent with review.
- The `driver_earnings_ledger` trigger `enqueue_verified_paystack_delivery_payout` only reacts to the canonical paid-delivery earning key; it verifies delivered/unrefunded booking, complete ZAR Paystack payment, and recipient PIN proof, then inserts a unique queue row. This is a producer/eligibility trigger, not a manual payout or reservation-release route.
- The queue has its admin-event and worker-invocation triggers. The worker hook can start the automatic payout workflow on a queued transition, so queue state transitions and webhook updates are also provider-lifecycle writers, not merely reporting changes.
- The cash guard trigger function has broad/default EXECUTE ACL entries in the catalogue, as is common for trigger functions. It is a trigger-returning function and is not a substitute for a separately callable review/transfer API. Keep it attached to the table and test the trigger itself; do not infer that its EXECUTE ACL authorizes direct table writes (the table grants are separate).

#### Inventory limits and required closure

- The source inventory covers the active deployed payout-related Edge Functions and the database functions whose definitions reference the payout request/transfer/ledger objects. GitHub code search did not return indexed matches for these identifiers, so this review relies on deployed function source and live database definitions rather than claiming exhaustive repository-wide code search.
- Supabase service-role table grants permit direct insert/update/delete on payout records, request rows, queue rows and earnings ledger. A database-only audit cannot identify every external system holding the service-role key. Before release, enumerate all deployed Edge Functions, cron/Database Webhooks/HTTP triggers, Vault-backed jobs, GitHub Actions secrets, external services and operator scripts that possess or use service-role credentials; record each permitted writer and its exact table/RPC scope.
- Remove or revoke obsolete legacy RPC entry points only after confirming no live caller and a migration/rollback plan. Do not drop legacy tables or functions merely because the current HTTP endpoint returns 410; the webhook still uses the legacy branch.
- Add a single payout-lifecycle RPC boundary and restrict direct service-role DML for payout lifecycle tables where feasible. The RPC must cover request creation, review, provider intent, reservation, callback reconciliation, reversal and release under a consistent lock order and idempotency keys.
- Test that ordinary authenticated users cannot call service-role-only RPCs or write payout tables; test that an active Company Admin can only use the guarded Edge Function; test that a service-role caller cannot bypass the same database state machine; test legacy webhook events against duplicate, stale, failed-then-success, success-then-failed, and reversed sequences; and verify that legacy failed-transfer reversal credits cannot be combined with a current request release or another payout attempt.

**Release conclusion:** the legacy direct payout HTTP POST is disabled (410), and the identified legacy payout RPCs are not granted to ordinary authenticated users. However, legacy payout database functions remain executable by service_role, and the legacy webhook branch remains active. Broad service-role table DML means the true writer inventory is not closed until all external/service-role callers are enumerated and the database lifecycle is centralized. This is an additional beta gate; no runtime or database changes were made.


### 10.13 Automatic delivery payout worker retry, failure recovery and duplicate-submit audit

Read-only review of live `driver-delivery-payout-worker` v14 (source SHA-256 `3cdd325a1bcea1cf8ceda54e2bb531298069eabe7c48fa4ecbe09d753fb4b18e`), live `paystack-webhook` v46 (source SHA-256 `e3a86fbe70abc3e00115ddc2991f6bbdbba11d75b1c261b4539faea873da3ba3`), and the current database definitions for the claim function, queue worker trigger, payout queue and transfer-record columns, and cash-liability guard.

#### Claim and reservation lifecycle

- `claim_driver_delivery_payout_batch(driver, trigger_queue_id)` takes a per-driver transaction advisory lock. It requires the triggering row to be `queued`, validates the active driver/profile/PrDP/bank details and eligible delivery earnings, rejects positive cash-clearing balance and open pending/approved requests, then locks eligible queue rows with `FOR UPDATE SKIP LOCKED`.
- The claim selects only rows with `status='queued'` and `payout_request_id IS NULL`. It creates a new auto-approved `delivery_auto` payout request, inserts a negative `payout_reserved` ledger event, then assigns the request ID and changes queue rows to `initiating`. The queue attempt counter increments at claim time.
- This claim is serialized per driver but is not a retry/recovery routine. It does not reclaim `failed`, `initiating`, `pending`, `reversed`, or already-linked queue rows. It does not inspect/reconcile an existing transfer before deciding whether to create another request.
- The worker requires the returned request to remain `approved` and `delivery_auto`. It inserts transfer attempt number `1` and uses deterministic reference `shad_<request-id-prefix>_1`. There is no incremented attempt number or same-reference recovery branch.

#### Failure handling and stranded work

- The worker creates the Paystack transfer recipient before inserting the local transfer record. It then inserts the record as `initiating`, calls Paystack `/transfer`, and updates the transfer record and queue to `pending` in separate database requests.
- Its catch handler treats all thrown errors as `failed`, including fetch timeouts/network errors and local persistence failures after a provider request may have been accepted. If a transfer record ID exists, it attempts to set that record to `failed`; it also attempts to set linked queue rows to `failed`. It does not check/reconcile those update results, release or restore the reservation, or set a durable `provider_unknown`/manual-review state.
- A non-success Paystack HTTP/API response is also thrown into the same failure path. The code does not first verify the deterministic reference with Paystack or establish that the provider did not create the transfer.
- The queue row retains its payout-request ID and becomes `failed`; it no longer satisfies the claim function's `queued AND payout_request_id IS NULL` selection. Reinvoking the database trigger with the old queue ID returns `no_work`. Manually changing only the status back to `queued` is insufficient because the existing request ID still excludes it.
- A retry against the same payout request is not implemented: the worker always uses attempt number 1 and the same reference, while unique attempt/reference constraints prevent a second local attempt row for that request/reference. Clearing linkage or resetting rows manually is not a supported retry protocol.
- If failure occurs before a local transfer record is created (for example, recipient creation succeeds but record insertion fails), the queue is still marked failed and the recipient may be orphaned. If failure occurs after Paystack accepted the transfer but before both local pending updates finish, the provider can have an active/successful transfer while local state says failed.
- The database trigger invokes the worker through `net.http_post` with a 5-second timeout and does not inspect the HTTP result. The worker's Paystack fetch helper allows 15 seconds per request. A trigger timeout therefore does not prove the Edge Function stopped; the function can continue after the database-side caller timed out.

#### Webhook interaction and late success

- The v46 webhook locates the transfer record by reference. On `transfer.success`, it updates the transfer record to `success`, marks the linked payout request `paid`, and attempts to mark queue rows `paid` only when their current state is `initiating` or `pending`.
- If the worker catch path already changed the queue row to `failed`, a later valid `transfer.success` can produce a successful transfer record and paid payout request while the queue remains failed. The webhook does not reconcile that failed queue state to paid.
- For a worker-created request still approved, the late-success branch does not need a second reservation: the original negative reservation remains. This avoids a second reservation in that path but leaves queue and reservation lifecycle inconsistent. If Admin rejection/release races with or follows the worker's false failure, the previously documented late-success/re-reservation branch becomes relevant; it is not an atomic provider/request/queue/ledger transaction.
- The webhook has no durable provider-event ID/digest ledger or single atomic lifecycle RPC. Transfer record, payout request, queue and compensating ledger writes are separate REST operations. Partial failure can leave any subset updated; webhook retries are not transactional reconciliation.
- The v46 success path looks up by reference but does not validate callback amount/currency/transfer code/recipient against the stored automatic transfer record before changing the lifecycle. This remains a separate integrity blocker.

#### Duplicate-payment assessment

- The per-driver claim lock, queue row lock, reservation and deterministic reference reduce concurrent duplicate claims for the same still-queued rows. The normal claim function does not create a second payout request from an already-linked queue row.
- However, there is no safe same-reference query/recovery before submission, no persisted attempt state machine distinguishing definitely-not-submitted from provider-unknown, and no atomic serialization between worker submission, Admin rejection/release and webhook reconciliation. Exactly-once transfer submission and safe retry under timeout/concurrent invocation cannot be certified.
- The most direct observed failure mode is stranded work and a stranded earnings reservation, not an automatic second payout on every retry: failed rows are excluded from normal re-claim. A duplicate provider transfer remains a risk if operators or external service-role callers reset/recreate work or submit outside this guarded path without verifying the original reference. Do not manually reset failed queue rows or create another request as a workaround.

#### Required remediation and tests

- Persist a durable transfer intent and stable reference before any provider call; use a unique idempotency key and query/verify that exact reference before any retry or recipient/transfer resubmission.
- Model `initiating`, `pending`, `provider_unknown`, definitive `failed`, `success`, `reversed`, and `manual_review` as explicit guarded transitions. Network timeout, trigger timeout, provider 5xx and local write failure after submission must become provider-unknown until verified, not definitive failure.
- Implement one atomic service-role-only database RPC that locks driver, request, transfer intent, queue rows and reservation ledger in a documented order. It must reconcile provider event identity/digest, exact reference, amount, currency, recipient and transfer code, update request/queue/transfer together, and release/restore reservation only on a verified terminal outcome.
- Make worker recovery idempotent and callable for an existing request/reference. Do not create a new attempt or release earnings while the original provider outcome is unknown. Add a bounded, audited operator recovery path.
- Align the database HTTP trigger timeout with the worker contract or make the trigger enqueue durable work without waiting for the provider workflow. Record invocation IDs/outcomes; do not silently ignore the HTTP response.
- Add PostgreSQL/Edge fault-injection tests for: provider accepts then client times out; recipient created but transfer-record insert fails; transfer accepted then record update fails; transfer accepted then queue update fails; database trigger times out while Edge Function continues; webhook success after local failure; duplicate/out-of-order webhook events; concurrent worker invocations; Admin rejection racing transfer intent; and reservation/queue/request consistency after each partial failure.
- Assert every payout request has one coherent terminal or recoverable state across transfer record, queue and ledger; no second provider submission occurs for an unknown reference; and every failed/held/reversed reservation has a documented, auditable recovery route.

**Release conclusion:** automatic delivery payout is not retry-safe and cannot be certified against duplicate transfer or reservation-release races. The ordinary failure path strands queue rows and payout reservations; a late success can leave the queue failed while the request is paid. Keep automatic delivery payouts disabled for beta until same-reference provider recovery, atomic state transitions, reservation reconciliation and fault-injection tests pass. This section records source/database findings only; no provider calls, data changes, migrations, deployments or runtime modifications were made.


### 10.14 Manual Company Admin Paystack payout retry and reservation bypass audit

Read-only review of deployed `paystack-driver-payout` v31 (source SHA-256 `feb9b8fc7ea6d21a3d9a09fe7f2b5dea4171c4aa498d29be92cc39ce627d3638`), `driver-payouts` v45 (source SHA-256 `d1c9d72176ca6575a4ea9f39715e46cf3161784238147245cbce4d7b969d952f`), the previously inspected `review_driver_payout` RPC and payout cash-liability trigger.

#### Manual transfer route

- `paystack-driver-payout` requires a valid Supabase bearer session and an active `admin` profile. It rejects non-test Paystack keys, so the deployed staging function cannot initiate a live transfer through this route.
- The function loads the payout request and requires status `approved`. Before a new submission, it loads the latest transfer record for that request.
- If the latest record is `initiating`, `pending`, or `success`, a new submission is blocked. If the latest record is `failed` or `reversed`, that guard does not block a new submission.
- The verify action only calls Paystack verification for `initiating` or `pending`. For `failed` or `reversed`, it returns the local status as `already_final` without querying Paystack. Therefore the operator cannot use this route to resolve whether a locally failed/reversed attempt was actually accepted or later settled.
- A new attempt after a locally failed/reversed attempt increments `attempt_number` and creates a different reference. It may reuse the previous attempt's recipient code. This is a new provider transfer, not a same-reference retry or reconciliation.
- The function checks the driver's current cash-clearing ledger before submission and refuses a positive balance. This is a useful request-time guard, but it is a read followed by multiple independent writes/provider calls, not a transaction that serializes the cash exposure, payout request, reservation, transfer intent and Admin review.
- It creates a recipient before persisting the transfer record. It then inserts the `initiating` transfer record, checks the payout-request ledger net and inserts a reservation only if the net is zero. If the net already equals the negative request amount, it reuses that reservation. A mismatch is marked failed and returned as a conflict.
- It then calls Paystack. If the helper returns a non-success HTTP/API result, the function marks the local attempt `failed` and returns an error. This includes provider error responses for which the code does not perform a reference verification first. A network timeout thrown by the fetch helper is not caught in this function and can leave the local attempt `initiating`; a timeout is not evidence that Paystack did not accept the transfer.
- After a successful initiation response, it writes `pending` and returns. A local update failure after provider acceptance returns an error; the transfer may still be active at Paystack. The function does not atomically update the payout request, transfer record and reservation ledger.
- The function's verify path checks exact reference, amount and ZAR currency, then synthesizes a signed internal webhook event. However, it does not query/verify a record already labelled failed or reversed, and it does not provide a recovery route for those states.

#### Admin review and reservation interaction

- The Company Admin `driver-payouts` route performs a preflight lookup before `reject` or manual `paid`. It blocks only latest transfer states `initiating`, `pending`, and `success`. A latest `failed` or `reversed` record passes this preflight.
- It then calls `review_driver_payout`, which locks and updates the payout request and, on rejection, writes the positive `payout_released` ledger event. That RPC does not lock/check the transfer-intent row as part of the same transaction and does not prove the provider transfer is definitively absent.
- The request-row lock serializes competing review calls, but the manual transfer function does not take that same lock while it checks request status, creates a transfer record, reserves earnings and submits to Paystack. The preflight read and transfer submission are therefore not a shared atomic exclusion boundary.
- The cash-liability trigger protects request insertion/approval/manual-paid transitions against positive cash exposure, but it does not prove provider finality for a failed/reversed attempt. A cash guard is not a provider transfer guard.
- A manually marked `paid` request is an Admin assertion through the review RPC, not evidence that Paystack settled the exact reference. It must not be used to resolve a provider-unknown transfer.

#### Duplicate-payment and release assessment

- A normal second invocation while the latest attempt remains `initiating`, `pending`, or `success` is blocked by the manual function. This is a useful narrow duplicate-submit check.
- If an attempt is labelled `failed` after a non-success provider response, the next manual submission can create a new attempt with a new reference. If the first response was ambiguous (for example, a provider-side 5xx or malformed/unexpected response after acceptance), the system has no same-reference verification step before the new transfer. Two transfers may therefore be accepted for one payout request.
- If an attempt is locally `reversed`, the route also permits a new attempt and refuses to verify the old one. A reversal is a provider lifecycle event that requires reconciliation of the original payment and reversal ledger before any new transfer; it is not a safe automatic retry signal.
- Rejection can release the reservation after a failed/reversed local status because the Admin preflight treats those statuses as non-active. The RPC does not independently establish definitive provider failure. A late success for the old reference can then conflict with the rejected request and released earnings.
- The current request ledger net check helps avoid adding a second reservation when a prior reservation already exists, but it is not a provider idempotency mechanism and cannot prevent two provider transfers against the same earnings.
- Therefore this route has a concrete potential duplicate-transfer path after a locally failed or reversed attempt, and a reservation-release race with an unresolved provider outcome. This is a capability/race finding, not evidence that a duplicate transfer has actually occurred.

#### Required remediation and tests

- Treat failed/reversed as unresolved until the exact original reference has been queried and provider finality is verified. Never create a new reference while the original attempt is provider-unknown.
- Change verification so it can reconcile every nonterminal/ambiguous state and confirm exact reference, amount, currency, recipient, transfer code and payout-request linkage. Preserve provider event identity/digest and monotonic state transitions.
- Require one atomic database lifecycle RPC for Admin approve/reject/manual-paid, transfer intent creation, reservation, provider outcome, reversal and release. All paths must lock the same request/driver/transfer/ledger rows in one documented order.
- Do not permit rejection/release or manual-paid while any transfer attempt is initiating, pending, provider-unknown, successful-but-unreconciled, or reversed-but-unreconciled. Release only after verified definitive failure and no outstanding provider transfer.
- Before any retry, query the exact old reference. If the provider cannot prove definitive failure/no transfer, retain the reservation and move to manual review. Use a new attempt/reference only after a recorded, verified terminal failure and explicit policy approval.
- Add concurrency/fault-injection tests for: Paystack 5xx after acceptance; response body malformed after acceptance; client timeout; local failed-status update error; recipient saved but transfer record insert fails; transfer accepted then pending update fails; Admin reject racing transfer submission; manual paid racing webhook; retry after failed; retry after reversed; late success after release; duplicate webhook and reversed-after-success ordering.
- Assert that a single payout request cannot produce two provider-success references and that the reservation cannot be released while any attempt's provider outcome is unknown.

**Release conclusion:** manual payout submission and Admin review are not an atomic provider/reservation lifecycle. A locally failed or reversed attempt can be retried with a new reference without first verifying the old one; the same states can pass the Admin rejection preflight and allow reservation release. Keep manual Paystack payout submission, manual-paid overrides and rejection/release of requests with any prior transfer attempt disabled for beta until the lifecycle is centralized and tested. The deployed staging route requires a test Paystack key; this audit made no provider calls, database writes, migrations, deployments or runtime changes.


### 10.15 Driver earnings balance, reversal credit and ledger sign audit

Read-only review of live `get_driver_payout_available_balance(uuid)`, `settle_driver_delivery_earning(text)`, `guard_driver_payout_cash_liability()`, legacy `apply_paystack_payout_event(text,text,text,text)`, the earnings/reward ledger constraints and triggers, table grants, and staging aggregate counts.

#### Balance calculation and ledger semantics

- `get_driver_payout_available_balance(driver)` returns the unfiltered sum of `driver_earnings_ledger.amount_cents` plus the unfiltered sum of `driver_reward_ledger.amount_cents`. It does not calculate an independently reconciled available balance by joining payout requests, transfer attempts, queue state, cash exposure or provider settlement.
- The current earnings ledger event types are `earning`, `payout_reserved`, `payout_released`, `payout_reversal`, and `admin_adjustment`. The only amount constraint is `amount_cents <> 0`; there is no database check enforcing positive/negative sign by event type, no immutable append-only trigger, and no constraint requiring reversal/release entries to reference a matching prior reservation or transfer.
- Earnings event keys are globally unique, which prevents a duplicate insert with the exact same key. It does not prove that a new key is a valid compensation event or that its amount matches the original reservation/transfer.
- The reward ledger also uses an unfiltered sum in the available-balance function. It has event types `fuel_rebate`, `milestone_bonus`, `availability_bonus`, and `admin_adjustment`, a nonzero amount constraint and a unique event key. It has no currency/unit column to independently prove that every row represents withdrawable ZAR cents. The staging reward ledger currently has zero rows, so no present staging balance inflation from this source was observed. Before production use, document whether each reward event is cash-denominated and withdrawable; if any are non-cash points, they must not be included in the cash payout balance.
- Staging snapshot at audit time: one earnings-ledger row, one positive `earning` event totalling 32,939 cents; no payout request was linked to that row, no negative ledger rows, and no reward-ledger rows. This is a limited staging snapshot, not proof of production-wide ledger integrity or a complete reconciliation.

#### Delivery earning producer

- `customer_bookings` transitions to delivered invoke `credit_driver_earning_on_delivery()`, which calls `settle_driver_delivery_earning(waybill)`. The settlement locks the booking and requires delivered status, `paid_at`, no refund timestamp, assigned driver, positive booking price and verified recipient PIN.
- Settlement uses stable event keys (`paid-delivery:<waybill>` for an independent driver, or `fleet-driver-share:<waybill>` for a contracted driver) and checks for an existing canonical driver/fleet event before calculating a new earning. The ledger unique event key and booking row lock provide useful idempotency for the canonical earning producer.
- The normal independent-driver earning is 75% of the gross booking amount, consistent with the platform commission model. For a fleet contract, the function allocates the post-platform pool between fleet and driver and records separate fleet-wallet/driver earning entries.
- The settlement producer is materially safer than the payout lifecycle because it ties the earning to the locked booking and verified delivery/payment proof. However, its correctness still depends on the booking price being the approved tariff result and on the fleet contract/vehicle association being uniquely and deterministically valid. The earlier fleet audit identified the absence of a database invariant preventing overlapping active driver contracts across fleets; that remains a settlement allocation risk.
- The earnings ledger has no trigger that independently verifies the provenance of every inserted `earning` row. Service-role writers can insert rows directly. The stable delivery keys protect the known settlement function, not arbitrary service-role inserts.

#### Legacy payout failure reversal and late-success hazard

- Legacy `apply_paystack_payout_event(reference,status,...)` accepts only `success` or `failed`, locks the legacy `driver_payouts` row, and returns early if the row is already `success` or `failed`.
- On the first `failed` event it marks the legacy payout failed and inserts a positive `payout_reversal` into `driver_earnings_ledger`, keyed by `paystack-payout-reversal:<reference>`. The unique event key prevents duplicate credit for the same reference.
- The RPC does not validate the callback amount or currency against the original transfer. It also has no provider event ID/digest and treats `failed` as terminal. If a failure callback is applied and a later success callback for the same reference arrives, the RPC returns early because the legacy row is already failed; the positive reversal credit remains while the provider may have paid the driver. That can make the same earnings appear available for another payout even though the original transfer ultimately succeeded.
- The legacy webhook branch remains deployed, and the legacy reservation/reversal model writes into the same driver earnings ledger used by the current balance function. The old HTTP payout initiation endpoint returning 410 does not remove this callback writer or its ledger effect.
- This is a concrete state-ordering weakness in the legacy path, not evidence that a late-success event or duplicate payment has occurred in staging.

#### Reservation/release and manual adjustment semantics

- Current request reservation and release entries are ledger events. A request rejection writes one positive `payout_released` event using the unique key `payout-release:<request-id>`, so repeated rejection cannot insert the exact same release twice. However, the RPC does not prove the provider transfer is definitively absent before writing it; Sections 10.11 and 10.14 document the unresolved transfer/release race.
- Legacy reversal credits and current request releases use distinct event keys and are not tied together by a database invariant that prevents both credits being applied to the same underlying earnings.
- `admin_adjustment` is an allowed event type but no event-specific sign, approval, reason-code, dual-control or source-reference constraint is enforced by the ledger table itself. Service-role writers have direct DML privileges. An audit trail in application code is not equivalent to a database-enforced append-only, attributable adjustment record.
- The available-balance function is a ledger sum, so any duplicate positive release/reversal/admin-adjustment entry or missing negative reservation directly increases withdrawable balance. A correct total therefore requires every event to be semantically valid and every payout lifecycle transition to be reconciled.

#### Required remediation and tests

- Define one canonical ZAR-cent balance model and document whether reward ledger entries are cash-withdrawable. Separate non-cash Driver Dash points from withdrawable earnings if they share any current balance calculation.
- Enforce event-specific sign and provenance rules in a single database write boundary: earning must reference an eligible paid/delivered waybill; reserve must match an approved payout request and amount; release must match a verified no-transfer terminal outcome; reversal must match a provider-confirmed reversal/failure and exact original transfer; admin adjustment must have actor, reason, approval and immutable audit reference.
- Make ledger rows append-only for application roles; restrict direct service-role DML and route writes through audited SECURITY DEFINER RPCs with fixed search_path, explicit caller/role checks and transaction locks.
- Replace legacy webhook reversal semantics with the same provider event state machine as current payouts. A late success after failure/reversal must reconcile the provider's actual final state and reverse any previously credited release/reversal atomically; do not short-circuit solely because the local status is terminal.
- Calculate available balance from a transactionally consistent ledger plus unresolved reservations, and reconcile it against payout requests, transfer records, queue entries, provider statements and cash liabilities. Do not treat a raw sum as proof that funds are available.
- Add tests for duplicate earning delivery events; failed-then-success and success-then-failed provider events; duplicate failure callbacks; reversed-after-success; release plus legacy reversal for one earnings pool; admin adjustment with wrong sign/missing reason; reward rows in non-cash units; concurrent payout reservation and balance reads; and direct service-role inserts that bypass approved provenance.
- Produce an auditable per-driver reconciliation report with opening balance, verified earnings, rewards by denomination, reservations, verified payments, reversals, releases, adjustments and closing available balance before enabling withdrawals.

**Release conclusion:** the canonical delivery earning producer has useful booking-lock and idempotency controls, but the available-balance function is a raw sum and the ledger does not enforce event-specific sign/provenance. The legacy webhook can credit a failed-transfer reversal and then ignore a later success for that same reference. Reward ledger denomination also needs explicit confirmation before it is included in cash payouts. Keep driver payout release gated until the ledger is centralized, legacy event ordering is repaired, reward units are proven cash-denominated, and per-driver reconciliation plus adversarial tests pass. This section is a read-only audit; no ledger rows, provider state, migrations, deployments or runtime code were changed.


### 10.16 Booking refunds, chargeback exposure and driver earning/reward reversal audit

Read-only review of live `review_booking_refund(...)`, deployed `refund-admin`, `paystack-refund-admin` and `paystack-webhook` source, booking/refund/payment/earnings schemas, and delivery/reward triggers.

#### Refund request and wallet refund path

- `review_booking_refund` locks the refund request and booking rows. A wallet refund increments the customer's refund/promo wallet balances, inserts a wallet ledger event, sets `customer_bookings.refunded_at`, and marks the request completed in the same database transaction.
- That wallet branch does not insert a negative `driver_earnings_ledger` event, reverse a driver reward, reduce an already-created delivery payout queue row, or reconcile a payout request/transfer that may already exist.
- The function sets the booking's `refunded_at` for the wallet branch without requiring that `refund_amount_cents` equals the full booking/payment amount. The request schema allows non-negative refund amounts, including zero. The commercial policy for partial wallet refunds must therefore be explicit: a partial refund must not silently be treated as a full cancellation of driver earning, while a full refund must trigger an auditable earning/reward adjustment.
- The provider completion branch also sets `refunded_at`, updates matching complete Paystack payment rows to refunded, and marks the request completed. These are transactional SQL statements in the RPC, but there is still no driver earning/reward reversal in that transaction.

#### Paystack refund submission and webhook behavior

- `paystack-refund-admin` requires an active admin and a test Paystack secret. It checks the original completed ZAR transaction, caps the requested amount at the original payment, and sums other refund attempts in initiating/pending/processing/needs-attention/processed states before creating or reusing a refund attempt.
- The cumulative-refund check and attempt insertion are separate service-role requests, not one locked database transaction. Two concurrent refund requests can both read the same remaining refundable amount and each pass before either attempt is visible. Unique refund reference and (request, attempt) constraints do not enforce a cumulative cap across different requests for the same original transaction.
- A retry for an existing initiating attempt first queries Paystack by the same reference. However, when the submission response is non-success, the code records a failure message but leaves the attempt status as initiating; it does not distinguish definitive rejection from an ambiguous timeout/5xx or durably move it to provider-unknown. This can cause retries to continue through the same initiating recovery path.
- The `paystack-webhook` validates the Paystack signature, then locates the refund record and updates its status. On `refund.processed`, it treats a refund as full when that single record's amount is at least the original payment amount. For a full refund it updates the booking, payment transaction and refund request in separate service-role REST calls; partial refund only updates the payment's refund reference and completes the refund request.
- The webhook does not use one atomic database RPC for refund record, cumulative refund total, payment state, booking state and request state. A failure between calls can leave the provider refund record processed while the booking/payment/request updates are incomplete. A later callback may retry, but there is no transaction spanning those REST updates.
- Full/partial classification is based on the current refund record alone rather than the sum of all successfully processed refund records for the original transaction. Multiple partial refunds that cumulatively equal the original payment may therefore leave the booking marked not refunded, while a single full-size refund record marks it refunded.
- Refund callback matching by transaction reference and amount when the provider refund reference is absent selects the latest eligible attempt. That fallback is ambiguous when multiple same-amount attempts exist. Persist and require the exact provider refund ID/reference and original transaction linkage.
- Refund event updates do not validate callback amount/currency/provider refund ID against the stored attempt before applying the status transition, and there is no durable provider event ID/payload digest or monotonic refund state machine.

#### Driver earnings, reward and payout queue impact

- Delivery earning settlement explicitly refuses to create a new earning when `customer_bookings.refunded_at` is already set. This protects future settlement after a refund has been recorded; it does not reverse an earning that was credited before the refund.
- The booking refund paths reviewed do not create a corresponding negative `earning`/adjustment entry in `driver_earnings_ledger`. The raw available-balance function therefore continues to include the original positive earning after a full refund.
- The premium delivery reward trigger credits `fuel_rebate` and `milestone_bonus` entries when a delivered booking qualifies. It does not include a refund reversal branch. The customer referral reward trigger has its own refund reversal logic, but that only addresses customer/referrer promo credits; it does not reverse driver earnings or premium driver rewards.
- The delivery payout queue is created after a qualifying earning insert. The queue has a unique waybill, but the refund workflow does not atomically cancel/hold a queued item or reconcile an initiating/pending transfer. The automatic payout claim function checks current booking refund eligibility before claiming queued work, which is a useful guard for not-yet-claimed rows. It cannot by itself undo a transfer already claimed/submitted before the refund is recorded.
- A full refund after a driver payout has been paid requires a recoverable driver receivable/debt or other approved commercial treatment; silently deleting or rewriting the original earning is not an acceptable audit trail. A full refund before payout should create an immutable reversal and prevent the associated queue item from being paid. Partial refunds need an explicit allocation policy rather than automatically reversing the entire driver share.
- No chargeback/dispute-specific writer or lifecycle was established by this audit. Paystack refund callbacks are not a substitute for a chargeback/dispute event handler, and no assumption should be made that refund state covers disputes, reversals, retrieval requests or provider debits.

#### Required remediation and tests

- Define full versus partial refund policy, including how the driver share, fleet share, platform commission, premium rewards, referral rewards and already-paid driver/fleet transfers are adjusted.
- Create one service-role-only, atomic refund reconciliation RPC. Lock the original payment, booking, refund request and all refund attempts; validate original transaction reference, ZAR currency, cumulative processed + unresolved amount, refund identity and state transition; update refund, payment and booking states consistently.
- Make cumulative refund reservation atomic across all requests for the same original payment. Reserve the amount before calling Paystack, and do not release that reservation after an ambiguous provider response until the same reference is verified.
- For full refunds, atomically create idempotent earning/reward reversals and hold/cancel any unclaimed payout queue row. For partial refunds, calculate the approved driver/fleet adjustment under an explicit policy. If a transfer is already initiating/pending/unknown/successful, route the refund to a controlled exception workflow and record any recoverable driver/fleet receivable.
- Reconcile refund callbacks by exact provider refund ID/reference and original transaction reference; validate amount/currency; store provider event ID or payload digest; use monotonic, idempotent state transitions. Support provider-unknown/manual-review and same-reference verification.
- Add tests for full wallet refund after earning; partial wallet refund after earning; full Paystack refund before queue claim; refund racing with queue claim; refund after transfer submission; full refund after paid transfer; multiple partial refunds that sum to full amount; concurrent cumulative-refund attempts; duplicate/out-of-order callbacks; provider timeout after acceptance; and premium fuel/milestone reward reversal.
- Add separate chargeback/dispute ingestion and reconciliation tests if the chosen payment provider exposes those events. Do not treat a refund webhook as chargeback coverage.

**Release conclusion:** refund processing can mark a booking refunded without reversing an already-created driver earning or premium driver reward. The automatic payout queue has a pre-claim refund check, but no atomic coordination with refunds after transfer initiation. Refund cumulative limits and callback reconciliation also lack a single atomic boundary. Full/partial refund policy, driver/fleet earning reversals, reward reversals, queue holds, transfer-in-flight exception handling and chargeback coverage must be implemented and tested before payout-enabled beta. This is a read-only audit; no refund, provider, ledger, queue, payment, migration, deployment or runtime state was changed.

### 10.17 Customer checkout, payment confirmation and fare-split parity audit

Read-only review of deployed paystack-payment-initialize v36, paystack-webhook v46, payfast-checkout v28, payfast-itn v28, the customer EFT submission/review RPCs, live payment_transactions and customer_bookings constraints/indexes, apply_paystack_payment, apply_payfast_payment, record_driver_cash_receipt, and settle_driver_delivery_earning.

#### Canonical booking amounts and payment-method comparison

- The booking quote path records the delivery fare in customer_bookings.price, the platform fee separately in platform_fee_cents (currently 6,000 cents), and the customer charge in customer_total_cents. For a voucher booking, customer_total_cents is the fare plus platform fee less the claimed voucher discount. The quote response exposes the same separation.
- The Customer booking creation path sets customer_total_cents = gross fare cents + 6,000 platform-fee cents when no voucher is applied. assistance_fee_cents is stored separately and is not added to that initial customer_total_cents; confirm whether assistance is intentionally invoiced/collected as a later separately approved charge or is currently omitted from the payable total. Do not silently add it to a provider charge without a reviewed customer disclosure and acceptance flow.
- Paystack initialization v36 derives its amount from customer_total_cents (falling back to price only for older rows), creates a ZAR payment transaction, and explicitly requires a test secret / sandbox mode. The webhook verifies the Paystack reference, successful provider status, ZAR currency and exact provider amount, then checks the local payment row amount before calling apply_paystack_payment.
- The Paystack apply RPC locks the payment row and booking, checks the payment row amount against the supplied cents, and atomically marks the payment complete and booking paid. It does not independently recompute the expected amount from the locked booking's customer_total_cents, platform fee, voucher discount or separately charged add-ons. Provider verification is strong at the provider-to-payment-row boundary, but the payment-row-to-current-booking-total invariant is not enforced in the final database transaction.
- PayFast checkout v28 instead derives the provider amount from customer_bookings.price, not customer_total_cents. It creates/reuses a payment transaction for that fare-only amount. PayFast ITN v28 validates the signed notification against the PayFast sandbox endpoint, compares the notification amount to the payment row, and calls apply_payfast_payment; that RPC locks the payment and booking and checks the amount against the payment row, but does not compare it to the current booking total or platform fee.
- Customer EFT submission RPC submit_customer_eft_proof records amount_cents = round(customer_bookings.price * 100). Admin review RPC review_customer_eft_payment again validates that same fare-only amount against price * 100, then marks the booking paid. It does not require the EFT amount to equal customer_total_cents.
- Cash receipt RPC record_driver_cash_receipt uses coalesce(customer_total_cents, round(price * 100)) as the expected customer payment, locks the booking, requires the assigned approved driver at recorded pickup arrival, and rejects any amount that differs from the confirmed total.
- Therefore, for bookings with the standard R60 platform fee, PayFast and EFT confirmation are currently fare-only while Paystack and cash use the customer total. For voucher bookings, the difference can also include the voucher discount because PayFast/EFT ignore customer_total_cents. This is a confirmed payment-method parity defect, not merely a theoretical risk. A booking may be marked paid on PayFast/EFT after collecting less than the total shown to the customer. No live provider collection was attempted during this audit.
- payment_transactions has a unique pending-per-booking index, unique provider/reference index and ZAR currency constraint. These protect duplicate pending records/references and stored currency, but they do not ensure every provider-specific initializer uses the same canonical booking amount. customer_eft_payments has one submitted record per booking and unique payment reference; these likewise do not enforce the booking's customer total.
- PayFast checkout and ITN are explicitly sandbox-only in the inspected deployed source (sandbox process and validation URLs, with hard-coded sandbox fallback configuration); Paystack checkout explicitly refuses a non-test secret. Keep this environment isolation in place. Do not interpret successful sandbox callback logic as production-provider certification.

#### Delivery earning and commercial split

- settle_driver_delivery_earning uses round(customer_bookings.price * 100) as the fare basis and credits 75% of that fare to a standalone driver, with the remaining 25% retained by SwiftHaul. For an active fleet contract, the same 75% post-platform pool is allocated between fleet and driver according to the contract. The separately recorded R60 platform fee is not included in the 75/25 fare split.
- This calculation matches the stated 75% driver / 25% SwiftHaul commission on the delivery fare, provided price remains the approved fare and platform fee is a separate customer charge. Paystack processing fees remain a SwiftHaul-side expense under the stated commercial rule; they are not deducted from the driver's 75% share.
- The settlement function requires a delivered booking, paid_at, no refund, assigned driver and verified recipient PIN. It is idempotent for its canonical earning/fleet event keys. It does not use the provider transaction amount as its earning basis; correctness therefore depends on the booking fare being immutable or reconciled to the accepted quote/offer and on the payment method having collected the complete customer total.
- Do not fix PayFast/EFT by increasing customer_bookings.price: that would inflate the 75/25 fare pool and incorrectly share the separately charged platform fee. Keep fare, platform fee, voucher discount, optional assistance and final customer total as explicit components, with one server-calculated canonical total used by every payment method.

#### Required remediation and tests

- Establish one immutable, server-calculated amount breakdown for each accepted booking: delivery fare, approved pickup approach, platform fee, voucher discount, assistance/add-on charges (if any), and final customer total. Persist the quote/acceptance version or snapshot needed to reconcile later changes.
- Update PayFast checkout, PayFast ITN/apply RPC, EFT proof submission and EFT review to use and validate the same canonical customer_total_cents as Paystack and cash. Validate the provider/bank-confirmed amount against that canonical total in the final locked database transaction; do not rely solely on a previously inserted payment row.
- Strengthen apply_paystack_payment and apply_payfast_payment so the locked booking and payment row must agree on owner, waybill, allowed payment method, provider, accepted quote/final fare and exact canonical total. Ensure the provider callback's exact reference and amount are bound to that payment record. Review function ACLs and SECURITY DEFINER posture before any RPC change.
- Define whether assistance and other separately accepted extras are included in the initial payment or separately collected. Ensure the displayed total, payment request, invoice and settlement ledger cannot disagree.
- Add cross-method parity tests for ordinary booking, R60 platform fee, voucher discount, pickup-approach fee, assistance add-on, counter-offer/accepted fare, stale quote, booking total changed after payment initialization, duplicate callback, wrong amount, wrong currency, wrong reference, and concurrent PayFast/EFT/Paystack attempts. Include cash receipt as the full-total control.
- Add reconciliation reports for complete provider payment rows whose amount differs from the linked booking's canonical total, and paid bookings whose completed payment row/provider reference is missing or inconsistent. Do not retroactively mark any existing booking unpaid or alter historical money records without a separate evidence-based reconciliation and approval.

**Release conclusion:** customer payment confirmation is not amount-consistent across methods. Paystack and cash use the customer total, while PayFast and EFT currently use the fare-only price, omitting the separate platform fee and potentially ignoring voucher adjustments. The 75/25 delivery-fare settlement basis itself is consistent with the stated commission model and should remain separate from the platform fee. Standardize and lock the canonical total across all payment methods, define assistance/add-on treatment, and test provider-to-booking reconciliation before enabling payment-method parity or payout-enabled beta. This is a read-only audit; no payment, provider, booking, ledger, migration, deployment or runtime state was changed.
### 10.18 Paystack-only payment-provider policy and PayFast retirement

**Approved product policy:** Paystack is the sole online payment provider for SwiftHaul SA. This applies to customer delivery checkout, card/online payment, wallet top-ups and repayments, driver memberships/premium subscriptions, company/fleet payment collection, refunds and any future provider-backed flow. Do not introduce or offer PayFast for new transactions. Existing non-provider methods such as the approved cash-at-pickup flow remain separate and are not replaced by this provider decision. Manual bank/EFT reconciliation is not an online provider integration; any customer-facing EFT option must be explicitly reviewed before it is offered alongside Paystack.

#### Read-only inventory and current state

- Supabase staging currently has ACTIVE deployed Edge Functions payfast-checkout v28 and payfast-itn v28. The deployed payfast-checkout reads customer_bookings.price for the amount and creates payment_transactions rows with provider='payfast'. The deployed payfast-itn accepts booking-payment callbacks and calls apply_payfast_payment. These are live staging capabilities even though their provider mode is sandbox.
- The deployed PayFast checkout is not in parity with the current repository source: source/supabase/functions/payfast-checkout/index.ts on main now calculates from customer_total_cents (with a legacy price fallback), while deployed v28 calculates Number(booking.price). Do not assume repository source has been deployed or that the current provider amount is correct in the live function.
- The PayFast ITN handler also contains a wallet repayment branch that reads wallet_payfast_payments and calls apply_payfast_wallet_repayment. The separate payfast-wallet-checkout function is present in the repository but was not found in the current deployed Edge Function inventory. Do not treat that wallet flow as operationally deployed; remove its customer entry point and migrate any required repayment capability to Paystack before enabling it.
- source/public/customer.js contains a legacy startPayFastCheckout implementation and PayFast return/cancel messaging. The current inspected customer booking actions invoke Paystack checkout; the PayFast function appears to be stale/unused in this file, but must be removed or guarded so it cannot be reintroduced by a later UI change. The PayFast server endpoint remains directly callable until it is retired.
- source/public/wallet.js still contains a Repay with PayFast (Sandbox) action and calls payfast-wallet-checkout. The deployed function inventory does not contain that function, so this UI/backend mismatch must be corrected. Wallet repayment must be implemented and verified through a dedicated Paystack initialization + verified webhook + atomic loan settlement flow before any repayment button is re-enabled.
- Driver membership checkout v28 is already Paystack-backed; driver premium/membership payment should remain on the existing Paystack provider path. Driver payouts, refund administration, Paystack payment initialization and Paystack webhook are already separate active Paystack functions.
- Existing PayFast migrations, payment_transactions rows, wallet_payfast_payments schema/ledger history, and callback references are financial audit evidence. Do not drop tables, delete records, rewrite historical provider IDs, or erase old migration files as part of provider retirement.

#### Safe retirement sequence

1. Make Paystack the only new online checkout choice and only provider allowed by new payment initializers. Retain the approved cash flow unchanged. Resolve whether manual EFT remains an admin-reconciled fallback; do not confuse EFT reconciliation with an online processor.
2. Remove stale PayFast customer UI functions, labels, return/cancel messaging and wallet repayment buttons. Do not leave a visible PayFast action that calls an undeployed Edge Function.
3. Retire the PayFast booking initializer with an explicit non-success response directing callers to Paystack; do not silently redirect a payment attempt to Paystack because the amount, reference, customer consent and duplicate-charge risk must be re-established under a new Paystack attempt.
4. Before disabling PayFast ITN, enumerate pending PayFast payment_transactions and wallet_payfast_payments, confirm whether any PayFast checkout can still complete, and reconcile provider statements. Preserve a temporary, narrowly scoped legacy callback path only for already-created references during an approved close-out window. It must not create new PayFast attempts or accept unknown/new references.
5. Migrate any required wallet-loan repayment to Paystack using a dedicated Paystack reference and payment-attempt record, provider-side amount/currency/reference verification, an atomic RPC that locks the payment and loan, idempotent wallet ledger event, duplicate/out-of-order callback handling, same-reference recovery after ambiguous timeout, and a customer receipt. Keep the wallet repayment button disabled until this path is tested.
6. Confirm all driver memberships, customer booking payments, wallet operations, refunds, company/fleet collection, and future subscriptions use Paystack credentials and server-side verification. Do not route driver payouts through customer checkout; payouts remain a distinct Paystack transfer workflow with its existing safety gates.
7. Remove obsolete PayFast secrets from the deployment only after all code and callback dependencies are retired and no pending legacy transaction needs them. Never expose provider secrets in browser code or commit them to Git.
8. Add CI source scans that fail if new customer-facing PayFast checkout UI, PayFast checkout endpoints, or PayFast provider creation are reintroduced. Allow explicitly named historical migration/audit references and the temporary legacy callback close-out code until its retirement date.

#### Acceptance tests and release gates

- Every new customer online payment returns provider='paystack', currency='ZAR', an approved Paystack checkout URL and a server-calculated canonical customer total. No new payment_transactions row may be created with provider='payfast'.
- PayFast booking checkout is disabled and returns a stable retirement error; the UI has no PayFast action or PayFast return/cancel instructions.
- A legacy PayFast callback cannot settle an unknown reference, create a new payment, or change a Paystack payment. During the approved close-out window it can reconcile only an existing pending legacy PayFast attempt after authenticating the provider callback and exact amount/reference; after the window it is disabled.
- Wallet loan repayment is either unavailable with a clear message or uses Paystack end-to-end; no button may call an absent PayFast function. Test duplicate initialization, duplicate callback, wrong loan owner, wrong amount/currency/reference, concurrent repayment, timeout after provider acceptance, and already-repaid loan.
- Driver membership checkout remains Paystack-backed. Customer booking payment, cash receipt, refunds and payouts each retain their distinct verified lifecycle and must not be collapsed into one generic endpoint.
- Preserve historical PayFast transactions and their provider references for support, accounting, POPIA retention and refunds/disputes. Reconcile any unresolved legacy attempt before closing its callback.
- Verify staging source, deployed Edge Function versions, customer/driver/admin web apps, Android WebView flows and server-side provider inventory separately. A merged source PR is not proof that the Edge Functions or APKs were deployed.

**Release conclusion:** PayFast is still an active staging booking-payment provider and its deployed amount calculation differs from the current repository source. PayFast wallet-repayment code also remains in source/UI, while its checkout Edge Function is absent from the deployed inventory. The approved target is Paystack-only for all new online payments, while preserving the separate cash flow and immutable historical PayFast records. Do not claim the provider migration complete until PayFast new checkout is blocked, all required online flows have Paystack implementations, pending legacy PayFast attempts are reconciled, callbacks are safely retired, and staging + Android + server-side acceptance tests pass. This section records policy and a migration plan only; no provider, payment, database, deployment, secret or runtime state was changed.

### 10.19 Follow-up PayFast callback and wallet-path audit (2026-12-30)

This follow-up read-only check compared the current repository source, deployed staging Edge Function source, live PostgreSQL function definitions/ACLs, wallet table schema, and current staging row counts.

#### Current staging data baseline

- `payment_transactions` contained 2 rows, both Paystack `complete`; there were 0 PayFast rows.
- `wallet_payfast_payments` contained 0 rows.
- `driver_memberships` contained 0 rows.
- This is only the current staging snapshot. It does not establish the state of production, historical exports, or any later transactions. No rows were inserted, updated, or deleted.

#### Wallet repayment is not yet migrated to Paystack

- The current `wallet-operations` Edge Function accepts only `action: "summary"`; every other action returns `501 wallet_actions_not_yet_migrated`. Its response explicitly sets `provider_ready: false` and `actions_ready: false`.
- The Customer wallet UI nevertheless renders a `Repay with PayFast (Sandbox)` button for outstanding loans and invokes `payfast-wallet-checkout`. That Edge Function is absent from the deployed staging function inventory. The UI therefore exposes a broken PayFast repayment action, not a working payment route.
- The wallet UI's provider note still mentions PayFast loan repayments. The wallet summary is read-only; it does not initialize a Paystack loan repayment.
- A generic `wallet_payments` table exists, but its inspected columns are reference, owner, optional waybill/loan, amount, state, checkout URL and created time. No verified Paystack repayment initializer/webhook/RPC path was established from this schema and current function source. Do not assume the table alone implements a payment lifecycle.
- Safe interim behavior is to remove the PayFast button and show that online loan repayment is temporarily unavailable, with a support route. Do not re-enable repayment until a dedicated Paystack flow exists with server-side initialization, exact ZAR amount/reference verification, owner + loan locking, atomic loan settlement and wallet-ledger idempotency. Existing loans and wallet balances must remain unchanged.

#### Legacy callback provider-isolation gap

- The deployed `payfast-itn` still contains three callback branches: booking payments, wallet repayments and driver memberships. The driver membership checkout Edge Function currently creates memberships with `provider='paystack'`, but the legacy PayFast ITN membership branch still looks up a membership by UUID and calls `apply_payfast_driver_membership`.
- The live `apply_payfast_driver_membership` function locks the membership and checks pending status, payment ID and amount, but it does **not** require `driver_memberships.provider='payfast'`. A PayFast callback could therefore attempt to activate a pending membership whose selected provider is Paystack if a matching legacy-format reference were presented and the external PayFast notification validated. This cross-provider isolation must be fixed before retaining any legacy membership callback.
- The live `apply_payfast_payment` function locks the payment and booking and checks payment status, amount, owner/waybill, card method and booking eligibility, but does **not** require `payment_transactions.provider='payfast'`. The ITN lookup likewise does not filter by provider. Add an explicit provider check in both callback lookup and final locked RPC before any legacy callback is allowed to settle a row.
- The three PayFast apply RPCs inspected are executable by `service_role` and `postgres` only. Keep them non-public; review the final ACL after any migration. The wallet RPC operates on a PayFast-specific table, but still needs exact legacy-reference scoping and idempotency review.
- No current staging PayFast rows or memberships were found, but zero rows do not remove the callable endpoint or callback/RPC attack surface.

#### Required implementation order

1. Block new PayFast booking checkout at the server endpoint with a stable retirement response; do not silently redirect an existing PayFast request to Paystack.
2. Remove stale PayFast booking handler/return/cancel copy and the wallet PayFast button/provider copy from Customer UI. Keep cash as the existing separate method.
3. Make wallet loan repayment explicitly unavailable until a complete Paystack implementation is built and tested; do not create a fake Paystack link or mark a loan paid from a browser return.
4. Add provider='payfast' guards to legacy booking and membership callback lookup and to their final locked RPCs. Restrict legacy callbacks to exact pre-existing pending PayFast references only; do not allow callbacks to create attempts or activate Paystack records.
5. Reconcile any outstanding production legacy references and obtain an approved close-out window before disabling the PayFast ITN. The empty staging snapshot is not evidence that production has no pending attempts.
6. Add tests for cross-provider callback attempts, unknown references, duplicate callbacks, stale/cancelled references, exact amount/currency/owner, membership provider mismatch, and wallet repayment idempotency.
7. Keep all provider changes in a separate draft PR and migration proposal. No database function, ACL, secret, provider setting, deployed Edge Function, payment, wallet, membership or live runtime behavior was changed by this audit.

**Release conclusion:** the membership checkout itself is Paystack-backed, but the legacy PayFast callback still has a missing provider-isolation check at the database boundary. Wallet repayments are not Paystack-enabled and the visible PayFast button targets an Edge Function that is not deployed. Current staging has no PayFast transaction, wallet PayFast payment or membership rows, but the PayFast booking initializer and callback remain deployed. These findings require a code + migration remediation PR and separate approved deployment; they do not authorize a live change.
