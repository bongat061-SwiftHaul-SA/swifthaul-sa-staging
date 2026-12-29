# SwiftHaul SA — January 2027 Beta Operational Readiness

**Status:** Draft readiness gate and controlled test plan — not execution approval  
**Prepared:** 2026-12-29  
**Repository:** `Bongat061-SwiftHaul-SA/swifthaul-sa-staging`  
**Environment reviewed:** staging Supabase project `swift-haul-staging` (`tagkbropgzthsbjlhyvz`) and staging Zendesk  
**Purpose:** Define the remaining operational work and objective gates before increasing beta dispatch volume.

## 1. Safety and execution boundaries

This document records read-only findings and proposed tests. It does not authorize:

- Dispatching real or customer-facing jobs, contacting customers/drivers, or sending notifications.
- Payments, refunds, cash reconciliation, Paystack transfers, payouts, or bank validation transactions.
- Database writes, migrations, Edge Function deployment, Firebase changes, or production changes.
- Merging PRs, building/releasing APKs, or dispatching GitHub Actions workflows.
- Increasing dispatch volume.

Use designated staging/test accounts and synthetic test bookings for controlled tests. Verify provider configuration is sandbox-only before any payment-related test. No test may initiate a real payment or transfer. Keep all changes in the main staging repository; do not use the superseded preview repository or Netlify.

## 2. Current readiness snapshot (read-only review, 2026-12-29)

### 2.1 Driver and vehicle compliance

The staging query returned two active driver profiles. Neither profile is currently marked onboarding-approved, identity-verified, PRDP-holder-confirmed, or eligible to go online. PRDP expiry information is missing. Driver licence document records exist but their expiry dates are missing.

Two vehicle records were present (one bike and one van). Registration fields were populated, but make/model/year/GVM data was incomplete. The separate fleet vehicle, vehicle-capacity profile, and driver-insurance-policy tables returned no records. Document review also identified rejected/expired vehicle-related evidence.

**Gate:** no driver or vehicle is cleared for higher dispatch volume from these records alone. Review the underlying documents and verify the actual driver, current PrDP, vehicle registration/licence disc, insurance and vehicle suitability. Keep staging-only test access distinct from production eligibility.

### 2.2 Dispatch and booking state

Five booking records were present: four van and one truck. One van booking was completed; one van was in transit; two van bookings were pending; one truck booking was assigned. Four scheduled bookings had scheduled times in the past and were not closed. Their schedule age ranged from roughly 173 to 990 hours.

These may be old test records, but must be classified as test/stale records or resolved through an approved process before operational dashboards use them. Do not silently rewrite or delete them.

### 2.3 Cash

No driver cash ledger entries or cash deposit records were returned. This means there is no recorded cash activity to reconcile in this dataset; it does not prove that cash receipt, proof, deposit, or reconciliation controls have passed an end-to-end test.

Previously identified design gaps remain relevant:
- Bank statement transaction identity is not yet proven unique and atomically claimed across deposits.
- Maker/checker review is not implemented/verified for reconciliation.
- Customer cash confirmation is not independent of the driver's receipt capture.
- Abandoned deposit instruction expiry and safe cancellation need verification.
- Fleet transfer settlement does not yet have a proven final-claim zero-cash-liability guard.
- The ordinary driver payout claim currently blocks positive cash liability, but its check should fail closed on any non-zero balance rather than relying on a positive-only comparison.

### 2.4 Category economics

The staging sample is too small for performance conclusions:

| Category | Total jobs | Completed | Failed | Net driver earnings recorded | Platform fee recorded |
|---|---:|---:|---:|---:|---:|
| Van | 4 | 1 | 0 | R329.39 | R0.00 |
| Truck | 1 | 0 | 0 | None | None |
| Bike | 0 | 0 | 0 | None | None |
| Bakkie | 0 | 0 | 0 | None | None |

The completed van booking has a customer total of R429.19, but the platform fee is zero. The customer total, platform contribution, driver earning, payment provider fees, refund/reversal and cash liability must be reconciled from authoritative ledger entries before this metric is accepted.

Support cost per vehicle category is not currently measurable from the inspected support and booking records.

### 2.5 Support and customer communication

Zendesk search for tickets created since 2026-11-28 returned 35 tickets: 10 new, 6 open, 4 solved and 15 closed. This is a ticket-volume snapshot only; it does not establish response SLA, resolution quality, support cost, or category attribution.

No notification-log rows were returned in staging, so proactive delay messaging is not evidenced by current notification logs.

### 2.6 Code-level exception review

Static review of deployed staging dispatch/payment/notification Edge Function source found:
- Pickup action checks driver arrival and `paid_at`.
- Failure action requires a failure reason.
- Failed-delivery reassignment checks failed status, unpaid non-cash/refunded restrictions, replacement-driver eligibility and capacity.
- Paystack initialization failure is recorded; checkout recovery verifies the prior provider attempt before retrying.
- Notification retry only permits records with failed status.

Gaps identified:
- No dedicated driver cancellation action was found in the reviewed dispatch action handler.
- No dedicated delay/ETA update action was found.
- No structured customer/recipient unavailable reason was found.
- Failure and reassignment paths did not themselves show a proactive customer notification call.
- The inspected Paystack webhook did not process `charge.failed` as a distinct event.
- No evidence in the current staging notification logs proves delivery of customer delay notifications.

This is a source inspection, not an end-to-end runtime test.

## 3. Remaining milestone roadmap

The following workstreams remain in the beta acceptance path. Status labels describe evidence available at this review, not a claim that the whole feature is complete.

| Workstream | Current status | Required exit evidence |
|---|---|---|
| Support Centre and human escalation | Partial; Zendesk ticket flow previously tested, current queue has 16 new/open tickets | Authenticated human-support verification, assignment/audit/escalation and response SLA evidence |
| Customer booking and account | Partial | Fresh customer booking, vehicle selection, payment choice, booking state and confirmation regression |
| Driver onboarding and safety | Blocked by incomplete compliance evidence | Current approved PrDP, identity/onboarding, vehicle and insurance evidence; no test-only access treated as live clearance |
| Company Admin operations | Partial | Admin role/permission, dispatch, cash review, support and notification controls regression |
| Dispatch offers and capacity | Partial | Eligibility, offer expiry, acceptance race, capacity, multi-delivery and reassignment tests |
| Maps and active-delivery GPS | Device validation outstanding | Customer/Driver/Admin device checks; driver sharing only when chosen for active delivery; stop-sharing after completion |
| Paystack and payout controls | Draft remediation PRs; no live remediation | Source parity, sandbox guard, signature, ZA bank validation, webhook atomicity and payout/cash-liability review |
| Cash receipt/deposit/reconciliation | Design and source-parity work in draft PRs | Exact ledger reconciliation, unique bank-credit claim, maker/checker, evidence, expiry and fleet cash guard |
| Driver Dash / rewards | Device/feature regression outstanding | Game availability, daily cap, score handling, non-cash points, redemption and voucher/referral verification without real payout |
| Notifications and FCM | Integration work remains draft | Consent persistence, account-scoped token cleanup, notification delivery tests to designated devices only after separate approval |
| Terms, EULA, POPIA and permissions | Regression evidence outstanding | Consent register, scroll-to-accept, cookie preferences, first-use permission persistence and account reopen flow |
| Android three-app beta | Validation plan exists in PR #143 | Approved PR chain, explicit APK build approval, physical device test matrix and signed acceptance evidence |

## 4. Controlled exception test matrix

All tests must use synthetic staging bookings and test accounts. Tests are not to be run against live customer or driver accounts.

| ID | Scenario | Test setup | Expected safe outcome | Evidence required |
|---|---|---|---|---|
| EX-01 | Delayed pickup | Assigned driver reports a delay before pickup | Delay reason and revised pickup window are recorded; customer receives one clear update; ETA is not presented as guaranteed | Event history, revised ETA, notification log/provider test receipt |
| EX-02 | Driver cancellation before pickup | Assigned driver requests cancellation | Cancellation reason is captured; booking returns to a safe dispatch state; no duplicate active assignment; customer is informed | State transitions, assignment history, customer notification |
| EX-03 | Driver cancellation after pickup | Driver reports inability to complete after collection | Booking enters a controlled exception/operations review; parcel custody and next action are explicit; no blind reassignment | Custody event, operations event, admin decision record |
| EX-04 | Customer/recipient unavailable | Driver records no answer/unavailable at pickup or delivery | Structured reason, attempt evidence and contact/escalation path are recorded; no false completion | Reason code, timestamp, evidence reference, customer communication |
| EX-05 | Failed payment initialization | Paystack sandbox initialization returns a controlled failure | Booking remains unpaid; no pickup authorization; failed attempt is visible; safe retry does not create duplicate active payment | Payment transaction state, booking payment state, sanitized provider response |
| EX-06 | Payment pending/ambiguous | Provider verification remains pending or times out | No second payment is initiated until the previous attempt is verified terminal; booking remains unpaid | Reference/state history and idempotency evidence |
| EX-07 | Payment confirmed | Sandbox verification confirms exact amount and ZAR currency | Payment is applied once to the matching booking; pickup becomes eligible only after server confirmation | Provider verification, payment ledger, booking paid_at |
| EX-08 | Reassignment | Failed booking reassigned to another driver | Replacement is active, approved and eligible; capacity and stacking rules pass; old assignment is closed; customer and new driver are notified | Before/after assignment events, eligibility checks, notification logs |
| EX-09 | Concurrent offer acceptance | Two eligible drivers attempt to accept the same offer | Exactly one assignment wins; losing driver receives a safe conflict response; no duplicate assignment | Atomic assignment record and conflict result |
| EX-10 | Cash receipt and deposit | Synthetic cash job is completed and receipt/deposit evidence is submitted | Exact amount is recorded once; outstanding balance matches ledger; reconciliation uses unique bank transaction identity and independent approval | Receipt, ledger, deposit, bank reference claim and checker audit |
| EX-11 | Fleet cash payout guard | Synthetic fleet beneficiary has outstanding driver cash liability | Fleet payout is held until exact cash liability is zero at final claim; no transfer is initiated during the test | Claim decision, cash balance and held reason; no provider transfer |
| EX-12 | Notification delivery failure | Staging test notification provider returns failure | Retry is bounded/idempotent; failure is visible; customer is not spammed with duplicate messages | Notification log, retry count, idempotency key and sanitized provider result |

### Required test harness safeguards

- Use a dedicated staging tenant/account set and synthetic booking references.
- Ensure Paystack credentials are test-only and provider recipient/transfer calls are disabled or mocked for these cases.
- Use a notification sink or mocked provider for delay/reassignment tests; no real recipients.
- Keep all timestamps and state transitions auditable.
- Verify no test path can invoke live dispatch, live email/WhatsApp, FCM to real users, or money movement.
- A test passes only when both the expected state and the absence of unsafe side effects are verified.

## 5. Cash control reconciliation requirements

For each driver and each cash settlement period, the control report should calculate:

`opening liability + cash receipts + positive adjustments - reconciled deposits - approved reversals = closing liability`

Required checks:
1. Sum cash receipts by driver and waybill; match each to a completed or explicitly exceptioned cash booking.
2. Verify each receipt equals the booking's exact customer cash total.
3. Deduplicate receipts by booking/waybill and receipt identity.
4. Match each deposit to one uniquely claimed bank credit, scoped to the receiving account/provider.
5. Require a second authorized reviewer for reconciliation; record maker, checker, timestamps and bank statement reference.
6. Keep rejected deposit reason separate from the bank transaction reference.
7. Expire/cancel abandoned instructions without releasing or reducing driver cash liability.
8. Require exact zero closing cash liability before ordinary or fleet payout claim; any positive or negative non-zero balance is held for investigation.
9. Never use a delivery PIN as a substitute for independent customer cash confirmation.
10. Report unreconciled balances by driver without exposing bank account details in the report.

## 6. Vehicle-category unit economics

Report each category independently: Bike, Bakkie, Van, 4-ton truck and 8-ton truck. Do not combine categories or infer absent categories from generic `truck` or `van` labels without a documented mapping.

For each reporting period, capture:
- Booked, assigned, accepted, picked-up, completed, cancelled and failed jobs.
- Completion rate and failure/cancellation rate.
- Gross customer charges, refunds and payment reversals.
- Driver earnings and cash liabilities.
- Platform contribution: platform fees and retained commission less payment-provider fees, refunds, incentives and other variable transaction costs.
- Support tickets and support handling minutes/cost attributable to the booking/category.
- Average pickup delay, delivery duration and customer-reported issue rate.

Definitions:
- Completed jobs: distinct waybills with authoritative completed/delivered status.
- Driver earnings: net earning ledger entries linked to those waybills, including reversals.
- Platform contribution: recognized platform revenue minus attributable variable costs; do not substitute customer total minus driver earnings.
- Failed jobs: terminal failed deliveries, excluding cancelled-before-dispatch unless reported separately.
- Support cost: support handling time multiplied by the approved loaded cost rate, plus attributable external support fees. If no time/cost data exists, mark it unavailable rather than zero.

A category is not ready for a performance decision until category mapping is normalized, every completed booking reconciles to payment and earning records, and the sample size/reporting period is stated.

## 7. Proactive customer communication requirements

Customer messages should be triggered by authoritative booking/dispatch events, not guessed status or stale timestamps.

Minimum lifecycle:
1. Booking accepted: provide a realistic pickup/delivery window with a clear indication that it is an estimate.
2. Driver assigned: provide assignment confirmation and the next expected milestone.
3. Driver delayed: send a concise reason and revised time window before the original estimate expires where possible.
4. Driver cancellation/reassignment: explain that the driver changed and provide a revised estimate; do not expose private driver details.
5. Recipient unavailable: explain the attempted delivery and give the customer a clear next action.
6. Payment failure: explain that payment is not confirmed and that pickup cannot proceed until confirmation; provide a safe retry route.
7. Delivery complete: confirm completion and provide support route.

Message safeguards:
- One notification per event/idempotency key; no duplicate sends on webhook retry.
- Do not send a new ETA unless it is derived from a fresh route estimate or an explicitly stated operational window.
- State that windows are estimates and update them when material changes occur.
- Never expose driver personal contact details without the approved contact flow.
- Record queued, sent, delivered, failed and retry outcomes; do not equate provider acceptance with delivery.
- Use a test sink during beta validation until a separate notification test approval is granted.

## 8. Metrics and beta-volume gate

The dispatch-volume gate remains **HOLD** until all of the following are evidenced:

- All drivers scheduled for dispatch have current verified identity/onboarding and required current PrDP.
- Each assigned vehicle has verified registration/licence-disc, insurance and capacity evidence appropriate to the job.
- All critical/high safety and dispatch defects are closed.
- The exception test matrix passes, including concurrency and reassignment.
- Cash ledgers reconcile to receipts, deposits and outstanding balances; ordinary and fleet payout claims fail closed on any non-zero cash liability.
- Completed jobs reconcile to customer charges, provider fees, platform contribution and driver earning ledger.
- Category reports include a stated period, category mapping, sample size and support cost; missing values are not silently treated as zero.
- Proactive customer messages are tested in a sink with idempotency, retry and truthful ETA behavior.
- Support escalation, response-time and resolution evidence is available.
- All three apps pass the approved Android device validation plan.

Do not increase dispatch volume merely because an app builds or a workflow passes. Volume changes require a separate explicit operational approval after this gate is reviewed.

## 9. PR and release sequencing

Keep the existing integration chain and remediation PRs draft until reviewed. Current PR references to revalidate before any merge:
- #131, #138–#145, #149: Capacitor/Firebase/FCM/permission integration.
- #150–#153: Paystack source parity, security remediation and webhook atomicity design.
- #154–#155: cash source parity and reconciliation safeguards design.
- #143: Android beta validation plan.

Superseded PRs #146–#148 must not be merged. Recheck latest head commits, branch dependencies, CI and mergeability immediately before any approved merge. Do not treat PR mergeability as runtime or device-test evidence.

## 10. Explicit approval gates

Separate explicit approval is required before:
1. Merging any PR.
2. Dispatching the Android APK build workflow or distributing APKs.
3. Running any staging test that sends FCM, email, WhatsApp or customer-facing messages.
4. Running any Paystack provider call that can create recipients, transfers, charges or refunds.
5. Applying database migrations, changing RLS/grants, deploying Edge Functions or modifying live Firebase configuration.
6. Changing beta dispatch limits or enabling additional drivers/vehicles.

Until then, this document and related PRs remain draft/read-only planning work.


## 11. Additional static source review (2026-12-29)

### Dispatch offer lifecycle

The deployed `dispatch-offers` function (v59) contains useful safeguards:
- Driver offer listing is scoped to the authenticated driver and returns only unexpired offered records.
- Offer response checks ownership, open status and expiry; acceptance delegates to the atomic `accept_driver_delivery_offer` RPC.
- New offers require a pending, unassigned, non-refunded booking; non-cash bookings require payment confirmation.
- Candidate selection requires online, approved, active drivers, checks active-order capacity, stacked-order preference and route corridor, then calls `driver_can_accept_work`.
- New offer expiry is 30 seconds.

Remaining checks:
- Confirm the app reliably refreshes/polls and surfaces new offers before the 30-second expiry; source review alone does not prove prompt delivery.
- Verify offer-expiry cleanup and concurrent acceptance under controlled synthetic tests.
- The function's vehicle normalization maps bakkie/panel-van/van values to one combined class and truck/ton values to one combined class. This does not support the requested separate Bakkie and Van category analytics or separate 4-ton and 8-ton metrics. Introduce and test a canonical vehicle-category mapping before relying on category-specific dispatch or economics.
- The offer function's `set_online` action can send Resend email and WhatsApp availability alerts to configured recipients. Do not invoke this action during automated tests unless the recipient is a controlled sink and a separate messaging test is approved.

### Driver document upload

The deployed `driver-secure-documents` function requires future expiry dates for PRDP, licence, vehicle licence disc, insurance and other expiry-controlled documents; upload tickets are single-use and expire after five minutes; document records start pending; admin preview uses a short-lived signed URL and writes a document-access audit record.

This is a useful control, but the current staging records still lack expiry evidence and vehicle identity/capacity evidence. Test expired, missing, malformed and near-expiry documents, replacement uploads, and admin review before treating the compliance milestone as complete.

### Human support inbox

The deployed `swift-support-inbox` function authenticates support agents against an active support-agent record and active SwiftHaul account. Customer/driver chat sessions use a visitor-token hash and allow a human-agent request.

A concurrency concern remains in `agent_claim`: the current handler patches a conversation by ID without a compare-and-set condition on its prior status or assignment. Two agents may claim the same conversation concurrently and the later write may overwrite the earlier assignment. The handler should use an atomic claim RPC or conditional update and return a conflict when already claimed by another agent. The `agent_send` path also does not require the conversation to remain assigned to that agent; define whether pooled support is intentional, and enforce/audit assignment ownership consistently. Validate these behaviors with two concurrent staging support-agent sessions.

### Notifications and FCM

The deployed `push-notifications` function keeps registration and unregistration scoped to the authenticated user, app ID and token. Its internal `send` action requires the service-role bearer. However:
- The `test` action sends a real FCM or Web Push test message to the signed-in user's registered devices. It is not a dry run; only invoke it with an explicitly approved test account/device.
- The internal send action mirrors a notification into the in-app inbox and then attempts Web Push/FCM delivery. Inbox insert failure is logged but does not prevent provider send, so test and monitor inbox/push consistency separately.
- Registration-side consent gating and durable unregister handling remain part of the draft integration PR chain; deployed function behavior alone does not prove the native client lifecycle is correct.

### Rewards and Driver Dash

The deployed reward source includes a three-per-day rewarded-ad session limit and a 300-point reward. The AdMob SSV endpoint verifies Google's callback signature and checks the expected reward amount/item before crediting through a database RPC. This is a static source finding, not proof that the feature appears and works on physical Customer devices.

Device acceptance must still cover game availability, 60-second session behavior, score presentation, daily cap, duplicate/replayed SSV callback rejection, cashout/voucher claim review and terms acceptance. Keep all redemption/payout tests in non-monetary or mocked mode; no real payout is authorized by this plan.

### Additional beta blockers

1. Canonical vehicle taxonomy is required before category metrics or category-specific dispatch rules can be trusted.
2. Support-agent assignment must be concurrency-safe and auditable.
3. Offer delivery/refresh must be proven on device within the 30-second offer window.
4. The current staging document register is not evidence of compliant driver/vehicle readiness.
5. Notification tests must distinguish inbox persistence, provider acceptance and actual device receipt.


## 12. Legal acceptance register review (read-only, 2026-12-29)

The staging `legal_acceptance_register` contains a small set of records, not a complete three-app acceptance population:

- Customer privacy: one checkbox record at version `1.0-2026-12-10`, plus one signup-metadata backfill record.
- Customer terms: three legacy signup-metadata backfills at `2026-10-30-wallet`; six booking acceptances across two customers at `2026-11-14-gauteng-vehicle-tariffs`; two booking acceptances by one customer at `2026-12-15-approved-commercial-tariffs-v1`; one customer signup record at `2026-12-13-customer-eula-v1` (stored as document type `terms`).
- Driver terms: one legacy signup-metadata backfill at `2026-10-30-wallet`.
- Customer Dash reward terms: one `voucher_claim` acceptance at `2026-11-28-v2`.
- No Company Admin legal acceptance record and no driver privacy/EULA record appeared in this register query.
- The inspected email marketing consent event table returned no events.

These counts are limited to the current staging register and do not prove that no other client-side or source-system acceptance exists. They do show that the register alone cannot demonstrate current, version-specific Terms, EULA and POPIA acceptance for all three app roles.

**Legal gate:** reconcile the live legal documents and their version identifiers with the signup/booking acceptance flow, ensure Customer, Driver and Company Admin records are captured distinctly, distinguish true checkbox/scroll acceptance from metadata backfill, and test export/audit retrieval. Do not backfill or alter legal records without a reviewed migration and explicit approval. Marketing consent must remain separate, optional and demonstrably affirmative; a missing event is not consent.

## 13. Supabase migration-lineage reconciliation (read-only, 2026-12-29)

The repository migration directory on `integration/january-2027-beta-20261226` was compared with the staging Supabase migration ledger. This was a read-only comparison; no migration was applied, repaired, deleted, or marked as applied.

Observed counts:
- Repository migration files: 121.
- Staging migration ledger rows: 200, with 197 distinct migration names.
- Three migration names appear twice in the live ledger: `encrypt_complete_driver_bank_details`, `driver_offer_capacity_confirmation_and_defer`, and `atomic_admin_dispatch_assignment`. The duplicate rows have distinct version identifiers; no duplicate version identifiers were returned.
- 100 distinct live-ledger migration names have no exact normalized filename match in the repository directory.
- 23 distinct repository migration names have no exact name match in the live ledger.
- 81 repository files whose normalized names do match a live-ledger name have a filename timestamp different from the ledger version.

Examples of live-ledger names without a matching repository filename include `driver_earnings_and_payouts`, `settle_driver_earnings_on_payment_confirmation`, `queue_verified_paystack_delivery_payouts`, `enqueue_cash_delivery_payouts_after_reconciliation`, `automatic_delivery_payout_batch_worker`, `atomic_failed_delivery_reassignment_route_lock`, and `create_swifthaul_support_agent_access`. Examples of repository-only names include `harden_paystack_driver_payout_reversals`, `delivery_event_inbox_producers`, and `driver_learning_centre_atomic_audit`.

The repository also contains an imported-source provenance record pointing to an older source snapshot. Therefore, filename comparison alone cannot determine whether each difference is a legitimate rename, a squashed/consolidated migration, a historical migration removed from source control, or an unapplied repository-only migration. Do not infer that missing files should be replayed, or that repository-only files should be applied.

**Migration release gate:** before any further database migration:
1. Recover the complete migration history and source commits that produced the currently deployed schema.
2. For every ledger-only migration, locate its exact SQL from the original source commit, archived deployment artifact, or approved schema history; record whether its effects are still present.
3. For every repository-only migration, verify whether it was intentionally held back, superseded, or applied under another ledger name.
4. Resolve duplicate migration names and timestamp drift with an explicit, reviewed mapping; do not rewrite the live ledger to make it resemble the repository.
5. Compare the relevant live function/table/constraint definitions with the proposed migration's before/after state, including payout claims, cash-liability guards, fleet payout consumption and Paystack failure handling.
6. Produce a reviewed baseline/reconciliation report and a dry-run plan before requesting separate approval for any migration.

Until this gate is complete, the database migration lineage is **unreconciled** and the beta remains on HOLD for payout/cash-control changes. Existing draft PRs are documentation/source-review artifacts only; none authorizes database writes or deployment.

## 14. Imported migration source recovered and compared (read-only, 2026-12-29)

The provenance file `source/SOURCE-REVISION.md` identifies the original source repository `Bongat061-SwiftHaul-SA/swifthaul-sa`, branch `fix/mandatory-prdp-all-delivery-drivers-20261218`, exact commit `839722074891f9c0b543648fb19b8fceaf25925d`. The original migration directory at that exact commit was retrieved and compared with `source/supabase/migrations` on the integration branch.

Results:
- The original source snapshot contains 108 SQL migration files.
- All 108 filenames exist in the imported staging migration directory and all 108 Git blob hashes match exactly. The imported baseline is therefore recoverable and the imported files have not drifted from that provenance commit.
- The staging integration branch contains 13 additional migration files added after the imported snapshot.
- Nine of those 13 later files have exact migration-name matches in the live Supabase ledger; four have no exact ledger-name match. The capacity-confirmation migration name appears twice in both the later source files and the ledger, with two different versions.
- Of the 108 original source migration names, 89 have exact name matches in the live ledger and 19 do not. For 77 of those 89 name matches, the ledger version timestamp differs from the source filename timestamp.
- The live ledger has 197 distinct names across 200 rows. Three names are duplicated under different version identifiers. One hundred distinct live-ledger names do not have an exact normalized filename in the current staging migration directory.

The 19 original source migration names without exact ledger-name matches are:
`add_auth_driver_dispatch_and_delivery_proof`, `lock_down_internal_definer_functions`, `secure_driver_portal_signup`, `capture_driver_signup_details`, `add_payfast_wallet_loan_repayments`, `award_premium_driver_delivery_rewards`, `verified_payfast_driver_membership_activation`, `serialize_premium_reward_funding`, `customer_settings_private_photos`, `driver_premium_insurance_benefits`, `driver_insurance_dispatch_claims`, `customer_booking_terms_acceptance`, `order_chat_and_driver_sos`, `delivery_ratings_performance`, `sars_tax_documents`, `paystack_refund_records`, `paystack_driver_payout_records`, `customer_dash_rewards`, and `harden_paystack_driver_payout_reversals`.

### Cash and payout migration mapping examples

The source-to-ledger name matches for several relevant migrations have different timestamps, including:
- `harden_driver_payout_request_concurrency`: source filename version `20261104000600`, ledger version `20261106130220`.
- `include_premium_rewards_in_driver_payout_balance`: source `20261104001100`, ledger `20261106130238`.
- `driver_cash_collection_reconciliation`: source `20261108010000`, ledger `20261107235657`.
- `harden_driver_cash_deposit_proof`: source `20261111160000`, ledger `20261111135006`.
- `encrypt_driver_payout_request_accounts`: source `20261130010000`, ledger `20261119164844`.
- `driver_cash_exact_balance`: source `20261129200000`, ledger `20261129020340`.
- `get_driver_payout_available_balance`: source `20261130020000`, ledger `20261129230636`.

The live ledger also contains payout/cash-related names that have no exact migration filename in the imported 108-file snapshot, including `driver_earnings_and_payouts`, `settle_driver_earnings_on_payment_confirmation`, `fleet_owner_portal_and_split_earnings`, `queue_verified_paystack_delivery_payouts`, `enqueue_cash_delivery_payouts_after_reconciliation`, `allow_delivery_payout_batches`, and `automatic_delivery_payout_batch_worker`. These may represent migrations from a different historical source lineage or migrations whose source was not included in the imported snapshot. Their effects must be verified against the current live schema and functions; the ledger name alone is not their SQL.

**Interpretation:** we have established the exact imported source baseline, but not yet reconstructed the full SQL history that produced staging. The timestamp drift and ledger-only migrations remain unresolved. The 19 name mismatches must not be treated as unapplied without checking for renamed/squashed equivalents; likewise, ledger-only names must not be treated as safely reproducible without recovering their exact SQL.

**Next read-only reconciliation step:** inspect the exact SQL definitions of the relevant live payout/cash functions, triggers, constraints and queue consumers, and compare them with the recovered source migration files and deployed Edge Function versions. Produce a per-object source/ledger/live-state matrix. No migration should be generated or applied until that matrix is reviewed and a baseline is approved.

## 15. Live payout and cash-control object matrix (read-only, 2026-12-29)

The live staging PostgreSQL function, trigger and table definitions were queried directly. This is a read-only source-of-truth check; no function, trigger, table or row was changed.

### Ordinary delivery payout queue

- `enqueue_reconciled_cash_delivery_payouts()` is triggered by insertion of a `cash_deposit_reconciled` row in `driver_cash_clearing_ledger`. It takes the per-driver advisory transaction lock and enqueues eligible cash deliveries only when the calculated balance is exactly zero (`v_outstanding <> 0` returns without enqueueing). This is a useful enqueue-time guard.
- `claim_driver_delivery_payout_batch(driver, queue_id)` takes the same per-driver advisory transaction lock and rechecks driver status, onboarding, current approved PrDP, bank details, eligible delivered/paid/non-refunded bookings, proof-of-delivery PIN and open payout requests.
- However, the final claim currently holds only when `v_cash_balance > 0`. A negative non-zero balance therefore passes this cash check. A missing/read-failure balance cannot be treated as zero safely. This does not satisfy the required exact-zero fail-closed invariant.
- The queue worker hook is attached to `driver_delivery_payout_queue` and invokes the deployed `driver-delivery-payout-worker` Edge Function. The claim creates an approved payout request, reserves the earnings ledger amount and moves queue rows to `initiating`; the worker subsequently handles the provider transfer. Do not test by invoking the trigger or worker against live staging records.

### Fleet payout path

- `settle_driver_delivery_earning(waybill)` verifies delivered/paid/non-refunded booking state and recipient PIN proof, then creates driver/fleet earning ledger records and queued `fleet_payout_transfers` for contracted fleet arrangements.
- The live trigger inventory for `fleet_payout_transfers` returned no cash-liability guard or payout-worker trigger. The existing `guard_driver_payout_cash_liability()` trigger is attached only to `driver_payout_requests`; it is not attached to `fleet_payout_transfers`.
- The manual payout-request guard also blocks only when cash liability is positive (`v_outstanding > 0`), rather than any non-zero balance.
- No dedicated fleet payout consumer/worker was found in the inspected deployed Edge Function inventory. The fleet transfer queue therefore has no verified final-claim control in the inspected live implementation.

### Required corrective design (not implemented)

1. Keep the per-driver lock and make the final claim calculate cash liability under that same lock. Permit payout only when the ledger balance is successfully read and is exactly zero; positive, negative, NULL/unavailable or query failure must hold.
2. Apply that exact-zero check to every ordinary payout path, including manual/admin and automatic delivery payouts, without introducing a parallel payout reservation or transfer path.
3. Identify and verify the intended fleet transfer consumer. Its final claim must atomically lock the driver, recheck exact-zero cash liability, validate transfer eligibility/idempotency, and only then reserve/claim the existing fleet transfer.
4. Ensure queue enqueue, claim, retry and provider callback paths cannot bypass or weaken the final guard. Preserve existing payout reservations, provider idempotency and replay-safe status handling.
5. Add mock-only tests for positive, negative, zero, missing/unreadable cash balance; concurrent receipt/deposit vs payout claim; retry/replay; and fleet/ordinary paths. Assert no provider call occurs for any held case.

**Release decision:** ordinary automatic payout has an enqueue-time exact-zero check but an incomplete final claim check; the fleet payout path lacks a verified final-claim cash guard and consumer. Both remain beta blockers. This section is a read-only finding and design requirement, not an implementation or approval to migrate/deploy.


## 16. Payout migration-source and live-object reconciliation (read-only, 2026-12-29)

A second pass compared the actual SQL files present in the integration branch's current `source/supabase/migrations` directory with the live migration ledger and live PostgreSQL objects. The live ledger confirms that the following migration names are recorded: `driver_earnings_and_payouts`, `settle_driver_earnings_on_payment_confirmation`, `fleet_owner_portal_and_split_earnings`, `queue_verified_paystack_delivery_payouts`, `enqueue_cash_delivery_payouts_after_reconciliation`, `allow_delivery_payout_batches`, and `automatic_delivery_payout_batch_worker`. This confirms ledger history entries, not that their original SQL is present in the current source tree or that the current runtime matches the intended design.

### Recovered source SQL reviewed

- `20261104000600_harden_driver_payout_request_concurrency.sql`: creates a partial unique index for one open payout request per driver and serializes `request_driver_payout` with a per-driver advisory transaction lock. It reserves earnings in the ledger. This source version does not check the driver's cash-clearing balance; the live trigger guard is a separate control and currently blocks only positive balances.
- `20261112010000_fleet_owner_portal_and_split_earnings.sql`: creates fleet, vehicle, contract, wallet-ledger and `fleet_payout_transfers` tables. Its delivery trigger creates queued transfer rows for fleet-owner and driver beneficiaries. The migration defines no transfer-claim worker, no trigger on `fleet_payout_transfers`, and no final cash-liability check before a transfer is claimed.
- `20261129200000_driver_cash_exact_balance.sql`: adds the authenticated driver's exact cash-held-balance read RPC. It corrects the app's limited activity-feed balance display; it does not harden payout claims or create a fleet transfer consumer.

The source SQL and live definitions are not identical in every respect: the live fleet settlement function is now `settle_driver_delivery_earning(waybill)`, while the recovered fleet migration originally defines a booking-delivery trigger function `credit_driver_earning_on_delivery()`. This indicates subsequent evolution, but the intervening authoritative SQL needs to be recovered before a reliable migration replay or source reconstruction can be claimed.

### Live trigger/consumer inventory

- Live `driver_cash_clearing_ledger` has the `enqueue_cash_delivery_payouts_after_reconciliation` trigger, which invokes `enqueue_reconciled_cash_delivery_payouts()` after a cash-deposit reconciliation event.
- Live `driver_delivery_payout_queue` has both the admin-event trigger and `driver_delivery_payout_worker_hook`; the latter invokes the ordinary `driver-delivery-payout-worker` path.
- Live `driver_payout_requests` has `guard_driver_payout_cash_liability`.
- The read-only trigger inventory returned no trigger on `fleet_payout_transfers`. The inspected active Edge Function inventory includes `driver-delivery-payout-worker` v9 but no clearly identified fleet-transfer worker. No fleet consumer should be assumed from the existence of the queue table or its queued rows.

### Reconciliation status and next evidence required

The ledger entries are present, but the current source directory does not provide a complete, authoritative SQL chain for the later queue/worker migrations. Before implementation, recover the exact SQL for the ledger entries above from the original migration commits or another authenticated source snapshot, then compare each migration's effects with the live function definitions, trigger bindings, table constraints, and deployed worker versions. In particular, identify the intended fleet-transfer consumer and its provider idempotency/retry contract. Do not reconstruct missing migration SQL from current database definitions and present it as historical source.

**Current release decision remains HOLD.** The exact-zero final-claim gaps remain confirmed; no database writes, migrations, worker invocations, provider calls, payouts, or deployments were performed in this review.


## 17. Upstream Git-history recovery result (read-only, 2026-12-29)

The original upstream repository tree at the provenance commit `839722074891f9c0b543648fb19b8fceaf25925d` was inspected directly. The exact source SQL for the following two migrations is present in that immutable tree and was retrieved by blob:

- `20261104000600_harden_driver_payout_request_concurrency.sql` (blob `9262a2cc44f67cf114a84480ff1d3b6db62889bb`): per-driver advisory lock, one-open-request partial unique index, driver/amount/bank validation, earnings reservation, and service-role-only execution. No cash-clearing balance check is present in this source migration.
- `20261112010000_fleet_owner_portal_and_split_earnings.sql` (blob `b9fceae153e6fc22d9fb88adbb886b138fcdec38`): creates fleet/contract/wallet/transfer tables and a delivery trigger that queues fleet-owner and driver transfer rows. No transfer claim function, payout worker, fleet-transfer trigger, or final cash-liability check is defined in this migration.

The exact cash-balance RPC migration is also present at blob `022eeb825b1dab2c8950dd193775ae28c000bb4b`; it exposes the authenticated driver's exact cash-held balance and is not a payout claim guard.

The upstream GitHub commit-history endpoint returned one commit for the manual payout-concurrency migration (`635f1b1f7fd1220d5362259fcc0641d49c910879`) and no path-history result for the fleet migration or the searched worker path. This does not invalidate the recovered tree/blob content, but it means the path-history endpoint did not provide a complete chain of later edits. Searches of the upstream default-branch code index also did not locate the ledger-only names `driver_earnings_and_payouts`, `settle_driver_earnings_on_payment_confirmation`, `queue_verified_paystack_delivery_payouts`, `enqueue_cash_delivery_payouts_after_reconciliation`, `automatic_delivery_payout_batch_worker`, or `allow_delivery_payout_batches`.

**Evidence boundary:** the recovered files prove what the two named source migrations contain; they do not recover the exact SQL for the six ledger-only migration names above. Those six remain unresolved historical artifacts. Do not reconstruct their historical SQL from current database definitions or infer that a worker exists from a migration name. Continue with object-by-object live-definition and deployed-consumer evidence, and keep any corrective work as a reviewed new change rather than replaying reconstructed history. No database or provider action was performed.


## 18. Ledger-only payout migration mapping to live objects and consumers (read-only, 2026-12-29)

A read-only pass mapped the payout-related migration ledger entries to current PostgreSQL objects, triggers and active Edge Functions. Migration versions below are the versions returned by the live Supabase migration ledger. This maps current runtime state; it does not recover the original SQL for ledger-only migration artifacts.

| Live ledger version/name | Current object evidence | Consumer / runtime evidence | Remaining concern |
|---|---|---|---|
| `20261106130208 driver_earnings_and_payouts` | `driver_earnings_ledger`, `driver_payout_requests`, `request_driver_payout`, `review_driver_payout`; later encrypted request variants also exist | `driver-payouts` v41 and `paystack-driver-payout` v27 are active; admin UI paths exist in the repository | Several historical payout APIs coexist. The active path and permitted caller for each must be documented before consolidating or changing them. |
| `20261122150124 settle_driver_earnings_on_payment_confirmation` | Current settlement is `settle_driver_delivery_earning(waybill)`; it requires delivered, paid, non-refunded booking and recipient PIN proof, then records driver/fleet earning splits | Called by `credit_driver_after_booking_payment` on booking payment/driver changes and by two delivery-status trigger functions | Current live settlement is evolved from the recovered earlier fleet trigger function. Two delivery-status triggers call the same idempotency-guarded settlement function; confirm whether both are intentionally retained. |
| `20261218185809 queue_verified_paystack_delivery_payouts` | `enqueue_verified_paystack_delivery_payout()` is attached after insert to `driver_earnings_ledger`; it requires delivered/paid/non-refunded booking, completed ZAR Paystack payment and recipient PIN proof, then inserts `driver_delivery_payout_queue` | Queue rows are consumed by the ordinary delivery payout worker path | Enqueue eligibility is checked, but final cash liability must still be checked atomically at claim. |
| `20261218190745 enqueue_cash_delivery_payouts_after_reconciliation` | `enqueue_reconciled_cash_delivery_payouts()` is attached after a reconciled cash ledger event; it serializes by driver and enqueues cash deliveries only at exact zero | Enqueues into the same `driver_delivery_payout_queue` | Enqueue-time exact zero is not sufficient; final claim must independently enforce exact zero. |
| `20261218191224 allow_delivery_payout_batches` | `claim_driver_delivery_payout_batch(driver, queue_id)` locks by driver, validates driver/PrDP/bank/delivery evidence, reserves earnings and moves queue rows to `initiating` | Called by `driver-delivery-payout-worker` v9 | Final claim currently blocks only `v_cash_balance > 0`; negative non-zero balance passes. The aggregate uses `coalesce(sum(...),0)`, so an exact-zero policy must also distinguish an actual zero from a failed/unavailable read. |
| `20261218200604 automatic_delivery_payout_batch_worker` | `driver_delivery_payout_worker_hook` fires on queue insert/status updates and invokes `invoke_driver_delivery_payout_worker()` | Active `driver-delivery-payout-worker` v9 verifies the internal signature, calls the claim RPC, creates the Paystack recipient/transfer, and updates payout/queue records | Worker is ordinary delivery-queue-only; it contains no fleet transfer handling. It trusts the claim RPC for cash gating. Provider initiation happens after the claim. |

### Additional live-path findings

- The active `paystack-driver-payout` v27 manual transfer path explicitly returns an error when its cash-ledger read fails, which is fail-closed for read errors. However, it rejects only `outstandingCash > 0`; a negative non-zero balance passes. This check is outside the per-driver SQL advisory-lock claim transaction and therefore is not an atomic final claim guard.
- The live `guard_driver_payout_cash_liability()` trigger is attached to `driver_payout_requests` only and its current comparison is positive-only. It does not protect `fleet_payout_transfers`.
- The active `driver-delivery-payout-worker` v9 has no reference to `fleet_payout_transfers`; neither `driver-payouts` v41 nor `paystack-payouts` v26 contains a fleet transfer consumer. The inspected active payout/cash Edge Function inventory therefore contains no verified fleet transfer worker.
- The current `settle_driver_delivery_earning(waybill)` inserts `queued` rows into `fleet_payout_transfers` for fleet-owner and driver beneficiaries. The live trigger inventory has no trigger on that table, and no corresponding active worker was found. A queued row is therefore not evidence that a transfer will be claimed or settled.
- The ordinary queue has a clear chain: earning/cash reconciliation event -> `driver_delivery_payout_queue` -> claim RPC -> `driver-delivery-payout-worker` v9 -> Paystack. The fleet queue has no verified continuation after insertion.

### Corrective implementation requirements (not implemented)

1. Use a single per-driver lock and an exact-zero cash liability read in the final claim transaction for manual/admin and automatic ordinary payouts. Only a successfully read balance equal to zero may proceed; positive, negative, NULL, unavailable and query-error cases must hold.
2. Make all active payout entry points use that same guarded claim/reservation path or prove an equivalent atomic guard. The current manual Edge Function read is not sufficient because it is outside the SQL claim lock.
3. Decide whether the two live delivery-status triggers are both needed; retain the settlement function's idempotency guarantees if simplifying them.
4. Do not invent a fleet worker or route fleet rows through the ordinary driver queue without a reviewed beneficiary, recipient, cash-liability, idempotency, retry and provider-callback contract. Design and test the fleet claim path separately against existing `fleet_payout_transfers` rows.
5. Mock-only tests must prove positive/negative/zero/missing/unreadable balances, concurrent cash receipt/deposit vs claim, duplicate/replayed queue events, provider initiation failure, callback replay, and fleet beneficiary claims. Assert that held cases never call Paystack.

**Release decision:** the ordinary automatic queue has an identifiable worker but an incomplete final cash guard; the manual transfer path also uses positive-only cash logic outside the claim lock; the fleet transfer queue has no verified worker/claim consumer. These are confirmed beta blockers. No live SQL was changed, no function or worker was invoked, and no provider call or payout was initiated.


## 19. Corrective payout design and mock-only acceptance plan (proposed, 2026-12-29)

This section converts the confirmed payout gaps into an implementation contract. It is a design/test specification only. It does not add runtime code, create a migration, alter staging data, call Paystack, or authorize deployment.

### 19.1 Non-negotiable invariants

1. **One serialization boundary per driver.** Every payout claim (manual/admin ordinary, automatic delivery, and any future fleet transfer) must acquire the same canonical per-driver transaction lock before reading cash liability or reserving/claiming earnings. Reuse the existing lock key and ordering; do not introduce a second lock scheme.
2. **Exact zero, not positive-only.** A claim proceeds only when a successful, authoritative ledger read returns a numeric balance exactly equal to zero cents. Positive and negative non-zero balances both hold.
3. **Unknown is not zero.** Missing balance evidence, NULL, malformed/non-numeric values, query errors, timeout, or unavailable ledger data must fail closed. A successful aggregate over no ledger rows must not silently become zero unless the approved accounting contract explicitly establishes that an empty ledger is a valid zero balance; until then, classify it as missing evidence and hold.
4. **Check and claim are atomic.** The lock, cash-ledger read, eligibility checks, idempotency check, earnings reservation/transfer claim and state transition must occur in one database transaction. No Edge Function preflight read may be treated as the final guard.
5. **No provider side effect before a successful claim.** Paystack recipient/transfer calls occur only after the transaction returns a uniquely claimed, durable payout attempt. Held, conflicted, retried, or ambiguous claims must not reach the provider.
6. **Preserve the existing payout accounting.** Reuse the current payout request, earning reservation, queue, provider reference, signed callback and reversal/reconciliation records. Do not create a parallel balance or payout ledger.
7. **Idempotent retries.** A retry returns or resumes the existing attempt for the same business key; it must not create a second reservation, provider reference or transfer. A provider timeout after request submission is ambiguous, not proof of failure; verify by the same reference before retrying.
8. **Fleet is a separate contract.** Do not process `fleet_payout_transfers` through the ordinary driver queue. First define beneficiary identity, recipient ownership, split/rental semantics, cash-liability attribution, provider reference, retry/reversal and callback ownership. Until then, fleet rows remain held and no transfer is attempted.

### 19.2 Proposed transaction boundaries

**Ordinary automatic delivery payout**

- Keep the existing queue as the source of eligible completed delivery earnings.
- The worker requests a claim; the database function takes the canonical driver lock and validates the queue row, current driver/PrDP/bank eligibility, delivery/payment/refund/PIN evidence, existing payout attempts, and cash liability.
- The cash read must return an explicit, successfully computed integer-cent balance of exactly zero. The function must distinguish a real zero from no ledger evidence, NULL, or a failed read.
- In the same transaction, reserve the earning amount and move only the selected queue row(s) into the existing claimed/initiating state with a stable idempotency key.
- Only after commit may the worker call Paystack. If the claim is held or conflicted, return a typed non-retryable/hold result and make no provider call. If the claim result is uncertain, query the durable claim by its idempotency key; do not guess or issue another transfer.

**Manual/admin ordinary payout**

- Remove the Edge Function's cash-ledger preflight as an authorization decision. It may display a balance for information, but it cannot authorize transfer.
- The approved payout request must be claimed/reserved through a database transaction using the same per-driver lock and exact-zero cash check as the automatic path.
- Validate request ownership, approval state, amount, bank-detail version, and prior transfer attempts inside that claim transaction. Reserve once and return a durable attempt/reference.
- The Edge Function may call Paystack only with the returned claim token/attempt. It must not independently insert a second reservation or bypass the claim after a timeout.
- A stale approval, duplicate request, already-pending/successful attempt, or failed cash read must produce no provider call.

**Fleet transfer queue**

- Keep fleet transfers on HOLD pending a separate reviewed worker/claim specification.
- Before implementation, map each queued transfer to the actual payable beneficiary, driver user ID (where applicable), fleet owner, approved recipient/bank record, source earning split, cash-liability owner and reconciliation rules.
- The eventual claim must lock every relevant driver liability in a deterministic order, prove the applicable liability is exactly zero, claim the specific existing transfer row idempotently, and persist a provider reference before any provider call.
- If a fleet transfer can involve more than one driver or liability owner, the transaction must lock/check all of them; checking only the fleet owner or only the driver is insufficient.
- No worker, trigger, scheduled job or manual admin path may initiate a transfer from an unclaimed or held row.

### 19.3 Mock-only test architecture

- Unit-test the claim decision with a deterministic fake ledger reader and fake provider client. The fake provider records calls in memory and never uses network access.
- Exercise SQL transaction behavior in an isolated disposable local database/test schema or an approved Supabase development branch only after cost and branch approval. Do not point integration tests at the shared staging database.
- Use synthetic driver, payout request, queue and fleet-transfer identifiers. Use no real bank details, credentials, customer/driver contact details or Paystack references.
- Inject read errors and transaction conflicts at the database boundary. Assert rollback leaves no reservation, claimed row, payout record or provider call.
- Keep tests independent of real FCM, email, WhatsApp, Paystack and live webhook endpoints. Provider callbacks are fixture payloads passed to local handler logic.

### 19.4 Required acceptance matrix

| Case | Starting condition / injected event | Expected database result | Expected provider calls |
|---|---|---|---:|
| Ordinary positive liability | Cash balance +1 cent | Claim held; no reservation | 0 |
| Ordinary negative liability | Cash balance -1 cent | Claim held; no reservation | 0 |
| Ordinary exact zero | Ledger has valid, balanced entries totaling 0 | One durable claim and one reservation | At most 1 |
| Missing liability evidence | No ledger rows / no authoritative balance row | Held pending accounting decision | 0 |
| NULL or malformed balance | Balance result is NULL or not an integer-cent value | Claim held; transaction rolled back | 0 |
| Cash read error | Ledger query raises/returns error | Claim held; transaction rolled back | 0 |
| Concurrent cash receipt | Cash receipt commits while payout claim competes for the same driver lock | One serial order; payout may proceed only if final locked balance is exactly zero | 0 or 1 |
| Concurrent cash deposit/reconciliation | Reconciliation competes with payout claim under the same lock | No stale-balance claim; final balance governs | 0 or 1 |
| Duplicate queue event | Same queue/business idempotency key delivered twice | One claim/reservation/attempt | At most 1 |
| Worker retry after timeout | Existing attempt is initiating/pending and provider result is unknown | Reuse/verify same reference; no second attempt | No more than one transfer initiation |
| Provider initiation fails definitively | Claim exists; fake provider returns definitive rejection | Existing attempt transitions through current failure/release policy exactly once; no duplicate reservation | 1 |
| Provider initiation times out | Claim exists; fake provider outcome is ambiguous | Keep attempt pending/uncertain; verify same reference before retry | No second initiation until resolved |
| Callback replay | Same signed success/failure/reversal fixture delivered repeatedly | One final ledger/state effect; replay acknowledged idempotently | 0 additional |
| Out-of-order callback | Failure/reversal arrives after a terminal success, or success after a terminal failure | Apply existing transition policy; never downgrade a terminal success or double-credit | 0 additional |
| Manual/admin positive or negative liability | Approved request but balance is non-zero | Request remains approved/held; no reservation or transfer attempt | 0 |
| Manual/admin exact zero | Approved request, valid evidence, no prior active attempt | One atomic claim/reservation; durable reference | At most 1 |
| Manual/admin race | Two admins/workers claim same request concurrently | Exactly one winner; loser receives conflict/existing attempt | At most 1 |
| Fleet positive/negative/missing liability | Any fleet transfer row with non-zero or unknown applicable driver liability | Row remains queued/held; no claim | 0 |
| Fleet exact zero, unresolved beneficiary | Cash is zero but beneficiary/recipient contract is incomplete | Held for configuration; no claim | 0 |
| Fleet duplicate claim | Same fleet transfer is claimed twice concurrently | One claim only after fleet contract is approved | At most 1 |

For the concurrent receipt/deposit tests, the assertion is not that payout always loses. The assertion is that both operations serialize on the same canonical lock and the payout decision uses the balance after whichever operation commits first. A stale pre-lock or Edge Function balance must never authorize the claim.

### 19.5 Implementation sequencing and release gates

1. Recover and review the authoritative SQL for the current live claim function and the manual payout request/reservation path. Record exact function signatures, lock key, row locks, grants, trigger dependencies and rollback behavior before changing them.
2. Write isolated tests for the exact-zero helper/decision and transaction rollback. Prove positive, negative, zero, missing, NULL and read-error behavior before wiring any provider worker.
3. Implement the ordinary automatic final-claim guard first, preserving its queue, reservation and worker contracts. Add concurrency and idempotency tests.
4. Refactor manual/admin ordinary payouts to call the same atomic claim boundary; remove the Edge Function's positive-only check as an authorization mechanism. Preserve existing signed webhook finality and reversal behavior.
5. Separately document and test fleet beneficiary/liability semantics. Do not implement a fleet worker until this contract is approved and its own claim/idempotency/provider lifecycle is testable.
6. Run static checks and mock-only tests on a dedicated feature branch. Review migration provenance and grants; then prepare a draft PR. A migration or Edge Function deployment requires separate explicit approval.
7. Re-run read-only staging verification after an approved deployment, then use synthetic sandbox-only test accounts and a controlled provider sink. Device/live payout testing is a separate approval gate.

**Exit criteria:** every ordinary claim path proves a successful exact-zero read under the canonical driver lock; held/unknown cases leave no reservation and make zero provider calls; concurrent/replayed operations are idempotent; fleet transfers remain blocked until their independent claim contract and consumer are proven. Until those conditions are met and reviewed, the payout/cash release gate remains **HOLD**.



## 20. Exact live payout claim and provider-path review (read-only, 2026-12-29)

The current staging database function definitions and active Edge Function source were retrieved directly. This section records the exact live behavior found; it does not change functions, invoke workers, or call providers.

### 20.1 Automatic delivery claim — live SQL

Live signature: `public.claim_driver_delivery_payout_batch(p_driver_user_id uuid, p_trigger_queue_id uuid) returns jsonb`.

- The function is `SECURITY DEFINER`, uses an empty search path with schema-qualified references, and its current ACL grants execution to `service_role` (and owner `postgres`), not `anon` or `authenticated`.
- It acquires `pg_advisory_xact_lock(hashtextextended(driver_uuid::text, 0))`, checks the trigger queue row, driver account/profile, approved unexpired PrDP, and encrypted bank details.
- It reads cash liability using `coalesce(sum(amount_cents),0)` and blocks only when `v_cash_balance > 0`. A negative balance therefore passes. No cash-ledger rows also become zero; a successful query returning no rows is not distinguished from an authoritative zero.
- It then locks eligible queue rows with `FOR UPDATE SKIP LOCKED`, creates an approved `delivery_auto` payout request, inserts the payout reservation, marks queue rows `initiating`, and returns `ready`.
- These claim and reservation operations are in one SQL function/transaction. The exact-zero policy and missing-evidence distinction are the gaps; the existing lock and atomic reservation are valuable controls to preserve.

### 20.2 Manual/admin request and approval — live SQL

- Live `request_driver_payout` signature is the encrypted-account variant with `p_account_number_aesgcm` and `p_account_number_last4`. It takes the same per-driver advisory transaction lock, validates the driver and request fields, checks for another open request, reserves earnings, and inserts the payout request.
- The request function itself does not read `driver_cash_clearing_ledger`. The attached `guard_driver_payout_cash_liability` trigger acquires the per-driver advisory lock and reads the ledger, but uses `coalesce(sum(...),0)` and blocks only when the result is positive. Negative and absent-ledger cases pass.
- Live `review_driver_payout` locks the payout-request row. Approval and manual-paid status changes cause the trigger to execute, but the trigger remains positive-only. The function does not independently implement an exact-zero check.
- The manual Edge Function `paystack-driver-payout` v27 reads cash-ledger rows outside the SQL claim transaction, fails closed on query error, and blocks only `outstandingCash > 0`. It then creates a Paystack recipient/attempt, writes a payout reservation if needed, and initiates the transfer. Thus a negative balance passes, and the read is not serialized atomically with cash receipt/deposit or request claim.
- The manual Edge Function verifies transfer state against Paystack and forwards a locally signed event to the webhook for reconciliation. Preserve this existing finality path; the corrective change should move authorization/reservation into the atomic claim, not bypass the signed webhook.

### 20.3 Automatic worker — live deployed v9

- The active `driver-delivery-payout-worker` v9 verifies an internal signature and calls the automatic claim RPC before reading bank details or calling Paystack. It requires a `sk_test_` key.
- After claim, it validates/decrypts bank details, resolves the South African bank/account name, creates a recipient, inserts an `initiating` payout record, and calls Paystack transfer.
- The worker uses a stable reference derived from the payout request and a fixed attempt suffix. It does not visibly verify an ambiguous transfer outcome by that reference before retrying.
- Its catch/failure handler marks initiating/pending payout records and queue rows failed. A timeout or connection loss after Paystack accepted a transfer can be ambiguous; marking it failed without a same-reference verification/recovery step risks a later duplicate initiation or an inconsistent local/provider state.
- The worker's current deployed source was available from the live Edge Function inventory; a corresponding source file was not found at the previously checked `source/supabase/functions/driver-delivery-payout-worker/index.ts` path in the integration branch. Treat source/deployed parity as unresolved until the authoritative tracked source path is identified.

### 20.4 Corrective design refinements

1. Preserve the automatic claim's canonical advisory lock, queue-row locks, eligibility checks, atomic request creation and earning reservation. Change only the liability decision initially: exact numeric zero from an authoritative read is the sole pass state; negative, positive, NULL, missing evidence and query failure hold.
2. Confirm whether an empty cash ledger is a legitimate accounting zero or missing evidence. Do not encode `coalesce(sum(...),0)` as a fail-closed zero until the accounting owner explicitly approves that semantic. Prefer a dedicated authoritative balance/ledger contract that can distinguish no activity from unavailable evidence.
3. Add the same exact-zero read to the manual request/approval claim boundary under the canonical driver lock. The Edge Function's REST read must become informational only and must never authorize a transfer.
4. The manual claim must own the attempt idempotency key and reservation before any recipient/transfer provider side effect. Two concurrent admin requests must yield one claim and one provider initiation at most.
5. For both workers, treat transport timeout after transfer submission as **unknown**, not failed. Persist/retain the same reference and attempt as uncertain/pending; verify that exact reference before deciding whether a retry is safe. Never mint a new reference merely because the client timed out.
6. Keep current Paystack test-key staging restriction and signed webhook as final status authority. Provider fakes must record calls and simulate accepted-then-timeout, definitive rejection, delayed verification, callback replay and out-of-order callback without network access.
7. Recover/track the deployed automatic worker source in the main staging repository before implementation. Do not edit a guessed path or treat the deployed v9 code as source-controlled parity.

### 20.5 Additional mock acceptance cases

| Case | Injected behavior | Required outcome |
|---|---|---|
| Automatic claim: negative cash | Ledger sums to -1 cent | SQL claim returns held; no payout request/reservation; worker makes 0 provider calls |
| Automatic claim: empty ledger | No cash-ledger rows | Hold until empty-ledger zero semantics are approved; 0 provider calls |
| Automatic claim: real zero | Valid ledger evidence sums to exactly 0 | Existing atomic queue/request/reservation path may return ready |
| Manual request with negative cash | Request attempts while ledger is -1 cent | Trigger/claim rejects or holds; no payout request/reservation |
| Manual claim vs cash receipt | Receipt and claim contend on same driver lock | Claim uses serialized post-commit balance; no stale preflight approval |
| Automatic provider accepts then times out | Fake Paystack accepts reference but client receives timeout | Attempt remains unknown/pending; verify same reference; no second transfer initiation |
| Manual provider accepts then times out | Same as above for manual transfer | Same reference verification; no second attempt or reservation |
| Duplicate automatic worker trigger | Same queue ID and request replayed | One durable attempt; no second provider transfer |
| Worker record/queue persistence failure after provider acceptance | Fake provider accepts, local status update fails | Mark outcome uncertain; verify same provider reference; do not initiate again |
| Empty/missing/error balance source | Reader returns no row, NULL, malformed amount or error | Fail closed with zero provider calls |

**Release decision remains HOLD.** The automatic SQL claim and manual SQL/Edge Function paths both have positive-only cash checks. The manual check is outside the atomic claim boundary. The automatic worker also needs explicit accepted-then-timeout recovery tests. No live database writes, provider calls, worker invocations or deployments were performed in this review.


## 21. Tracked payout-worker source recovery and timeout-path review (2026-12-29)

The previously unresolved tracked-source location has now been identified. PR #152, branch `chore/paystack-runtime-remediation-20261229` (inspect its current head before relying on it), contains:

- `source/supabase/functions/driver-delivery-payout-worker/index.ts`
- `source/supabase/functions/paystack-driver-payout/index.ts`
- `source/tests/paystack-security-static-check.cjs`

The files were fetched from the PR #152 head. This establishes that a tracked candidate source exists in the remediation branch; it does **not** establish that it is merged into the integration branch or byte-for-byte identical to the active deployed functions. The PR #152 worker source has the ZA `/bank/validate` path and security checks, whereas the earlier live v9 review observed the generic `/bank/resolve` account-resolution path. Treat the branch as a proposed remediation, not deployed parity.

### 21.1 Newly confirmed automatic worker behavior in tracked candidate source

- The worker verifies its internal trigger signature and obtains the automatic payout claim before provider work.
- It requires a Paystack test key and sandbox mode, decrypts the account and verified identity material, checks the bank supports personal-account verification, calls `/bank/validate`, and requires explicit verified/account-holder/open/credit-capable results before recipient creation.
- It creates a payout record with a stable request-derived reference ending in `_1`, then submits the transfer.
- On any caught error, `failBatch` updates the payout record from either `initiating` **or `pending`** to `failed`, and likewise changes queue rows from `initiating` or `pending` to `failed`.
- Consequently, an accepted transfer followed by a lost response, or a local persistence error after provider acceptance, can be represented as failed even though the provider outcome is unknown. The fixed reference alone does not prevent a later duplicate if a retry creates another transfer attempt without first verifying that exact reference.

### 21.2 Newly confirmed manual worker behavior in tracked candidate source

- The manual Edge Function authenticates an active administrator, checks staging Paystack mode, and validates the South African personal bank account before recipient/transfer creation.
- Its cash preflight reads `driver_cash_clearing_ledger` through the service-role client outside the SQL request/approval claim transaction and rejects only when the sum is greater than zero. Negative non-zero totals therefore pass this preflight; the preflight is not a substitute for the shared atomic SQL guard.
- The manual transfer path writes an `initiating` record and earnings reservation before calling Paystack. It uses a new attempt-number suffix when no prior active/success record blocks the action. A transport exception from the provider call is not handled as a durable unknown outcome with a same-reference verification/recovery state.
- Its explicit `verify` action can query an existing reference and forward a locally signed reconciliation event to the webhook. That is useful recovery functionality, but the submission error path must preserve the attempt as uncertain and route it through verification rather than marking it failed or permitting a fresh attempt.

### 21.3 Required follow-up before runtime implementation

1. Compare the PR #152 candidate files against the current integration-branch files and the deployed function versions. Record exact commit/blob hashes and a line-level parity result for each function; do not infer deployment from PR presence.
2. Change automatic and manual provider submission state machines so transport timeout, connection reset, or local persistence failure after submission becomes an explicit `unknown`/reconciliation-required state. Do not mark it failed solely because the client did not receive a response.
3. Keep the same attempt reference immutable. A recovery worker/admin action must verify that reference with Paystack before any new attempt can be created. A verified not-found result must have a documented safe retry policy; temporary verification failure remains held.
4. Make terminal failure depend on authoritative provider evidence or a documented provider rejection that proves no transfer was accepted. Signed webhook reconciliation remains final authority for terminal success/failure/reversal.
5. Move manual payout authorization into the same per-driver atomic SQL claim/reservation boundary as automatic payouts. Require an authoritative exact-zero cash liability read under the canonical lock; positive, negative, NULL, missing/unavailable evidence and read errors all hold until accounting semantics are approved.
6. Add offline tests for accepted-then-timeout, accepted-then-local-write-failure, verification temporarily unavailable, same-reference success, same-reference definitive failure, duplicate webhook, duplicate worker trigger, and attempted new attempt while an earlier reference is unresolved. Provider fakes must assert zero real network calls.

**Status:** tracked candidate source recovered in PR #152; deployed parity and safe retry/recovery remain unproven. Payout release gate remains **HOLD**. This documentation update performs no migration, deployment, worker invocation, Paystack request or transfer.


## 22. Exact deployed-to-candidate source parity check (read-only, 2026-12-29)

The active Supabase function source was fetched directly from staging and compared as complete text against the corresponding tracked candidate files at PR #152 head `4c208ff69a684fdc65b02494a264dea78e44c5de`. The integration branch was also checked for the automatic worker path and manual payout file.

| Function | Active staging version | Tracked candidate at PR #152 | Integration branch | Exact text match |
|---|---:|---|---|---|
| `driver-delivery-payout-worker` | v9; deployed source digest `b5c1df9fe268c88ab673e69221ab53112586ba70b811927a3cc0a4e122bedfb4` | Present; Git blob `1c5b62177232ce2c25dc147e1ca68cf18f9a67ab`; 10,743 characters | File absent at the checked path | No; deployed 9,313 characters |
| `paystack-driver-payout` | v27; deployed source digest `feb9b8fc7ea6d21a3d9a09fe7f2b5dea4171c4aa498d29be92cc39ce627d3638` | Present; Git blob `bc62cfbe931599079892cbe4350a2668e381845e`; 16,198 characters | Present; Git blob `92773a33348f6701a267539349a1d3a50b12c371`; 13,924 characters | No; deployed 13,924 characters |

The complete source strings were compared, not just filenames or version labels. Neither PR #152 candidate is byte-identical to the active deployed function. The manual integration-branch file is also not byte-identical to the deployed source. The automatic worker remains absent from the integration branch at the expected path. This confirms **source/deployed parity is not established** and that the PR #152 candidate must not be described as deployed code.

### 22.1 Consequences and next safe action

1. Do not deploy PR #152 candidates as a presumed parity restoration; they contain substantive changes and are longer than the live files.
2. Recover the exact active deployed v9 and v27 source into a clearly labelled, provenance-recorded source snapshot or reconcile each difference against the PR #152 candidate. Keep the original deployed versions/digests in the review record.
3. Before any runtime patch, review the diff for bank validation, cash authorization, payout reservation, retry/attempt creation, error handling, and signed webhook finality. Preserve the live behavior not explicitly changed by an approved remediation.
4. The automatic worker's deployed v9 code still uses generic `/bank/resolve`; the candidate uses ZA `/bank/validate`. The manual deployed v27 and candidate differ in bank validation and payout state handling. These are material differences, not harmless formatting drift.
5. Keep the payout gate **HOLD** until source parity is reconstructed, exact-zero cash authorization is atomic across manual and automatic paths, and accepted-then-timeout recovery is proven with offline provider fakes.

**Safety:** read-only function retrieval and GitHub file comparison only. No Edge Function invocation, database write, provider request, deployment, migration, or payout occurred.


## 23. Paystack candidate CI scope and remaining acceptance gap (read-only, 2026-12-29)

PR #152 head `4c208ff69a684fdc65b02494a264dea78e44c5de` has one completed GitHub Actions run, **Validate Paystack staging security** (run `52263966435`), with its `static-security-checks` job and the step `Validate payout and webhook security guards` successful.

The workflow runs `source/tests/paystack-security-static-check.cjs`. It checks candidate source text for:

- ZA `/bank/validate`, enabled-for-verification bank listing, personal-account validation and account-holder/open/credit-capable assertions;
- absence of generic `/bank/resolve` in both candidate payout functions;
- encrypted identity failure guards and staging test-key/sandbox restrictions;
- internal worker signature verification using the service-role client; and
- webhook raw-body/signature/timestamp/domain guards.

This is useful static evidence, but it does **not** exercise provider submission/recovery behavior. The test has no fake Paystack transport, no injected accepted-then-timeout case, no local persistence-failure case, no same-reference verification assertions, no duplicate-trigger concurrency simulation, and no manual-vs-automatic atomic cash-claim test. It also does not prove that the candidate files match deployed v9/v27 (Section 22 confirms they do not).

### 23.1 Required additional offline test suite

Before candidate runtime code can be considered payout-safe, add a separate provider-adapter test suite with a deterministic fake transport and fake database boundary. Required assertions:

1. Provider definitively rejects before acceptance: terminal failure is allowed only when rejection semantics prove no transfer was accepted.
2. Provider accepts then client times out: durable status remains `unknown`/reconciliation-required; same reference is verified; no second `/transfer` call.
3. Provider accepts and local record update fails: state remains recoverable by reference; retry does not initiate another transfer.
4. Verification endpoint times out or returns processing: remain held; do not mint another reference.
5. Verification returns matching success/failed/reversed: reconcile through the established signed webhook path and verify amount, currency and reference matching.
6. Verification returns mismatched reference, amount or currency: reject reconciliation and hold for manual review.
7. Duplicate worker trigger and concurrent manual admin submissions: at most one claim, reservation and provider initiation per payout attempt.
8. Cash balance cases of positive, negative, exact zero, empty ledger, NULL, malformed value and query error: only the approved authoritative exact-zero contract can claim; all other cases hold with zero provider calls.
9. Cash receipt/deposit racing payout claim: both serialize on the same driver lock and the claim uses the post-serialization balance.
10. Webhook replay and out-of-order callbacks: idempotent final ledger state; a later callback cannot undo a valid terminal state without the documented reversal transition.

Use dependency injection or a local adapter seam; do not monkey-patch production globals in a way that changes deployed behavior. The tests must assert the fake transport is the only network boundary and that no real provider or Supabase endpoint is contacted.

**Status:** PR #152 static security CI passed, but it is not a behavioral payout recovery suite and cannot close the cash or duplicate-transfer release gates. Payout remains **HOLD**.


## 24. Offline payout-recovery harness implementation boundary (2026-12-29)

The next implementation slice is deliberately **test-only**. It must not import or execute the Edge Function entrypoints, call Supabase, call Paystack, or depend on deployed environment variables. Because Section 22 establishes that the candidate source differs from deployed v9/v27, a passing harness against a newly extracted helper must be labelled candidate behavior only; it cannot certify the deployed functions.

### 24.1 Safe test seam

- First recover and preserve exact deployed v9/v27 snapshots with their version numbers and SHA-256 digests. Keep them read-only and clearly distinguish them from proposed candidate source.
- Build a small provider-agnostic state-machine module in a separate test-only path. Inputs are explicit events/results; outputs are decisions such as `initiate`, `verify_same_reference`, `hold_unknown`, `reconcile`, or `terminal_failure`.
- Inject a fake provider transport and fake persistence/claim adapter. The harness must fail if any unmocked network boundary is attempted; it must not import Supabase SDK clients or read environment secrets.
- Use synthetic payout IDs, references, amounts and ZAR currency. Never use a real driver, bank account, recipient code, booking, or provider reference.
- Keep the production Edge Function files unchanged in this slice. Integration into runtime is a later, separately reviewed change after source provenance and database claim semantics are resolved.

### 24.2 Minimum deterministic behavioral assertions

| Scenario | Fake provider/persistence event | Required decision |
|---|---|---|
| Definitive provider rejection | Explicit documented rejection before acceptance | Terminal failure only if provider semantics prove no transfer exists |
| Accepted then timeout | Provider records accepted reference; client receives timeout | Hold as unknown; verify same reference; zero second transfer submissions |
| Accepted then local write failure | Provider accepted; persistence update throws | Recover by same reference; zero second transfer submissions |
| Verification unavailable | Timeout, 5xx or processing result | Remain held; do not create a new reference |
| Verified success | Same reference, amount and currency match | Reconcile once through the established signed-event contract |
| Verified failure/reversal | Same reference and exact transaction identity | Apply only the permitted monotonic terminal transition |
| Mismatched verification | Reference, amount or currency differs | Hold for manual review; no ledger mutation |
| Duplicate trigger | Same synthetic queue/request delivered repeatedly | One claim and at most one provider initiation |
| Competing manual claims | Two synthetic admins claim the same attempt | One atomic winner; loser receives conflict; one provider initiation |
| Cash liability not authoritative zero | Positive, negative, NULL, missing, malformed, unreadable or query-error result | Hold; zero provider calls |
| Cash liability authoritative zero | Explicitly approved authoritative zero result | Claim may proceed once under the shared lock |
| Cash receipt/deposit race | Receipt/deposit and claim contend on same synthetic driver lock | Claim observes serialized committed balance; no stale preflight authorization |
| Webhook replay/order | Duplicate and out-of-order signed synthetic events | Idempotent ledger result; only documented reversal can change terminal state |

### 24.3 Exit criteria and limits

1. Tests run entirely offline with deterministic clocks and no real network.
2. Fake provider call log proves zero duplicate transfer submissions in every ambiguous-outcome scenario.
3. Fake persistence log proves an unknown attempt and its original reference survive local write failure.
4. Claim tests prove one winner and zero provider calls for every non-zero or unavailable cash state.
5. Test report identifies the exact helper commit and explicitly states **candidate-only; not deployed-parity evidence**.
6. No live schema, migration, Edge Function, secret, Paystack setting, webhook, payout, or APK is changed.

**Current decision:** test-harness design is specified; implementation is not yet started. Payout remains **HOLD** pending exact deployed-source recovery, approved empty-ledger semantics, shared atomic cash claim, and reviewed runtime recovery integration.


## 25. Exact deployed payout source snapshots recovered (2026-12-29)

The active staging source for both payout functions has now been archived in draft PR #165, branch `chore/recover-deployed-payout-source-snapshots-20261229`:

- `docs/release/source-snapshots/2026-12-29-staging-payout-source/driver-delivery-payout-worker-v9.index.ts.txt`
- `docs/release/source-snapshots/2026-12-29-staging-payout-source/paystack-driver-payout-v27.index.ts.txt`
- Adjacent `README.md` records source provenance, active version, Supabase-reported SHA-256 digest, JWT setting and safety boundary.

Both snapshot files were re-fetched from the active staging Edge Function inventory after commit and compared as complete source strings. Both comparisons matched exactly:
- Automatic worker v9: 9,313 characters; reported digest `b5c1df9fe268c88ab673e69221ab53112586ba70b811927a3cc0a4e122bedfb4`; committed blob `3cbb17b725bae7b616234e43c6d77bdb3409f758`.
- Manual payout v27: 13,924 characters; reported digest `feb9b8fc7ea6d21a3d9a09fe7f2b5dea4171c4aa498d29be92cc39ce627d3638`; committed blob `92773a33348f6701a267539349a1d3a50b12c371`.

This closes the **source recovery** task and provides a stable deployed baseline for line-level comparison. It does not mean PR #152 candidates match deployment, nor does it close the payout safety gate. The exact-zero cash liability, shared atomic manual/automatic claim, ambiguous provider outcome recovery and fleet payout controls remain unresolved.

**Safety:** source retrieval, content comparison and archival Git commits only. No Edge Function was invoked or deployed; no database, provider, payout, notification, APK or live configuration was changed.


## 26. Exact deployed v9/v27 versus PR #152 candidate comparison (2026-12-29)

Compared the complete archived source strings from PR #165 against the two candidate Edge Function files on PR #152 head `4c208ff69a684fdc65b02494a264dea78e44c5de`. The comparisons were performed against the PR #152 head branch, not the integration branch. Neither pair is byte-identical.

| Function | Deployed staging source | PR #152 candidate | Result |
|---|---:|---:|---|
| `driver-delivery-payout-worker` | v9, 9,313 characters, 134 lines | 10,743 characters, 138 lines | Not identical |
| `paystack-driver-payout` | v27, 13,924 characters, 113 lines | 16,198 characters, 119 lines | Not identical |

### 26.1 Automatic worker differences

The deployed v9 worker:
- Creates a Supabase verifier client with the anon key for `verify_swifthaul_delivery_payout_signature`; the PR #152 candidate calls the RPC through the service-role client.
- Decrypts the payout bank account, obtains the Paystack bank list, then calls generic `/bank/resolve` and compares the returned account name with the requested holder.
- Requires a `sk_test_` key, but does not additionally reject a contradictory configured `PAYSTACK_MODE`.

The PR #152 candidate:
- Removes the anon verifier client and uses the service-role client for signature verification.
- Adds `PAYSTACK_MODE=sandbox` consistency enforcement when that variable is set.
- Loads the driver's identity type and encrypted SA ID/passport value, decrypts it in memory, checks that the bank supports personal-account validation, and calls `/bank/validate`.
- Requires Paystack's validation response to confirm verification, account-holder match, open account and credit acceptance before recipient creation.

The worker still relies on `claim_driver_delivery_payout_batch` for its atomic queue/earning reservation. The candidate does not itself repair that live RPC's positive-only cash check, its treatment of negative balances, or the unresolved empty-ledger semantics. The worker's stable request-derived reference and provider initiation path also still require explicit accepted-then-timeout and local-write-failure recovery tests; the source comparison does not prove those scenarios safe.

### 26.2 Manual payout differences

The deployed v27 manual function:
- Decrypts the request's encrypted bank account and checks the driver's profile exists.
- Maps the requested bank against the Paystack South African bank list and creates/reuses a recipient for the payout request.
- Reads `driver_cash_clearing_ledger` before transfer and returns an error if the read fails, but blocks only when the computed outstanding cash is greater than zero.

The PR #152 candidate:
- Adds the same sandbox-mode consistency check and encrypted identity-document lookup/decryption.
- Requires a supported personal-account bank and successful `/bank/validate` result, including holder match, open-account and credit-acceptance assertions, before recipient creation.
- Revalidates before each attempt while retaining same-request recipient reuse.

The cash-liability preflight remains materially unchanged: both deployed and candidate manual functions use the positive-only `outstandingCash > 0` condition. The check is an Edge Function REST read outside the canonical per-driver SQL claim/reservation transaction. Therefore negative non-zero balances can pass, and the preflight is not serialized with concurrent cash receipt/deposit or payout claims. A read error is held, but a successful read of negative or malformed/coerced data is not a sufficient exact-zero authorization contract.

### 26.3 What this comparison establishes—and does not

Established:
1. PR #152 introduces substantive bank-validation and identity checks that are absent from the exact deployed v9/v27 snapshots.
2. PR #152 changes automatic signature-verifier credentials from anon to service role.
3. PR #152 adds optional `PAYSTACK_MODE` consistency checks to both candidate payout functions.
4. PR #152 does **not** close the manual cash-liability race or positive-only check; the automatic path still delegates to the existing claim RPC whose live cash guard also blocks only positive balances.
5. PR #152 candidate static checks are not behavioral tests for provider acceptance ambiguity, persistence failure, same-reference verification, duplicate initiation, or concurrent cash claims.

Not established:
- No conclusion about the live webhook's complete source parity is made in this section; the two archived function snapshots compared here are the automatic worker and manual payout function.
- Candidate source changes do not prove Paystack bank-validation API compatibility or live runtime behavior.
- Passing static CI does not certify deployment, database ACLs, provider configuration, or payout safety.

### 26.4 Required disposition

- Keep PR #152 draft and undeployed pending reviewed source parity and behavioral acceptance tests.
- Preserve the exact deployed snapshots in PR #165 as the baseline; do not overwrite them with candidate files.
- Resolve the shared exact-zero cash-liability contract under the canonical per-driver lock for manual and automatic claims. Positive, negative, NULL, missing, malformed, unreadable and query-error states remain HOLD until the accounting owner approves the empty-ledger semantics.
- Test provider accepted-then-timeout, accepted-then-local-write-failure, verification unavailable, duplicate triggers and same-reference retry with fake provider/persistence adapters only.
- Keep fleet transfers separately held pending a dedicated beneficiary, liability, claim, idempotency and worker contract.

**Decision:** payout remains **HOLD**. This is a source comparison and documentation update only; no Edge Function invocation/deployment, database write/migration, Paystack request, recipient creation, transfer, payout, notification, APK build or workflow dispatch was performed.


## 27. Offline payout recovery harness initial implementation (2026-12-29)

Draft PR #166 adds a provider-agnostic decision seam and deterministic fake-adapter tests:
- `source/tests/payout-recovery-decision.cjs`
- `source/tests/payout-recovery-decision.test.cjs`
- `.github/workflows/validate-payout-recovery-harness.yml`

The helper has no Supabase SDK, Paystack SDK, environment-secret reads or network dependency. It requires a durable synthetic initiation intent before a fake provider call. Once an attempt is `initiating`, `pending` or `unknown`, subsequent execution verifies the same reference and does not submit another transfer. The cash gate accepts only explicit authoritative exact zero; empty-ledger evidence remains held unless separately approved.

GitHub Actions run [52550588755](https://github.com/Bongat061-SwiftHaul-SA/swifthaul-sa-staging/actions/runs/52550588755) completed successfully on PR #166 head `0654acc121bfd8b970907dc8e3238a7180514788`: **9 tests passed, 0 failed**. Covered:
1. Exact-zero cash evidence versus positive, negative, NULL, malformed and non-finite values.
2. Unavailable, missing and unapproved empty-ledger evidence.
3. Provider accepted then client timeout; recover by same reference without a second submit.
4. Provider acceptance followed by local persistence failure; recover by same reference without a second submit.
5. Verification unavailable or processing; remain held.
6. Reference, amount or currency mismatch; no reconciliation.
7. Definitive provider rejection only when non-acceptance is explicit.
8. Duplicate trigger against an existing attempt; verify rather than resubmit.
9. Initial intent persistence failure; zero provider calls.

**Scope limitation:** this proves only the isolated candidate helper and fake adapters. It does not test SQL advisory-lock concurrency, actual webhook processing, deployed v9/v27 behavior, Paystack API semantics, or fleet payouts. It does not change the payout HOLD decision. The next test slice must model competing manual/automatic claims and cash-receipt serialization at a separately reviewed database-adapter boundary; no live database or provider calls are permitted.


## 28. In-memory claim/cash-exposure concurrency model (2026-12-29)

PR #166 now adds a second, explicitly in-memory simulation:
- `source/tests/payout-claim-concurrency.cjs`
- `source/tests/payout-claim-concurrency.test.cjs`

The model serializes operations by synthetic driver key and tests:
1. Competing manual and automatic claims for one driver: only one reservation wins.
2. Cash-on-delivery exposure recorded before claim: both claim paths hold on non-zero balance.
3. New cash exposure after a payout reservation: held while the reservation is active.
4. Deposit reconciliation and claim using the same per-driver serialization boundary.
5. Liability becoming visible before provider initiation: the reservation is invalidated.
6. Independent drivers do not block each other.

This is a deterministic JavaScript mutex model, **not PostgreSQL**. It does not prove that production RPCs acquire the same advisory lock, that cash ledger writes use that lock, or that dispatch prevents cash jobs while a payout is reserved. In particular, already-active cash jobs and a real provider call crossing a concurrent cash event require an explicit database/dispatch contract. The model intentionally does not pretend to solve that production gap.

The PR #166 CI workflow has been expanded to run both offline suites. Results are pending for the updated head; do not carry forward the earlier 9-test result as validation of the new concurrency suite.

**Required production design questions remain open:** identify every cash-liability writer and its transaction boundary; decide whether a payout reservation blocks new cash-job assignment; account for active/unsettled cash jobs before claim; and define what happens if an unavoidable cash event appears after claim but before Paystack initiation. No live SQL or dispatch code is changed by this model.


### 28.1 Updated offline CI result

The expanded PR #166 workflow completed successfully on head `7cc6d9a3b419a14c35ba18d409c50e53c47adc66`:
- Run: [52551174753](https://github.com/Bongat061-SwiftHaul-SA/swifthaul-sa-staging/actions/runs/52551174753)
- **15 tests passed, 0 failed** (9 payout-recovery decision tests + 6 in-memory claim/cash-exposure concurrency tests).

This is still simulation-only evidence. It does not validate PostgreSQL row/advisory locks, transaction isolation, production dispatch gating, any Supabase RPC, Paystack transfer behavior, or fleet settlement. The production cash/payout concurrency issue remains unresolved and payout remains HOLD.


## 29. Cash-liability lock and dispatch acceptance source review (2026-12-29)

A read-only catalog/source inspection was performed against active staging project `tagkbropgzthsbjlhyvz`. The complete definitions of the cash receipt, deposit, reconciliation, automatic payout claim and dispatch offer-acceptance functions were inspected. No function was invoked and no rows were changed.

### 29.1 Cash operations that do share the per-driver advisory lock

The following database paths acquire `pg_advisory_xact_lock(hashtextextended(driver_user_id::text, 0))`:

- `record_driver_cash_receipt`: acquires the driver lock before booking/receipt/ledger writes. It also takes a waybill lock and booking row lock.
- `create_driver_cash_deposit`: acquires the driver lock before checking outstanding cash and creating the deposit instruction.
- `reconcile_driver_cash_deposit`: locks the deposit, then acquires the associated driver's lock before checking liability and inserting the negative cash-deposit ledger entry.
- `claim_driver_delivery_payout_batch`: acquires the same driver lock before reading cash liability and reserving queued earnings.
- `enqueue_reconciled_cash_delivery_payouts`: the ledger trigger acquires the same driver lock before checking the resulting balance and queuing eligible reconciled cash-delivery earnings.
- `guard_driver_payout_cash_liability`: acquires the same driver lock when a manual payout request is inserted/updated.

This establishes a shared transaction-scoped lock for these inspected cash-ledger and payout-request paths. It is stronger than the earlier simulation-only evidence, but it does not prove every possible writer or every provider-side effect is serialized.

### 29.2 Dispatch acceptance does not use the cash/payout lock

The active `accept_driver_delivery_offer_with_route_proof` definition was inspected. It calls `lock_driver_dispatch_route(p_driver_user_id)`, locks the driver profile, offer and booking rows, checks that the booking is pending/unassigned and that payment is confirmed for non-cash bookings, then assigns the driver and marks the offer accepted.

The inspected function does **not** acquire the cash/payout advisory lock and does not check for an active payout reservation or a payout in `initiating`/`pending` state. It permits a cash booking to be accepted before cash has been received; cash is recorded later by `record_driver_cash_receipt` after pickup arrival.

The automatic payout claim, meanwhile, checks the current cash-clearing ledger and open payout requests, but does not check for already accepted/assigned/picked-up/in-transit cash bookings whose cash receipt has not yet been recorded.

### 29.3 Concrete race / exposure

The source-level sequence is therefore possible in principle:

1. A driver's payout claim obtains the per-driver cash lock, sees the current ledger at zero, reserves earnings and commits.
2. The transaction-scoped lock is released.
3. Dispatch acceptance, which uses a separate route lock and has no payout-reservation guard, accepts a new cash booking for that driver.
4. The driver reaches pickup and records the cash receipt; the cash receipt path then records positive cash liability.
5. The already-reserved payout may have moved into an external Paystack initiation path. The database cash lock cannot be held across that external provider call.

This is a source-derived race scenario, not a claim that a real transfer or incident occurred. The inspected code does not establish an atomic reservation of future cash exposure across dispatch and payout initiation.

### 29.4 Required corrective design before payout release

1. Define one canonical per-driver financial/dispatch serialization contract. Do not assume `lock_driver_dispatch_route` is equivalent to the cash/payout advisory lock without verifying its exact key and lock lifetime.
2. At payout claim, account for active cash bookings (at minimum assigned, accepted, picked-up and in-transit cash jobs) that can still create future cash liability. Define treatment of each state, cancellations and already-received cash.
3. Prevent new cash-job acceptance/assignment while a payout reservation is in the provider-initiation/unknown/pending window, or reserve the expected cash exposure atomically under the same canonical lock.
4. Recheck the financial reservation immediately before provider initiation, while recognizing that a preflight alone cannot eliminate a race after the transaction commits.
5. Define how a cash receipt that becomes valid after payout reservation is handled: hold/cancel a not-yet-submitted payout, or maintain a durable exposure reservation that prevents conflicting dispatch. Never attempt to hold a database transaction open across a network call.
6. Keep exact-zero evidence fail-closed. Positive, negative, NULL, missing, malformed, unreadable and query-error balances remain HOLD; empty-ledger semantics still require accounting-owner approval.
7. Add database-level concurrency tests using isolated PostgreSQL transactions and barriers for: payout claim versus cash offer acceptance; payout claim versus receipt; accepted cash job versus payout claim; cash deposit reconciliation versus payout claim; and provider initiation versus newly reserved exposure. Keep provider transport fake-only.
8. Preserve the existing shared lock in the inspected cash receipt/deposit/reconciliation and automatic claim paths while a reviewed migration design is prepared. Do not patch the live database directly.

### 29.5 Scope and disposition

The inspection covered the named live function definitions and relevant trigger inventory, not every database write path in every schema or an exhaustive proof of all transaction interleavings. The result is sufficient to identify a concrete dispatch/payout exposure that the in-memory PR #166 model cannot certify.

**Decision:** payout and increased dispatch volume remain **HOLD** until the active-cash-job exposure and dispatch/payout reservation contract is designed, tested in isolated PostgreSQL, reviewed, and separately approved. Documentation/source inspection only; no live SQL writes, migrations, Edge Function calls/deployments, Paystack requests, transfers, payouts, dispatches, notifications, APK builds or workflow dispatches were performed.


### 29.6 Lock-key confirmation and cash-ledger writer inventory

A follow-up catalog query confirmed that `lock_driver_dispatch_route` uses `hashtextextended(driver_user_id::text, 20261219)`, whereas the inspected cash/payout paths use `hashtextextended(driver_user_id::text, 0)`. These are distinct advisory-lock keys. Dispatch acceptance therefore does not serialize with the cash/payout lock merely because both functions use a per-driver advisory lock.

The source inventory query for public functions containing inserts/updates to `driver_cash_clearing_ledger` returned the two direct writers inspected here: `record_driver_cash_receipt` and `reconcile_driver_cash_deposit`. The reconciliation-trigger function reads the ledger and queues eligible work; it does not add a separate cash-liability event. This is a catalog/source inventory, not a proof that privileged SQL, external administrative paths, or functions outside the public schema cannot write the table.

**Updated finding:** the lock mismatch is confirmed, not hypothetical. Any corrective design must choose and consistently apply one canonical lock key across dispatch acceptance, cash receipt, deposit reconciliation, payout claim and any other operation that reserves or creates cash exposure. Keep the runtime unchanged pending isolated PostgreSQL concurrency tests and explicit approval.


## 30. Dispatch, active-cash-job and payout-entrypoint transition map (2026-12-29)

A further read-only review inspected the live staging definitions of assignment, offer creation/acceptance, payout claims and payout-request entry points, plus relevant table triggers.

### 30.1 Dispatch state transitions and locking

| Path | Booking transition / effect | Driver lock | Cash/payout reservation check |
|---|---|---|---|
| `dispatch_assign_booking_atomic` | `pending/unassigned -> assigned`; inserts pickup/drop-off stops | `lock_driver_dispatch_route`, advisory seed `20261219` | None |
| `create_next_driver_offer` | Creates 30-second offer for eligible online driver; booking remains pending | Waybill lock only | None |
| `accept_driver_delivery_offer_with_route_proof` (5-arg implementation) | `pending/unassigned -> assigned`; marks chosen offer accepted and other offers cancelled | `lock_driver_dispatch_route`, seed `20261219` | None |
| `record_driver_cash_receipt` | For assigned driver's accepted cash booking after pickup arrival; inserts receipt and positive ledger entry, marks booking paid | Driver cash lock seed `0`, plus waybill lock and booking row lock | No check for an active payout reservation before recording; it records the cash actually received |
| `claim_driver_delivery_payout_batch` | Reserves eligible earning rows and marks payout queue rows `initiating` | Driver cash lock seed `0` | Checks current cash ledger and open payout requests, but not active cash bookings without a receipt |

The normal assignment and offer acceptance paths use the separate dispatch lock and do not test for an open payout request, automatic payout reservation, or provider-pending payout. Cash bookings may be assigned/accepted while their cash liability is still future/unrecorded. The receipt RPC only records the cash after pickup arrival, so a ledger-only payout check cannot see that exposure beforehand.

### 30.2 Active cash exposure states that need explicit treatment

The active-booking query used by dispatch counts `assigned`, `accepted`, `picked_up` and `in_transit` bookings. The payout claim does not make an equivalent query filtered to `payment_method='cash'`.

The corrective contract must distinguish:
- **Assigned / accepted, cash not received:** future exposure exists; prevent a new payout claim or reserve a conservative expected cash amount.
- **Picked up / in transit, cash not yet recorded:** high-priority exposure; payout must remain held.
- **Cash receipt recorded:** positive ledger liability; exact-zero guard should hold.
- **Cash job cancelled before pickup:** release exposure only after authoritative cancellation and no receipt.
- **Cash job failed after pickup / recipient unavailable:** retain custody and cash liability until explicit resolution; do not treat failure as zero exposure.
- **Cash deposit proof submitted but not reconciled:** liability remains outstanding.
- **Deposit reconciled:** negative ledger event may reduce liability; use the serialized authoritative balance and preserve unique bank-credit claim.
- **Payout initiating / pending / unknown:** keep a durable reservation; do not allow a new cash booking to create an unaccounted conflict until the provider outcome is terminal and the financial reservation is safely released or settled.

The amount to reserve for an accepted cash booking must be defined from the authoritative confirmed customer cash total, with a rule for partial cash, refunds and cancelled jobs. Do not infer from estimated fare or a UI value.

### 30.3 Payout entry points are not one uniform guarded path

The inspected staging database exposes multiple payout-related SQL entry points:

1. `claim_driver_delivery_payout_batch` (automatic delivery batch): takes seed-0 driver lock, checks current ledger using positive-only `> 0`, checks open `driver_payout_requests`, then creates an approved request and earning reservation. It does not check active cash bookings.
2. `request_driver_payout` (manual request): takes seed-0 driver lock and creates a `driver_payout_requests` row. The table's BEFORE INSERT/UPDATE `guard_driver_payout_cash_liability` trigger also takes seed-0 lock and blocks only positive cash liability. It does not check future exposure from active cash bookings.
3. `review_driver_payout` (admin approve/reject/paid): locks the request row; request updates fire the same cash-liability trigger. The trigger protects the request table's positive-only check, but no active cash-booking exposure check is present in the reviewed function.
4. `reserve_paystack_driver_payout` (legacy `driver_payouts` path): takes seed-0 lock and reserves earnings in `driver_earnings_ledger`, but the inspected function contains no cash-clearing ledger check. The inspected trigger inventory shows the cash-liability guard is attached to `driver_payout_requests`, not `driver_payouts`.

The legacy `reserve_paystack_driver_payout` function is therefore a separate bypass candidate requiring reachability/ACL review before any claim that every payout path is guarded. This review does not establish whether a live client or Edge Function still calls it; do not remove or alter it without call-graph and permission evidence.

### 30.4 Corrective design must cover every transition

- Use one canonical per-driver advisory lock key for both dispatch and financial operations; the current dispatch seed `20261219` differs from cash/payout seed `0`.
- Apply the same lock to offer acceptance, admin assignment, cash receipt, deposit reconciliation, payout claims and any action that creates/releases cash-job exposure.
- At claim time, reject or reserve all active cash bookings in exposure states; do not rely only on the cash-clearing ledger.
- Persist a durable per-driver payout reservation state that dispatch can check after the SQL transaction commits and throughout provider `initiating`, `pending` or `unknown` states.
- Ensure every payout entry point (automatic batch, manual request/admin review, legacy `driver_payouts`, and fleet transfer) passes through one reviewed financial claim contract or is demonstrably disabled/unreachable.
- Keep all non-zero balances held; resolve empty-ledger semantics with the accounting owner. A legacy entry point with no cash guard cannot be treated as safe based on the guards on another table.
- Build isolated PostgreSQL concurrency tests with independent sessions and barriers. The JavaScript mutex tests in PR #166 are not substitutes.
- Before runtime implementation, inventory function ACLs, Edge Function call sites, client RPC references and triggers to establish whether legacy entry points are reachable.

### 30.5 Release disposition

This review found an additional potential cash-control bypass: `reserve_paystack_driver_payout` writes to `driver_payouts`, while the inspected cash-liability trigger is attached only to `driver_payout_requests`. It also confirmed that the standard dispatch paths do not account for payout reservations or unrecorded active cash jobs.

These are source-level findings in the active staging database. They do not prove that the legacy function is currently invoked, nor that an unsafe payout has occurred.

**Decision:** automatic, manual and legacy payout paths remain **HOLD**; cash dispatch expansion remains **HOLD** until reachability, common claim semantics, active-cash exposure reservation and isolated PostgreSQL concurrency tests are completed. Documentation/source inspection only; no database writes, migrations, Edge Function invocations/deployments, Paystack calls, transfers, payouts, dispatches, notifications, APK builds or workflow dispatches were performed.


## 31. Payout RPC reachability and service-role ACL review (2026-12-29)

A read-only follow-up checked PostgreSQL function ACLs and the active staging Edge Function inventory/source. This narrows the earlier legacy-path concern.

### 31.1 Database execution permissions

The inspected payout/dispatch RPCs have explicit execution grants to `service_role` and `postgres`; `anon` and `authenticated` do not have EXECUTE on these exact signatures:

- `reserve_paystack_driver_payout(uuid,bigint,text)`
- `claim_driver_delivery_payout_batch(uuid,uuid)`
- `request_driver_payout(...)`
- `request_driver_payout_secure(...)`
- `review_driver_payout(...)`
- `dispatch_assign_booking_atomic(...)`
- `accept_driver_delivery_offer_with_route_proof(...)` (both inspected overloads)

This means a normal client role cannot invoke the legacy reserve RPC directly through these grants. It remains callable by service-role code, so call-site inventory is still necessary.

### 31.2 Active Edge Function call-site inventory

The active staging Edge Function list was inspected, and relevant deployed source was fetched read-only:

- `driver-payouts` v41 calls `request_driver_payout` for driver requests and `review_driver_payout` for admin decisions.
- `driver-delivery-payout-worker` v9 calls `claim_driver_delivery_payout_batch` for automatic delivery payout batches.
- `paystack-driver-payout` v27 operates on the approved `driver_payout_requests` flow; no `reserve_paystack_driver_payout` call was found.
- `paystack-payouts` v26 explicitly returns HTTP 410 for new legacy direct payout/weekly batch transfers and retains history reads only.
- `dispatch-operations` v84 and `dispatch-offers` v59 were inspected. No direct SQL RPC call to the two reviewed atomic assignment/acceptance functions was found in those Edge Function sources; they use their own service-role table operations for their respective actions.

The literal `reserve_paystack_driver_payout` was not found in the source of the relevant active Edge Functions fetched in this review. The repository default-branch code search returned no indexed matches for the legacy RPC, but that search is not authoritative for non-default branches or unindexed files.

### 31.3 Refined legacy-path disposition

The earlier finding should be treated as a **service-role-only legacy SQL entry point with no call site found in the relevant active Edge Functions**, not as a proven currently reachable payout bypass. The 410 response in `paystack-payouts` is a useful application-level deactivation signal. However, the database function itself still exists and remains executable by service_role/postgres. Before removing it or declaring it unreachable, complete a whole-repository branch-aware search, inspect scheduled jobs/database triggers and verify there are no external service-role callers.

The standard current payout paths remain:
- Manual: `driver-payouts` -> `request_driver_payout` / `review_driver_payout` -> `paystack-driver-payout`.
- Automatic: `driver-delivery-payout-worker` -> `claim_driver_delivery_payout_batch`.

Both still require the shared cash-liability and active-cash-exposure fixes identified in Sections 29–30. The legacy RPC reachability refinement does not change the payout HOLD decision.

### 31.4 Assignment implementation caveat

The reviewed atomic SQL assignment/offer-acceptance RPCs are service-role-only, but the active `dispatch-operations` and `dispatch-offers` Edge Functions perform assignment/offer work using service-role table operations. Therefore fixing only the SQL RPC lock would not close dispatch exposure: the Edge Function paths must also participate in the same database-level atomic contract, preferably by calling one canonical guarded RPC rather than duplicating assignment logic in REST sequences.

**Decision:** keep the legacy SQL RPC under review, but do not label it a confirmed live bypass. Treat active dispatch Edge Function REST assignment/offer paths as additional required remediation scope. Source/ACL inspection only; no function invocation, database write, migration, deployment, provider request, transfer, payout, dispatch, notification, APK build or workflow dispatch was performed.


## 32. Exact active dispatch Edge Function REST sequence review (2026-12-29)

Read-only source retrieval of the active staging Edge Functions confirmed:
- `dispatch-offers` version **59**.
- `dispatch-operations` version **84**.

No function was invoked. The following sequences are source-order observations, not runtime traces.

### 32.1 Driver offer creation — `dispatch-offers` v59, `next_offer`

The function performs these operations in order:

1. Reads the booking and checks pending/unassigned/refund/counter-offer/payment conditions.
2. Expires old offered rows for the waybill with a separate REST update.
3. Reads offer history and checks whether an accepted offer already exists.
4. Reads online approved drivers, vehicle capacity, active bookings and route stops.
5. Runs `driver_can_accept_work` RPC checks for candidate drivers.
6. Reads memberships and offer history, ranks candidates, then inserts the selected offer in a separate REST insert.

The eligibility, exclusion, capacity and route checks are therefore not serialized with the final offer insert. Two concurrent `next_offer` requests can both make decisions from stale snapshots unless a database constraint/transaction independently prevents duplicate or conflicting offers. The inspected source does not make the offer insert part of a single transaction with the booking-state check, driver capacity check, cash exposure reservation or payout eligibility check.

**Required:** make offer creation a database-owned transaction that re-reads and locks the booking and selected driver's workload, validates offer uniqueness/expiry and capacity, and reserves any relevant active-cash exposure before committing. Candidate ranking may remain outside the transaction, but the final selected-driver eligibility must be revalidated inside it.

### 32.2 Driver offer acceptance — `dispatch-offers` v59, `respond_offer`

The acceptance sequence is:

1. Reads active driver account status.
2. Calls `driver_can_accept_work`.
3. Reads the offer and checks offered status/expiry.
4. Reads the booking and checks pending/unassigned/refund/counter-offer/payment state.
5. Calls `accept_driver_delivery_offer` RPC.
6. Separately inserts a `delivery_status_events` audit row.

The RPC is the database mutation boundary for acceptance, but the preceding checks are snapshots outside that RPC. The exact body of this RPC must be reviewed to establish which of those checks it repeats under lock and whether it reserves cash exposure. The audit event is a separate REST insert and can fail after the acceptance transaction has committed; this creates an accepted booking with a missing audit row unless the database transaction itself writes the event.

**Required:** acceptance RPC must revalidate offer ownership/status/expiry, booking status/payment/refund/counter-offer, driver active/approved/PrDP/work eligibility and capacity under the canonical per-driver lock. It must atomically assign the booking, mark the offer accepted, reserve active cash exposure where applicable, and write the audit/outbox records. Treat client-side prechecks as user-friendly early rejection only, never as the authority.

### 32.3 Dispatcher assignment — `dispatch-operations` v84, `assign`

The direct assignment sequence is:

1. Uses the previously loaded booking snapshot and checks open status, driver ID and counter-offer state.
2. Reads driver profile and staging-test eligibility; checks account status and, for ordinary drivers, `driver_can_accept_work`.
3. Separately reads active order count and vehicle-class capacity; checks stacking preference.
4. Directly updates `customer_bookings` from pending/unassigned to assigned using conditional filters.
5. Separately inserts `delivery_status_events`.
6. Separately reads the driver's last route-stop sequence.
7. Separately upserts pickup/drop-off route stops.
8. Reads sender/driver contact details and sends external dispatch notifications and push notifications.

The conditional booking update prevents a simple duplicate assignment to the same pending/unassigned booking, but it does not serialize the earlier driver-capacity/eligibility reads with another assignment to that driver. The route-stop and audit writes are also not atomic with the booking update. Notification calls happen after these writes and are external side effects, not transaction participants.

The reviewed branch contains a staging-test eligibility exception that can bypass ordinary approval/eligibility/capacity checks for explicitly allowlisted staging test jobs. Preserve that narrowly scoped staging-only policy only if the database-owned transaction revalidates its allowlist, expiry and customer ownership; do not widen it to ordinary beta traffic.

**Required:** replace the direct assignment REST sequence with the same canonical database-owned assignment contract used by offer acceptance. That transaction must lock/revalidate the booking and driver, enforce the appropriate production or explicitly allowlisted staging eligibility policy, enforce capacity/stacking, create route stops, record the state event and reserve cash exposure atomically. It should enqueue durable notification outbox events in the transaction; a separate worker may deliver them idempotently after commit.

### 32.4 Delivery status changes and exception paths — `dispatch-operations` v84

The shared `setStatus` helper conditionally updates the booking status, then separately inserts the status event. Event insertion failure is logged but does not roll back the booking transition. Failed-delivery reassignment uses a dedicated `reassign_failed_delivery_atomic` RPC after its preliminary eligibility/capacity reads; that RPC is a stronger transaction boundary, but its internal contract still needs to be checked for the same cash-exposure lock and route-stop/outbox invariants.

**Required:** state transition, cash custody/exposure changes, route-stop updates, audit event and notification outbox intent should commit together. External notifications must not be sent inside a database transaction and must not be treated as evidence that the underlying state change committed.

### 32.5 Availability side effects — `dispatch-offers` v59, `set_online`

The source updates `driver_profiles` first. When switching offline, it separately deletes `driver_online_locations`. When the state changed, it can then call Resend and WhatsApp APIs for availability alerts. This confirms that invoking `set_online` in tests is not a harmless dry run. It was not invoked during this review.

### 32.6 Canonical transaction contract and acceptance tests

One database-owned contract should be the sole authority for all ways a driver acquires work: offer acceptance, dispatcher assignment, and any future automated assignment path. The transaction should:

- Lock the booking and the driver using one documented lock ordering and the same canonical per-driver lock used by cash receipt/deposit and payout claim paths.
- Re-read all mutable facts inside the transaction; never rely on earlier Edge Function REST snapshots for final authorization.
- Enforce driver account, approved status, current PrDP, work clearance, capacity, stacking, vehicle compatibility and staging-test allowlist constraints.
- Prevent duplicate active assignments/offers and enforce offer expiry/ownership atomically.
- Create or update booking assignment, offer status, route stops, audit event, active cash exposure reservation and notification outbox records in the same transaction.
- Preserve cash exposure from assignment/acceptance of a cash booking through pickup, custody, receipt, deposit proof, reconciliation and any post-pickup exception. A payout claim must see that exposure even before a cash receipt ledger row exists.
- Coordinate with payout claim using the same per-driver lock or a durable reservation scheme; exact-zero cash ledger alone is insufficient if an accepted cash job is not yet represented in that ledger.
- Return a stable idempotent result for retries; a repeated request must not create a second assignment, exposure reservation, route sequence or outbox event.

Required mock-only PostgreSQL concurrency tests include: two dispatchers assigning different bookings to the same last-capacity driver; two offers accepted concurrently; offer acceptance racing dispatcher assignment; cash assignment racing automatic/manual payout claim; cash assignment racing cash receipt/deposit/reconciliation; duplicate HTTP retries; audit/outbox insert failure; route-stop uniqueness; and staging allowlist expiry/owner mismatch. Assert that no interleaving can create both a new cash exposure and a payout reservation beyond the driver's available liability policy.

**Disposition:** source review confirms the current dispatcher assignment path is a multi-request REST sequence and the offer-creation path is also non-atomic. Driver offer acceptance has an RPC mutation boundary but requires inspection of the RPC's full internal checks and transaction writes. Keep dispatch-volume increase and all payouts on **HOLD** until one canonical DB contract and isolated PostgreSQL concurrency evidence exist. Documentation only; no Edge Function invocation/deployment, SQL migration, database write, provider call, customer/driver message, notification, dispatch, payment, transfer, payout, APK build or workflow dispatch was performed.


## 33. Database implementation of driver offer acceptance — exact RPC inspection (2026-12-29)

Read-only PostgreSQL catalog inspection retrieved the complete definitions of:
- `public.accept_driver_delivery_offer(p_driver_user_id uuid, p_waybill text, p_offer_id uuid)`.
- Its five-argument implementation `public.accept_driver_delivery_offer_with_route_proof(p_driver_user_id uuid, p_waybill text, p_offer_id uuid, p_route_verification_id uuid, p_cargo_verification_id uuid)`.
- `public.driver_can_accept_work(p_driver_user_id uuid)`.

The three-argument RPC called by `dispatch-offers` delegates to the five-argument implementation with null route/cargo proof IDs.

### 33.1 What the acceptance transaction already protects

The five-argument function performs one database transaction and, in order:

1. Acquires `lock_driver_dispatch_route(p_driver_user_id)`.
2. Locks the driver profile row `FOR UPDATE`, requiring online status.
3. Rechecks active driver account.
4. Locks the offer row `FOR UPDATE`, verifying driver ownership, waybill, offered status and expiry.
5. Locks the booking row `FOR UPDATE`, verifying pending/unassigned/not refunded, counter-offer resolved and payment confirmed unless cash.
6. Rechecks staging-test allowlist/customer ownership or `driver_can_accept_work`.
7. Counts active bookings and reads vehicle-class capacity; enforces capacity and stacking rules.
8. For stacked work, validates and consumes the route proof, current driver location, route snapshot, cargo verification, vehicle capacity and parcel measurements.
9. Updates booking assignment/status.
10. Inserts pickup/drop-off route stops.
11. Marks the selected offer accepted and cancels other still-offered rows for the waybill.
12. Inserts the `delivery_status_events` audit event.

Unlike the Edge Function's prechecks, these database checks and writes execute within the RPC transaction. A failure in the transaction rolls back the booking, offer, route-stop and event writes together. The separate Edge Function audit insert after the RPC is therefore redundant for the acceptance event and is not the authoritative event write.

### 33.2 Remaining cash/payout concurrency gap

The acceptance RPC calls `lock_driver_dispatch_route`, which is the dispatch-route lock family previously identified with advisory-lock seed `20261219`. Cash receipt/deposit and automatic payout claim use the separate per-driver advisory-lock family with seed `0`.

The inspected acceptance function does not:
- Acquire the seed-0 cash/payout lock.
- Read or validate the authoritative cash-clearing liability.
- Create a durable active-cash-booking exposure reservation before the assignment commits.
- Coordinate with the payout claim's exact-zero decision.

Consequently, its existing transaction protects offer acceptance against other operations using the dispatch lock and row locks, but it does not by itself serialize cash assignment against payout claim/cash receipt/deposit. A cash booking can become assigned without a cash-ledger receipt row or other exposure record visible to payout claim.

**Important refinement:** do not replace the proven offer-acceptance transaction with a weaker sequence. Extend or wrap the database-owned acceptance/assignment contract so that it acquires the canonical cash/payout lock in a globally consistent lock order and records active cash exposure atomically. The direct dispatcher assignment path should call that same contract rather than directly updating `customer_bookings`.

### 33.3 Eligibility nuance

`driver_can_accept_work` calls `refresh_driver_online_eligibility`, reads the driver profile, and allows the narrow staging-test-driver exception when onboarding is pending review and verification is pending/pending_review; otherwise it returns `can_go_online`. The acceptance RPC separately checks active account and online status, and applies the staging customer allowlist. Preserve these existing, deliberately narrow staging rules; they are not general permission to bypass production PrDP/approval requirements.

### 33.4 Revised implementation direction

- Keep the current offer-acceptance RPC's row locks, route/cargo proof validation, booking/offer/route-stop/event atomicity and idempotent conflict behavior.
- Introduce a documented lock order that serializes dispatch assignment/acceptance, cash exposure changes and payout claims without deadlocks.
- Add a durable exposure record for an assigned/accepted cash booking before a cash receipt exists; transition/release it only through explicit cancellation-before-pickup, cash receipt, custody exception, deposit and reconciliation states.
- Make payout claim evaluate both the exact-zero authoritative ledger and all active/unresolved exposure reservations under that same lock. Missing/unreadable exposure evidence must hold.
- Refactor `dispatch-operations` direct assignment to call the shared database contract and move customer/driver notifications to a durable transactional outbox.
- Add isolated PostgreSQL tests for the acceptance RPC racing payout claim, direct assignment racing payout claim, cash receipt/deposit and concurrent dispatch requests; test lock ordering and deadlock retries.

**Disposition:** offer acceptance is transactionally sound for its current dispatch/route domain, but not yet integrated with cash exposure/payout liability. Direct dispatcher assignment remains a separate multi-request REST path. Payout and dispatch-volume HOLD remain unchanged. Read-only catalog inspection only; no function execution, data mutation, migration, deployment, payment, payout, notification, dispatch, APK build or workflow dispatch was performed.


## 34. Cash schema and lock-family inventory — exposure reservation design boundary (2026-12-29)

Read-only catalog inspection confirmed the following live structures and constraints.

### 34.1 Existing cash and payout records

- `driver_cash_receipts` records a signed customer receipt; `waybill` is unique, so one receipt per booking is enforced.
- `driver_cash_clearing_ledger` records signed non-zero entries. `event_key` is unique; `amount_cents` cannot be zero. It has driver/time, waybill, receipt and deposit indexes.
- `driver_cash_deposits` records deposit instructions and reconciliation/proof metadata. No active exposure-reservation columns are present.
- `driver_delivery_payout_queue` has one row per waybill, a driver/status index and request link; it is a payout queue, not a pre-pickup cash exposure register.
- `driver_payout_requests` enforces one pending/approved request per driver with a partial unique index.
- `fleet_payout_transfers` has per-waybill/beneficiary-type uniqueness and queued/failed index; it has no cash liability guard/claim marker in its inspected schema.
- `customer_bookings` has a driver/status index and waybill primary key. No active-cash exposure reservation relation was found in the inspected public tables.
- `driver_route_stops` has a unique (order_id, stop_type) index and driver/sequence index.

The current public schema search across cash, payout, exposure and reservation table/column names found no dedicated active-cash-booking exposure table. The cash ledger starts recording a booking only when `record_driver_cash_receipt` runs at pickup. Therefore an assigned/accepted cash booking before pickup is not represented as a cash-ledger liability.

### 34.2 Lock families and lock order

- `lock_driver_dispatch_route(uuid)` acquires `pg_advisory_xact_lock(hashtextextended(driver_uuid::text, 20261219))`.
- `record_driver_cash_receipt`, `create_driver_cash_deposit`, `reconcile_driver_cash_deposit`, `enqueue_reconciled_cash_delivery_payouts`, `guard_driver_payout_cash_liability` and `claim_driver_delivery_payout_batch` acquire the per-driver key with seed `0`.
- Cash receipt then takes a waybill advisory lock and booking row lock.
- Deposit reconciliation takes a deposit-ID advisory lock and deposit row lock before acquiring the driver seed-0 lock.
- Dispatch offer acceptance takes the route seed-20261219 lock, then driver/offer/booking row locks. It does not take the cash seed-0 lock.
- Automatic payout claim takes the seed-0 lock, then queue/profile/request/ledger rows; it does not inspect active assigned cash bookings or take the dispatch-route lock.

The two driver advisory keys are distinct. Existing code does not provide a common serialization point for cash assignment and payout claim. A proposed unification must specify one global order and migrate every participating entrypoint together; adding a second lock to only one side leaves a race and may introduce deadlocks if lock order differs.

### 34.3 Proposed exposure ledger contract (design only)

A dedicated durable relation is the clearer model than inferring pre-pickup exposure from a receipt that does not yet exist. Proposed conceptual fields (not a migration specification):
- Stable primary key and unique `waybill`; driver owner; payment method; expected cash amount in integer ZAR cents.
- State such as `reserved`, `cash_received`, `deposit_pending`, `reconciled`, `released_pre_pickup`, `custody_exception`, `closed`.
- Creation/update timestamps, transition actor/source, reason code and idempotency/event key.
- Optional references to cash receipt, deposit and final reconciliation; do not duplicate or replace the authoritative signed clearing ledger.

The row must be created in the same transaction that assigns a cash booking to a driver. Reassignment transfers ownership under both drivers' canonical locks in deterministic UUID order. Pre-pickup cancellation may release the reservation only after authoritative proof that pickup/custody did not occur. After pickup, failure/cancellation must retain exposure until cash is returned/deposited and reconciled or an authorized, auditable variance resolution is recorded. A partial deposit must not clear the remaining reservation.

Payout claim must check both: (a) authoritative ledger balance equals exactly zero, with missing/unreadable/NULL/error held; and (b) no active or unresolved exposure reservation exists. An empty ledger must not be interpreted as proof that there is no assigned cash work. Fleet transfer claims require their own beneficiary-aware contract and cannot be assumed covered by ordinary driver payout guards.

### 34.4 Required implementation sequence before any runtime change

1. Map every live booking assignment and reassignment writer, including Edge Function direct REST paths, SQL functions, admin tools and scheduled jobs.
2. Agree one canonical advisory-lock helper/key and lock order across assignment, cash receipt, deposit/reconciliation, manual payout claim, automatic payout claim and payout approval.
3. Specify exposure state transitions and ownership changes, including pre-pickup cancellation versus post-pickup custody exceptions.
4. Design one database-owned assignment/acceptance transaction used by offer acceptance and dispatcher assignment; insert/update exposure and transactional audit/outbox records atomically.
5. Change every payout claim/approval path to inspect exact-zero ledger and unresolved exposure under the same lock, with fail-closed handling for absent evidence.
6. Backfill or explicitly reconcile existing active cash bookings before enabling the new guard; do not silently assume zero exposure during rollout.
7. Add isolated PostgreSQL concurrency and transition tests, then a reviewed staging migration/Edge Function PR. No production or staging mutation is authorized by this design note.

**Disposition:** existing schema has no pre-pickup cash exposure reservation; distinct advisory-lock families permit dispatch/payout interleaving. The minimum safe change is a coordinated database contract plus durable exposure state, not a seed replacement or isolated trigger. Keep all payout paths, fleet transfers and dispatch-volume increase on **HOLD** pending implementation and database concurrency evidence. This section records catalog/source findings only; no DDL, data changes, function calls, deployment, provider request, notification, dispatch, payment, payout, APK build or workflow dispatch was performed.


## 35. Remaining assignment/reassignment writer inventory (2026-12-29)

This section extends the inventory beyond the single-booking dispatcher and offer paths. It combines read-only inspection of active Edge Function source and live PostgreSQL function definitions/ACLs. It is not a claim that every historical or external service-role caller has been exhaustively enumerated.

### 35.1 Multi-stop route creation — `dispatch-routes` v29 and `create_dispatch_route`

The active Edge Function:
1. Validates the requested driver and route stop list.
2. Reads driver profile/account and requires approved/active driver.
3. Reads all requested bookings and checks pending, unassigned and not refunded.
4. Calls `create_dispatch_route(p_driver_user_id,p_created_by,p_stops)`.

The SQL function validates route stop shape, exactly one pickup/dropoff per waybill and pickup-before-dropoff ordering; validates active dispatcher and approved active driver; locks the selected booking rows in waybill order; checks all bookings remain pending/unassigned/not refunded; creates route and route-stop rows; updates every booking to assigned; and writes assignment audit events in one SQL transaction.

**Gap:** the function does not acquire `lock_driver_dispatch_route`, does not lock the driver profile row, does not count/revalidate active bookings or vehicle capacity, does not enforce stacking preferences/route proof, and does not create cash exposure reservations. Its booking-row locks protect those bookings from duplicate assignment but do not serialize two multi-stop routes targeting the same driver or coordinate with payout claim.

**Required:** move driver lock/profile/capacity and cash-exposure checks into the same SQL transaction, using the canonical cross-domain lock order. Revalidate each booking's payment/refund/counter-offer state and each route stop before writing. Do not rely on the Edge Function's earlier driver/booking reads as authority.

### 35.2 Failed-delivery reassignment — `reassign_failed_delivery_atomic`

This SQL function:
- Authorizes active admin/dispatcher.
- Acquires dispatch-route locks for old and replacement drivers in deterministic UUID order.
- Locks/revalidates the replacement driver and failed booking.
- Requires approved/active/eligible replacement driver, no refund, appropriate payment state and available capacity; stacked reassignment is currently disabled.
- Changes booking ownership/status, moves/recreates route stops and writes an audit event atomically.

**Gap:** it acquires only the dispatch-route lock family, not the cash/payout lock. It does not transfer an active-cash exposure reservation or inspect cash receipt/deposit/reconciliation state. Reassigning a post-pickup failed cash delivery must not silently erase the previous driver's custody/liability or create an untracked liability for the replacement driver. The current function's booking-state check accepts status `failed`; it does not itself prove whether pickup/cash custody occurred.

**Required:** model custody/exposure owner explicitly before reassignment. If cash was not collected and pickup never occurred, release/transfer only with verified evidence. If cash was collected or custody is uncertain, require a controlled handover and atomic exposure transfer with actor, reason and proof; do not allow either driver's payout claim while liability is unresolved. Lock both drivers' canonical cash/payout records in deterministic UUID order, then lock booking/route rows consistently.

### 35.3 Single-booking SQL assignment — `dispatch_assign_booking_atomic`

The database contains `dispatch_assign_booking_atomic`, which locks the driver using the dispatch-route lock, locks driver and booking rows, checks payment/counter-offer/refund, staging eligibility, driver work clearance and capacity, then assigns booking, creates route stops and writes the audit event atomically.

The active `dispatch-operations` v84 `assign` action inspected earlier does **not** call this RPC; it performs direct REST updates and separate route-stop/event writes. The RPC therefore cannot be treated as the sole live assignment path.

The RPC also lacks cash exposure reservation and does not coordinate with the seed-0 payout/cash lock. Its staging-test exception is narrowly scoped through `staging_driver_test_job_eligible`; preserve it only with the same server-side allowlist and ownership checks.

### 35.4 Database execution ACL

Live ACL inspection shows the reviewed functions `create_dispatch_route`, `dispatch_assign_booking_atomic`, `reassign_failed_delivery_atomic` and `accept_driver_delivery_offer_with_route_proof` are executable by `service_role`, but not by `anon` or `authenticated`.

This reduces direct client exposure but does not make the functions unreachable: active Edge Functions use service-role database clients. The Edge Function call graph and service-role REST writes must therefore be part of the control boundary. No conclusion is made about uninspected external service-role clients or scheduled jobs.

### 35.5 Other reviewed paths and classification

- `customer-portal` v75 creates customer bookings and can change an accepted booking's payment method to cash; it does not assign a driver in the inspected code. Cash-method conversion must remain compatible with reservation creation: if a booking is already assigned/accepted, the same transaction must create the driver's cash exposure reservation or reject the conversion.
- `apply_paystack_payment` and `apply_payfast_payment` confirm payment and can call `create_next_driver_offer`; they do not directly assign a driver in their inspected definitions.
- `dispatch-routes` v29 uses `create_dispatch_route` for multi-stop assignment; route start and stop-completion actions update route progress, not booking driver ownership.
- `driver-admin` v51 changes onboarding/verification state and invokes eligibility checks; no booking assignment writer was found in the inspected source.
- `driver-cash-operations` v19 invokes cash-operation RPCs, not booking assignment.
- `driver-payouts` v41 and the two Paystack payout functions operate on payout requests/queues, not booking assignment.
- `dispatch-operations` v84 direct assignment and `dispatch-offers` v59 offer creation/acceptance remain the primary inspected single-booking paths.

### 35.6 Consolidated writer matrix

| Path | Mutation boundary | Dispatch lock | Cash/payout lock | Cash exposure reservation |
|---|---|---|---|---|
| Offer acceptance | Atomic acceptance RPC | Yes, seed 20261219 | No | No |
| Dispatcher single assign | Multiple REST writes in v84 | No shared transaction lock in that REST path | No | No |
| Multi-stop route | Atomic `create_dispatch_route` RPC | No | No | No |
| Failed-delivery reassignment | Atomic reassignment RPC | Yes, old/new drivers | No | No |
| `dispatch_assign_booking_atomic` | Atomic SQL RPC; no active caller found in inspected Edge Functions | Yes | No | No |
| Customer cash-method conversion | REST booking update in customer-portal v75 | No | No | No explicit reservation |
| Payment confirmation / offer creation | Payment RPC then offer creation | Not assignment | No | No |

### 35.7 Required closure checklist

Before dispatch volume or payouts can be released:
1. Inventory and route every active assignment writer through one canonical database-owned contract: offer acceptance, dispatcher assignment, multi-stop route creation and failed-delivery reassignment.
2. Include customer cash-method conversion in the same exposure lifecycle; do not permit a post-assignment cash conversion without atomically creating or validating the reservation.
3. Reconcile post-pickup failed-delivery custody before changing driver ownership.
4. Add canonical lock coordination for both old and new drivers, with deterministic lock order and tests against payout claims.
5. Reconcile `dispatch_assign_booking_atomic` reachability and either route it through the shared contract or explicitly retire/deny it through a reviewed migration; service-role ACL alone is not a retirement mechanism.
6. Search all deployed Edge Functions, database triggers, scheduled jobs and external service-role integrations for additional direct `customer_bookings.driver_user_id` writes before finalizing the writer inventory.
7. Test multi-stop concurrency, reassignment custody, cash-method conversion, offer-vs-dispatch races, and payout-vs-assignment races in isolated PostgreSQL.

**Disposition:** the live assignment surface is broader than the two original single-booking paths. Multi-stop route creation and failed-delivery reassignment are atomic in their own domains but do not participate in cash/payout serialization. The dispatcher direct REST path remains non-atomic. Keep payout, fleet transfers and dispatch-volume expansion on **HOLD**. Documentation only; no runtime source, SQL, data, deployment, external message, dispatch, payment, payout, APK build or workflow was changed or invoked.


## 36. Live trigger and scheduled-job cross-check (2026-12-29)

### 36.1 Booking and dispatch trigger inventory

Read-only live catalog inspection of non-internal triggers on the relevant public tables found the following `customer_bookings` triggers:

- `clear_driver_live_location_on_booking_change` — after status/driver changes; cleanup side effect, not an assignment writer.
- `credit_driver_after_booking_payment` — after paid_at/driver changes; invokes earnings settlement logic, not an assignment writer.
- `credit_driver_earning_after_delivery` and `credit_driver_on_delivery_status` — delivery earnings side effects; no new assignment.
- `customer_booking_recalculate_driver_score`, `customer_referral_reward_after_booking_update`, `premium_rewards_after_delivery` — score/reward side effects.
- `expire_public_tracking_location` — tracking lifecycle side effect.
- `swifthaul_customer_booking_inbox_notification` and `swifthaul_driver_booking_change_notification` — notification side effects after booking insert/status/driver changes.
- `admin_cargo_validation_event` — cargo validation event after insert/load change.

Relevant `driver_delivery_offers` triggers emit admin and driver notifications on offer insert/status changes. Relevant payout queue/ledger triggers emit admin payout events, invoke the payout worker, and enqueue reconciled cash payouts. The payout queue hook is a consequential external side-effect boundary, not an assignment writer.

No inspected trigger definition on these tables directly assigns or reassigns `customer_bookings.driver_user_id`. These triggers do not replace the need to route all booking ownership changes through the canonical assignment contract. Notification and payout hooks must be tested with controlled sinks; do not invoke them as part of source inspection.

### 36.2 Active scheduled jobs

The live `cron.job` catalog currently contains four active jobs:

| Job | Schedule | Command | Assignment writer? |
|---|---|---|---|
| `daily-operations-digest-0610-sast` | 10 4 * * * | `generate_daily_admin_operations_digest()` | No, based on command name; function body still requires source review |
| `driver-document-expiry-0600-sast` | 0 4 * * * | `process_driver_document_expiry()` | No, based on command name; function body still requires source review |
| `enforce-staging-driver-test-access` | */5 * * * * | `enforce_staging_driver_test_access()` | No booking assignment indicated; driver access state only |
| `weekly-operations-digest-monday-0600-sast` | 0 4 * * 1 | `generate_weekly_admin_operations_digest()` | No, based on command name; function body still requires source review |

The complete current cron catalog contained no job whose command explicitly names dispatch, booking assignment, cash reconciliation or payout. This is a catalog snapshot, not proof that no external scheduler, webhook, operator script or service-role client exists.

### 36.3 Remaining evidence gap

The trigger and cron cross-check did not reveal another direct booking assignment path. Three items remain before calling the writer inventory closed:
1. Read the bodies of all four scheduled functions and confirm their downstream call graph; do not execute them.
2. Inspect table privileges and RLS policies for `customer_bookings` and route/offer tables to identify authenticated direct-write paths, and inspect all active Edge Function sources for booking ownership mutations beyond the known dispatch/customer/payment functions.
3. Check external automation and service-role clients not represented in Supabase Edge Function or pg_cron catalogs. These cannot be ruled out by database catalog inspection alone.

**Disposition:** no additional assignment writer was identified in the inspected triggers or cron commands. The inventory remains provisionally complete only for the inspected active Edge Functions, public SQL functions, relevant triggers and current pg_cron catalog. Keep payout, fleet transfers and dispatch-volume expansion on **HOLD** until the remaining evidence gaps and shared atomic cash-exposure contract are closed. Documentation only; no scheduled job, trigger, notification, Edge Function, database write, deployment or external action was executed.


## 37. Scheduled-function bodies and table access boundary (2026-12-29)

### 37.1 Scheduled function body review

Read-only inspection of all four active pg_cron function bodies confirms:

- `generate_daily_admin_operations_digest()` and `generate_weekly_admin_operations_digest()` aggregate booking, failed/delivered, cash-liability and payout-queue metrics, then insert an idempotent `admin_operations_events` digest. They do not assign bookings or invoke dispatch.
- `process_driver_document_expiry()` updates expired driver-document status, refreshes driver online eligibility, and inserts audit/notification/operations events. It does not mutate booking driver ownership.
- `enforce_staging_driver_test_access()` expires temporary staging eligibility by updating driver profile verification/onboarding/online flags. It does not mutate bookings or assign work.

The scheduled function bodies were inspected only; none was executed. The document-expiry job can create onboarding notifications and the digest jobs can create admin operations events, so they are not safe to use as test fixtures or dry-run triggers.

### 37.2 Table access and RLS

For `customer_bookings`, `dispatch_routes`, `dispatch_route_stops`, `driver_route_stops` and `driver_delivery_offers`, live catalog checks show:
- RLS is enabled on all five tables.
- No table policies were returned for these tables in the inspected `pg_policies` catalog query.
- `anon` and `authenticated` have no direct SELECT, INSERT or UPDATE table privilege in the inspected checks.
- `service_role` has direct INSERT and UPDATE privilege.

This is consistent with Edge Function/service-role mediation for these tables, but it makes service-role source coverage essential. It does not prove that every service-role client has been identified, and it does not rule out SECURITY DEFINER functions or external service-role credentials.

### 37.3 Scope qualification

The attempt to fetch and scan every active Edge Function source in one bulk pass exceeded the connector's tool-call budget, so that broad scan did not complete. The known assignment-related functions and the other named candidate functions in sections 32–36 were inspected individually; no claim is made that every deployed Edge Function has been exhaustively source-scanned.

Before marking the assignment-writer inventory closed, complete a paginated or batched source audit of all active Edge Functions, then compare against GitHub integration-branch source and any external service-role consumers. Search patterns must include direct `customer_bookings` update/insert/upsert, `driver_user_id`, `assigned_driver`, dispatch RPC calls, and indirect helper/RPC calls. Treat dynamic table names and generic admin mutation helpers as manual-review candidates.

**Disposition:** the four active scheduled functions are not booking assignment writers. The inspected table privileges/RLS reduce direct client writes but concentrate the security boundary in service-role code. The exhaustive Edge Function scan remains open. Payout, fleet transfers and dispatch-volume expansion remain **HOLD**. Documentation only; no jobs, triggers, database writes, notifications, dispatches, payments, payouts, deployments or APK workflows were executed.


## 38. Active Edge Function source audit — complete inventory pass (2026-12-29)

### 38.1 Scope and method

Re-read the live Supabase function inventory and confirmed **77 ACTIVE Edge Functions**. Retrieved and searched each active function's deployed source package in small batches after the earlier connector call-limit issue. Search covered:
- `customer_bookings` and direct table mutations;
- `driver_user_id`, `assigned_driver` and related ownership fields;
- `dispatch_assign_booking_atomic`, `accept_driver_delivery_offer`, `reassign_failed_delivery_atomic`, `create_dispatch_route`;
- adjacent route-stop, offer, cash and payment operations.

This is a source-pattern audit, not proof against dynamically constructed REST paths, external service-role clients, unlisted projects or code not represented in the active function inventory. A hit on `customer_bookings` or `driver_user_id` was manually classified as read, status-only, payment/refund, assignment, or adjacent operation rather than automatically treated as an assignment writer.

### 38.2 Assignment and exposure-relevant writers confirmed

1. **`dispatch-operations` v84**
   - Dispatcher `assign` directly updates `customer_bookings.driver_user_id`, `assigned_driver` and `status` through service-role REST, then separately writes route stops and audit events. This remains a non-atomic assignment writer.
   - Failed-delivery reassignment calls `reassign_failed_delivery_atomic`.
   - Status and arrival actions update delivery lifecycle fields, not driver ownership.
2. **`dispatch-offers` v59**
   - Creates driver offers after separate eligibility/capacity reads.
   - Driver acceptance calls `accept_driver_delivery_offer`, which delegates to the inspected atomic acceptance RPC.
3. **`dispatch-routes` v29**
   - Multi-stop route assignment calls `create_dispatch_route`; route start and waybill sync update route progress only.
4. **`customer-portal` v75**
   - Creates customer bookings and has a cash-payment-method conversion action that updates an already accepted booking to cash. That conversion is not itself driver assignment, but it changes the liability class of an assigned booking and therefore must participate in cash exposure reservation.
   - Quote/booking creation and pickup-approach driver matching were reviewed separately; a suggested/approach driver must not be mistaken for an assigned/custodial driver.
5. **`paystack-payment-initialize` v32**
   - Changes an accepted booking's payment method to card during payment initialization and may restore the dispatch method after failure. Not an assignment writer, but payment-method transitions must not erase or bypass an existing cash exposure reservation.
6. **`paystack-webhook` v42**
   - Updates `refunded_at` after verified full refund. This is not assignment, but refund/closure transitions must reconcile any existing cash exposure and payout reservation.
7. **Other related reads/adjacent operations**
   - `driver-location`, `pod-upload`, `driver-sos`, `order-chat`, `order-rating`, `driver-earnings-dashboard`, `driver-premium`, `cargo-verification`, `driver-insurance-claims`, support/finance/overview/admin functions read booking ownership or active jobs for authorization, evidence, counts or reporting; no additional booking ownership mutation was identified in the inspected source.
   - Driver document, onboarding, insurance, cash ledger, payout and notification functions update their own domain tables or call their domain RPCs; a booking-field search hit alone was not treated as assignment.

### 38.3 Final writer classification for inspected active source

The active Edge Function source audit did not identify a new booking driver-assignment writer beyond the already documented:
- direct dispatcher assignment in `dispatch-operations`;
- atomic offer acceptance through `dispatch-offers`;
- multi-stop route creation through `dispatch-routes`;
- failed-delivery reassignment through `dispatch-operations` to `reassign_failed_delivery_atomic`.

It did identify or reconfirm important non-assignment transitions that affect exposure correctness:
- customer conversion of an accepted booking to cash;
- payment initialization switching an accepted booking to card and restoring dispatch payment state on failure;
- full-refund webhook closure;
- delivery failure and completion status transitions.

These must all call the same cash-exposure lifecycle contract where applicable. Exposure cannot be created only on assignment and then ignored when payment method, driver ownership, refund state or delivery custody changes.

### 38.4 Consolidated transaction contract — design only

The implementation should expose one database-owned transaction boundary with explicit operation modes (new assignment, offer acceptance, multi-stop assignment, reassignment, payment-method conversion, pre-pickup cancellation, post-pickup failure/custody handover, refund/closure). Each operation must:

1. Acquire canonical per-driver cash/payout lock(s) in deterministic order; for reassignment lock both old and new driver IDs in sorted order.
2. Acquire booking/offer/route locks in one documented global order; lock route and booking rows deterministically.
3. Re-read and validate booking state, expected old driver, payment method, paid/refunded state, offer status/expiry, route stops, driver eligibility, capacity, stacking and staging-test allowlist inside the transaction.
4. Create, transfer, release or retain the durable cash-exposure reservation in the same transaction as booking ownership/payment-method/state changes.
5. Preserve post-pickup cash custody as an unresolved liability until signed receipt, deposit and reconciliation or an explicitly authorized variance/handover; no implicit release on failed status or reassignment.
6. Write route stops, offer state, audit event and transactional outbox records in the same commit. External notifications must be sent from an outbox worker after commit, with idempotency and controlled sinks in tests.
7. Ensure all payout entrypoints use the same canonical lock and require authoritative exact-zero cash liability plus no active exposure; missing, NULL, negative, positive or unreadable evidence holds payout pending explicit accounting policy for valid empty-ledger cases.
8. Retain service-role-only execution and deny direct client table writes; audit all function grants and external service-role credentials.

### 38.5 Required isolated PostgreSQL concurrency matrix

- Two dispatchers assign different bookings to the same driver concurrently.
- Two multi-stop routes target the same driver concurrently.
- Offer acceptance races dispatcher assignment for the same booking.
- Offer acceptance races a multi-stop route containing the same booking.
- Cash conversion races payout claim and a new assignment.
- Card conversion/payment failure races cash receipt or cash exposure release.
- Reassignment locks old/new drivers in both request orders without deadlock.
- Reassignment races old-driver payout claim and replacement-driver assignment.
- Post-pickup failure retains custody exposure; pre-pickup cancellation releases only with evidence.
- Refund races payout claim, cash deposit reconciliation and failed-delivery custody.
- Duplicate/replayed requests create one booking assignment, one exposure reservation, one audit/outbox event.
- Every read/lock/ledger/exposure error fails closed and leaves booking ownership and money state unchanged.

**Disposition:** the 77-function active-source inventory pass is complete for the deployed Supabase project snapshot. The known writer set is now classified; external service-role clients, dynamic REST helpers and other projects remain outside that inventory. No runtime code or migration was written. The transaction contract and PostgreSQL tests remain design work, not implementation. Payout, fleet transfers and dispatch-volume expansion remain **HOLD**.


## 39. Cash-exposure schema migration, backfill, rollout and rollback plan (design only)

### 39.1 Migration objective and non-negotiable invariants

Introduce a durable, auditable representation of cash still in a driver's custody or operational responsibility. The exposure record is not a second cash ledger and must not be treated as revenue, a receipt, a deposit, a payout or proof of payment. It prevents payout while an assigned cash job may still create a liability that has not yet been cleared.

The migration must preserve these invariants:
- A cash booking assigned to a driver creates an exposure reservation in the same database transaction as the assignment.
- A change from card to cash on an already assigned booking creates the reservation in the same transaction as the payment-method change; if it cannot, reject the conversion.
- Reassignment transfers exposure atomically between old and new drivers while retaining a complete audit trail. Post-pickup custody cannot be silently released or transferred without an explicit custody handover.
- A cash receipt, deposit, reconciliation, cancellation, refund or authorized variance changes exposure only through an idempotent, state-checked database operation.
- Payout claim and approval require both authoritative cash-ledger clearance and absence of blocking exposure. Unknown, missing, malformed, stale or unreadable evidence means HOLD.
- The legacy cash ledger remains the accounting source of truth for cash movements. Exposure is an operational liability/reservation control linked to that ledger.
- No migration may infer that a cash booking is settled merely because a ledger row is absent.

### 39.2 Proposed relation — logical schema, not executable DDL

Proposed relation name: `driver_cash_exposures`. Final naming and field types must be reconciled against the current live schema and naming conventions before a migration is authored.

Required logical fields:
- Stable primary key.
- `waybill`: non-null FK/reference to the canonical booking; unique for the active exposure lifecycle.
- `driver_user_id`: non-null current responsible driver.
- `payment_method`: constrained to the supported payment method vocabulary; exposure applies to cash only.
- `expected_amount_cents`: non-negative integer amount expected to be collected; must be sourced from the canonical booking total and fee rules, not client input.
- `state`: constrained lifecycle state.
- `custody_started_at`, `cash_received_at`, `deposit_submitted_at`, `reconciled_at`, `released_at`: nullable lifecycle timestamps with state-consistency checks.
- `receipt_id`, `deposit_id`, `reconciliation_reference`: nullable references to existing cash accounting records where applicable.
- `idempotency_key`: non-null operation key, unique within the intended scope.
- `created_at`, `updated_at`, `created_by`, `updated_by`, `source_operation`, `reason_code`: provenance and audit fields.
- `version` or equivalent optimistic-concurrency counter for guarded state transitions.
- Optional `supersedes_exposure_id` / `transferred_from_exposure_id` to preserve transfer lineage without overwriting historical responsibility.

Suggested states:
- `reserved`: assigned cash job; collection/custody not yet proven.
- `cash_received`: receipt recorded; driver remains liable to deposit/reconcile.
- `deposit_pending`: deposit submitted but not reconciled.
- `custody_exception`: post-pickup failure, disputed amount, lost contact or incomplete handover; blocks payout.
- `reconciled`: linked accounting evidence confirms the required amount is cleared.
- `released_pre_pickup`: verified cancellation before custody began; no cash collected.
- `closed_authorized_variance`: explicit, authorized accounting adjustment with reason and audit evidence.

Do not model `reconciled`, `released_pre_pickup` or `closed_authorized_variance` as deletions. Retain terminal records for audit and idempotency. A partial deposit must leave the residual liability represented; either store a reconciled amount and remaining amount with strict bounds, or keep a blocking state until the residual is resolved. Never mark the entire exposure reconciled after a partial deposit.

### 39.3 Constraints and indexes to validate before implementation

Candidate constraints:
- Unique active exposure per waybill (use a partial unique index only after terminal-state semantics and re-open/retry rules are finalized).
- Foreign keys to booking, driver, receipt and deposit tables with deletion restricted for financial/audit history.
- `expected_amount_cents >= 0`; if partial settlement is represented, `0 <= settled_amount_cents <= expected_amount_cents`.
- State/timestamp consistency checks; no `reconciled` state without matching reconciliation evidence.
- Unique idempotency key scoped to operation and waybill.
- Indexes for active exposure by driver/state, active exposure by waybill, receipt/deposit linkage and time-based reconciliation queues.
- Explicit handling for booking amount changes after reservation: either immutable snapshot plus approved adjustment event, or a controlled recalculation operation. Never silently overwrite the original expected amount.

Index design must be validated against production-like row counts and query plans. Avoid an unbounded table scan in payout claims or assignment transactions. Any index creation on a live populated table must use the supported low-lock strategy and be separately approved.

### 39.4 Migration phases and gating

**Phase 0 — Freeze assumptions and reconcile vocabulary**
- Reconfirm live table columns, enum/check constraints, FK targets, booking status vocabulary, payment-method vocabulary, cash receipt/deposit amount semantics, payout claim entrypoints and all assignment writers.
- Define precisely when pickup/custody begins; current status labels alone may not be sufficient proof.
- Decide treatment of partial deposits, refunds after collection, customer short-pay/over-pay, disputed cash, driver replacement and fleet beneficiaries.
- Approve accounting ownership and authorized variance roles.
- No DDL until these decisions are signed off.

**Phase 1 — Additive schema**
- Create exposure relation, audit/transition history and any required indexes/constraints as additive objects.
- Add RLS and grants deliberately: deny anon/authenticated direct mutation; allow only narrowly scoped service-role transaction functions. Avoid broad table grants.
- Add no trigger that guesses business state from an incomplete row update.
- Verify migration on a disposable copy and confirm down/forward recovery behavior before staging.
- Do not backfill or enforce payout blocking in this phase.

**Phase 2 — Read-only backfill inventory**
- Snapshot all non-terminal cash bookings and compare with cash receipts, deposits, reconciliation ledger, failed/cancelled statuses, refunds, driver assignment and payout state.
- Classify each waybill into: assigned/pre-pickup, picked-up/in-transit, receipt recorded, deposit pending, reconciled, pre-pickup cancelled, post-pickup exception, ambiguous/missing evidence.
- Produce counts and cents totals by driver and state, plus unmatched/orphan receipt/deposit rows and duplicate references.
- Do not automatically create a cleared exposure from absence of ledger evidence.
- Ambiguous records go to a human-reviewed exception queue and remain payout-blocking.
- Backfill should be deterministic, resumable, idempotent and separately approved. Preserve source row IDs and source timestamps.

**Phase 3 — Shadow verification**
- Populate candidate exposure records in a non-enforcing staging copy or controlled shadow mode.
- Compare exposure totals and states with booking, receipt, deposit and ledger records.
- Re-run the backfill from the same snapshot and prove idempotency.
- Reconcile every discrepancy; obtain finance/operations sign-off on total liability by driver and fleet.
- Shadow reads must not affect payout eligibility or dispatch.

**Phase 4 — Atomic writer cutover**
- Introduce one canonical database transaction API and route every identified assignment/payment-method/custody transition through it.
- Update `dispatch-operations`, `dispatch-offers`, `dispatch-routes`, `customer-portal`, payment initialization/webhook paths and cash operations to call the transaction API rather than direct ownership/exposure mutations.
- Keep old paths disabled or rejected after cutover; do not allow mixed old/new writers.
- Add transactional audit and outbox records. Deliver external notifications only after commit.
- Deploy writer support before enabling payout enforcement; verify every active Edge Function version and caller is on the compatible contract.

**Phase 5 — Enforce payout hold**
- Update automatic worker, manual request, admin review, fleet payout and legacy reservation paths only after their reachability and ACL have been exhaustively established.
- Under the canonical driver lock, verify exact ledger balance and absence of blocking exposure; treat query errors and missing data as HOLD.
- Do not enable fleet payout using an individual-driver exposure check; fleet has its own beneficiary/liability contract.
- Start with a manually supervised staging cohort and compare decisions against finance-reviewed expected outcomes.

**Phase 6 — Observe and expand**
- Monitor exposure creation/closure parity, blocked payout reasons, unresolved custody age, ledger mismatches, deadlocks, transaction retries and outbox delivery.
- Reconcile daily during the beta. Any unexplained difference, duplicate exposure, missed writer, lock timeout or payout bypass returns the system to HOLD.
- Increase dispatch volume only after sustained reconciliation and concurrency evidence, not merely successful deployment.

### 39.5 Backfill and reconciliation acceptance criteria

Before enforcement:
- Every active cash booking with a responsible driver has exactly one active exposure.
- Every active exposure references an existing booking, valid driver and cash payment method.
- No active exposure is marked reconciled without matching receipt/deposit/reconciliation evidence for the full amount or an explicitly approved variance.
- Every receipt/deposit maps to the correct waybill and responsible driver; unmatched and duplicate rows are resolved or held.
- All pre-pickup cancellations are supported by evidence that pickup/custody never began.
- Every post-pickup failed delivery has a documented custody outcome and remains blocking until resolved.
- Per-driver exposure totals reconcile to the cash ledger and finance-reviewed operational liability report; differences are zero or individually documented and approved.
- Backfill is repeatable without duplicate records or changed historical facts.
- A sample and all high-value/exceptions are independently reviewed by finance/operations.

### 39.6 Rollback and recovery strategy

Prefer a forward-fix/feature-flag rollback over destructive schema rollback once financial exposure records exist.

- Before writer cutover: additive schema may be disabled; retain the empty schema for diagnosis or remove it only if no records, dependencies or grants exist and a separately approved cleanup is safe.
- During shadow mode: stop shadow writers and preserve the generated evidence for reconciliation; no payout behavior should change.
- During writer cutover: disable new dispatch/cash conversion paths or return controlled retryable errors. Do not fall back to the old unsafe direct-write path.
- During payout enforcement: keep payout HOLD if exposure reads fail. Never bypass the guard to restore availability.
- If exposure write fails after a transaction starts, the whole assignment/payment-method/custody transaction must roll back.
- If outbox delivery fails after commit, retain the committed business transaction and retry the outbox idempotently; do not repeat assignment or money movement.
- Never delete exposure, receipt, deposit, ledger, audit or payout records as a rollback technique.
- Any correction to a mistaken exposure must be a compensating, authorized, idempotent transition with before/after evidence.
- Restore from backup only under a separately approved recovery plan that reconciles bookings, cash ledger, deposits and payout provider state before reopening operations.

### 39.7 Required pre-migration evidence pack

The implementation PR must include:
1. Fresh schema snapshot and reviewed ERD/relationship map.
2. Final state-transition table and accounting sign-off.
3. Enumerated writer/caller matrix, including all 77 active functions, SQL functions, triggers, cron jobs and known external service-role clients.
4. Migration SQL with lock strategy, grants/RLS, constraints and index plan.
5. Deterministic backfill script, dry-run report and resumability proof.
6. Rollback/forward-recovery runbook and feature-flag behavior.
7. Isolated PostgreSQL tests for all Section 38 concurrency cases, including real transaction/advisory-lock behavior (not in-memory simulation).
8. Security tests proving client roles cannot mutate exposure and only approved service-role functions can transition it.
9. Reconciliation report with per-driver and fleet totals and exception sign-off.
10. Staging release plan with explicit stop conditions and a separate approval for any live migration or payout enforcement.

**Disposition:** this section is an implementation/migration design only. No SQL migration, table, index, trigger, backfill, RLS policy, grant, feature flag or runtime function was created or changed. No payout or dispatch behavior was altered. The existing payout, fleet-transfer and dispatch-volume HOLD remains in force.


## 40. Implementation PR breakdown and dependency order

**Purpose:** convert Sections 29–39 into independently reviewable implementation stages without mixing schema, transaction logic, runtime callers, backfill, and enforcement into one change. This is a sequencing plan only. No implementation PR, migration, runtime code, feature flag or deployment is created by this section.

### 40.1 Required ordering

| Stage | Proposed PR scope | Depends on | Merge gate |
|---|---|---|---|
| A — additive data model | New exposure table, keys, checks, indexes, RLS/grants, audit fields; additive migration only | Fresh schema/ERD and accounting-approved state model | Schema review, least-privilege tests, migration applies cleanly to disposable PostgreSQL |
| B — canonical transaction contract | Shared SQL functions for reserve/transfer/release/receipt/reconcile/close; deterministic driver + booking lock order; idempotency and transactional audit/outbox | A | Real PostgreSQL concurrency tests prove serialization, no duplicate exposure and fail-closed behavior |
| C — assignment and payment-method writers | Integrate offer acceptance, dispatcher assignment, multi-stop route, failed-delivery reassignment, and cash-method conversion into B's transaction contract | B | Every active writer has source/call-site coverage; custody-aware reassignment; no REST multi-write partial assignment |
| D — cash and payout enforcement | Receipt/deposit/reconciliation transitions; automatic/manual/admin/fleet payout claim and guard paths; exact-zero ledger plus no active exposure | B; C for assignment-created exposure | All payout entrypoints use same canonical lock/guard; NULL/missing/unreadable/error states block; fleet path included |
| E — read-only backfill tooling | Inventory and report active cash bookings, receipts, deposits, ledger, payouts and candidate exposure rows; deterministic resumable dry-run only | A and approved state mapping | Per-driver/fleet totals reconcile; every ambiguous or unmatched record is surfaced; finance sign-off before any write mode |
| F — isolated PostgreSQL verification | Transactional race, lock-order, rollback, idempotency, RLS/ACL, refund/custody and payout tests; provider and notification sinks mocked | B–E code available on test branch | Tests use real PostgreSQL transactions/advisory locks; no in-memory lock simulation presented as database proof |
| G — shadow verification and controlled enforcement | Read-only shadow comparison, metrics/alerts, feature-gated enforcement and staged rollback/forward-recovery controls | A–F merged and all evidence signed | Shadow discrepancy window clean; separate written approval for migration execution, enforcement activation and any payout release |

### 40.2 PR boundaries and suggested file ownership

- **A — schema:** migration files, schema snapshot/ERD, RLS/grants, schema-only tests. No Edge Function edits and no backfill writes.
- **B — transaction contract:** SQL functions and database tests only. Keep the lock-order specification next to the functions. Do not silently retain older direct-write paths as fallbacks.
- **C — writers:** narrowly scoped changes to `dispatch-offers`, `dispatch-operations`, `dispatch-routes`, failed-delivery reassignment, and `customer-portal` cash conversion. Each caller must pass an idempotency key and consume the canonical transaction result. No payout-provider calls in the assignment transaction.
- **D — financial guards:** cash operations, payout request/review/worker entrypoints and fleet payout path. Provider transfer remains outside the DB transaction; use a durable claim/outbox and provider-state recovery. No live transfer tests.
- **E — backfill:** read-only report mode is the default and only mode in the initial PR. Any write-capable mode must be a separate, explicitly approved change with dry-run artifact, resumability, audit and reconciliation.
- **F — tests:** disposable isolated PostgreSQL, fake Paystack/provider adapter, fake notification/email sink. No staging production credentials or real provider endpoints.
- **G — rollout:** shadow-only first; feature gates default OFF. Include discrepancy thresholds, operator runbook, monitoring and a fail-closed stop switch. Enabling any gate is a separate approval.

### 40.3 Cross-stage acceptance criteria

1. All assignment and payment-method writers in Sections 35–38 are mapped to a canonical transaction; any newly discovered writer blocks rollout until integrated.
2. One documented global lock order covers driver, booking/waybill, offer, exposure, cash ledger/deposit and payout claim. Old and replacement drivers are locked in deterministic order during reassignment.
3. An active cash booking reserves exposure atomically with assignment or cash-method conversion. Pre-pickup cancellation releases it only with verified evidence; post-pickup failure remains a custody exception until reconciled.
4. Partial deposits leave the residual exposure open. Reconciliation, payout claim and exposure closure are idempotent and auditable.
5. Every payout path, including fleet, checks both exact cash-ledger liability and active exposure under the canonical lock. Missing, NULL, malformed, stale or unreadable data fails closed.
6. The provider call is not inside a long-running database transaction. A durable claim and recovery path handles accepted-then-timeout, provider verification outage, local persistence failure, duplicate triggers and webhook replay.
7. Client roles cannot write exposure or invoke privileged transitions. Service-role access is restricted to reviewed functions and audited callers.
8. Tests prove actual PostgreSQL serialization and rollback. The existing 15/15 in-memory harness is useful unit coverage but is not acceptance evidence for database locking.
9. Backfill has zero unexplained variance and explicit finance sign-off before any write or enforcement.
10. No customer/driver communications, push sends, real payments, transfers, refunds, payouts or APK workflows are part of automated verification.

### 40.4 Merge and rollout sequence

- Review and merge A only after schema/security review.
- Merge B only after isolated PostgreSQL lock tests pass.
- Merge C and D only after their callers are covered by the canonical contract and tests; do not enable payout enforcement merely because code has merged.
- Merge E in read-only mode; obtain finance sign-off before separately approving any backfill write.
- Merge F after it certifies the integrated candidate against a disposable PostgreSQL instance.
- Merge G in shadow mode with all enforcement flags OFF. Observe and reconcile discrepancies before any separately approved activation.
- Keep the operational readiness HOLD on payout, fleet transfers and dispatch-volume expansion until every applicable gate is evidenced and explicitly released.

### 40.5 Stop and recovery conditions

Stop the rollout immediately on lock-order inversion/deadlock, duplicate or missing exposure, unexplained ledger variance, stale or ambiguous provider state, failed idempotency, unauthorized mutation, incomplete caller inventory, unexpected notification/provider traffic, or any mismatch between shadow results and the source ledger. Do not fall back to legacy direct writes or bypass guards to restore throughput. Preserve evidence, reconcile provider and database state, and use an approved forward-fix or recovery plan.

**Disposition:** this is a docs-only dependency plan appended to the existing operational-readiness draft. No implementation PRs were opened, no code or database objects were changed, no migration/backfill was run, and no runtime flag was enabled. All financial and dispatch HOLDs remain in force.


## 41. Stage A — additive cash-exposure schema specification

**Status:** design and review checklist only. This section is the schema handoff for Stage A in Section 40. It is not executable SQL and does not authorize a migration, table creation, grants, backfill, trigger, or runtime change.

### 41.1 Design objective and non-goals

The additive model must record the cash liability created when a cash booking is assigned or converted to cash, and retain that liability through receipt, deposit, partial deposit, reconciliation, custody exception and authorized closure. It must give payout guards a durable, queryable view of active cash exposure that is independent of whether a cash receipt row has already been written.

Stage A must not change booking, dispatch, receipt, deposit, ledger, payout or fleet-transfer behavior; reinterpret existing ledger event types; create assignment or cash-method triggers; backfill or mutate bookings; enable payout enforcement; or store customer/driver identity documents, payment credentials or unnecessary personal data.

### 41.2 Proposed relation and field contract

Proposed relation name: `public.driver_cash_exposures`. Confirm naming and existing schema conventions against a fresh schema snapshot before implementation.

| Field | Proposed type / rule | Purpose |
|---|---|---|
| `id` | UUID primary key | Stable exposure identity |
| `waybill_id` | Existing waybill key type; NOT NULL | Links exposure to one booking; exact FK target/type must be verified |
| `driver_user_id` | Existing driver user key type; NOT NULL | Driver bearing the cash custody/liability |
| `payment_method` | Constrained text/enum; initially cash only | Payment method at reservation |
| `currency` | Constrained text; expected `ZAR` | Prevents mixing currencies |
| `expected_amount_cents` | BIGINT, positive | Amount expected to be collected/cleared; accounting meaning requires sign-off |
| `received_amount_cents` | BIGINT, non-negative, default 0 | Cumulative verified receipt amount |
| `deposited_amount_cents` | BIGINT, non-negative, default 0 | Cumulative deposit amount supported by evidence |
| `reconciled_amount_cents` | BIGINT, non-negative, default 0 | Amount matched to authoritative clearing ledger |
| `state` | Constrained text/enum | Lifecycle state from Section 39 |
| `version` | BIGINT, positive, default 1 | Optimistic transition/version check |
| `idempotency_key` | Text/UUID, NOT NULL per transition command; scope to be decided | Prevents duplicate transitions |
| `source` | Constrained text | Assignment, cash conversion, receipt, deposit or authorized correction |
| `created_at`, `updated_at` | TIMESTAMPTZ NOT NULL | Lifecycle timestamps |
| `reserved_at`, `cash_received_at`, `deposit_pending_at`, `reconciled_at`, `closed_at` | Nullable TIMESTAMPTZ | State-specific evidence timestamps |
| `receipt_id`, `deposit_id`, `reconciliation_reference` | Nullable references using verified existing key types | Links to existing financial evidence |
| `released_at`, `release_reason`, `released_by` | Nullable timestamp/text/actor | Auditable pre-pickup release |
| `closed_reason`, `closed_by` | Nullable text/actor | Authorized variance or closure provenance |
| `metadata` | JSONB, default empty object; allowlisted keys only | Non-sensitive source/version context |

Inspect existing table definitions and key types before choosing foreign keys. Do not assume `waybill_id`, user IDs, receipt IDs or deposit IDs have a particular SQL type or referenced table. Avoid duplicating customer names, phone numbers, addresses or document data.

### 41.3 Accounting decisions required before constraints are finalized

The schema must not invent the amount being protected. Finance and product owners must document:

1. Whether `expected_amount_cents` means the full cash amount collected from the customer, the driver-held amount after platform deductions, or another explicitly defined liability.
2. Whether the R60 platform fee is included in customer cash collection and how it appears in existing booking and ledger records.
3. The authoritative booking price snapshot and treatment of discounts, surcharges, tips, refunds, partial collections and price adjustments.
4. How existing `driver_cash_receipts`, `driver_cash_deposits` and `driver_cash_clearing_ledger` amounts map to exposure amounts, including partial deposits and authorized variances.
5. Whether a booking can change from cash to electronic payment after reservation, and the evidence required to release or replace the reservation.
6. Whether more than one exposure record per waybill is needed for correction/history. Preferred design: retain history, but permit at most one active exposure per waybill.

Until these are signed off, amount columns are proposed fields, not a final accounting formula.

### 41.4 State and integrity constraints

Use the lifecycle vocabulary from Section 39:
- `reserved`: cash liability reserved atomically with assignment or cash-method conversion.
- `cash_received`: receipt evidence recorded; liability remains open until cleared.
- `deposit_pending`: deposit evidence submitted but not reconciled; residual liability remains open.
- `custody_exception`: post-pickup failure, disputed collection, missing deposit or other unresolved custody issue.
- `reconciled`: verified ledger/deposit evidence covers the exposure under the approved accounting rule.
- `released_pre_pickup`: reservation released after evidence that pickup/cash custody never began.
- `closed_authorized_variance`: explicitly approved variance closure with reason and actor.

Candidate constraints, to be finalized against the accounting decisions:
- Positive `expected_amount_cents`; non-negative received/deposited/reconciled amounts.
- Amount bounds must follow approved accounting semantics; do not impose a simplistic deposited ≤ received rule until ledger semantics and partial-deposit handling are confirmed.
- State-specific timestamps and closure/release provenance must be mutually consistent.
- `version` must be positive and increment on every successful transition.
- State changes must be performed through reviewed transaction functions; arbitrary state updates are prohibited.
- Keep terminal rows for audit. A new reservation after authorized release must not erase prior exposure history.

### 41.5 Index and uniqueness plan

Validate query plans against real access patterns before choosing final index definitions:
- Primary key on `id`.
- Unique active exposure per waybill, implemented with a partial unique index over the agreed active-state set. Keep the state list synchronized with the transition model.
- Index active exposures by `driver_user_id` and state for payout guards and driver reconciliation.
- Index `waybill_id` for booking/receipt lookups.
- Index non-null receipt/deposit references where lookup and duplicate prevention require them.
- Unique idempotency scope on transition command identity, not a globally unique key unless the caller contract guarantees global uniqueness.
- Avoid broad JSONB indexes without a demonstrated query requirement.

A partial unique index alone is not a concurrency strategy. Assignment, conversion, reassignment and payout must still use the canonical transaction and lock order from Sections 38–40.

### 41.6 RLS, grants and write boundary

- Enable RLS and define no direct customer/driver policies for this internal financial liability relation.
- Do not expose the table through public/client-facing API schemas or views.
- Revoke direct table privileges from `anon` and `authenticated`; verify effective privileges and policies in tests.
- Prefer narrowly scoped, reviewed database functions as the only write boundary. Grant EXECUTE only to the required service role; verify function ownership, SECURITY DEFINER search path and authorization checks.
- Do not assume RLS alone protects against service-role access or privileged functions. Review service-role bypass behavior and every caller.
- Do not grant broad table writes to a generic Edge Function helper. Any retained service-role direct access must be narrowly documented and tested.
- Record actor/source and idempotency provenance for every transition; never accept arbitrary client-supplied actor identity as authoritative.

### 41.7 Migration shape and Stage A acceptance checklist

The eventual migration should be additive and ordered:
1. Confirm fresh schema snapshot, referenced key types, table ownership, existing RLS/grants and naming conventions.
2. Add the new relation and basic constraints without altering existing financial tables.
3. Add indexes after reviewing active-state definition and expected query plans.
4. Enable RLS and apply least-privilege grants/policies.
5. Add schema-level tests for constraints, uniqueness, permissions and referential behavior.
6. Document the relation and state vocabulary in the schema/ERD.
7. Verify applying the migration to a disposable database and verify a clean rollback/forward-recovery plan. Do not test against the live staging database.

Stage A is accepted only when amount semantics and state model have written accounting approval; referenced key types and FK targets are confirmed; the active-state set and partial uniqueness rule are explicit; RLS, grants and function permissions are verified with role-level tests; no existing booking, cash, payout, dispatch or fleet data has changed; the migration is additive and disposable-PostgreSQL tests pass; and no triggers or runtime callers are introduced in Stage A.

### 41.8 Explicit unresolved items and HOLD

Unresolved before implementation: amount semantics; exact FK targets/types; final active-state set; whether receipt/deposit links are one-to-one or one-to-many; permitted over/underpayment variance; idempotency-key scope; function ownership and service-role execution boundary; whether history is one row per waybill or multiple versioned rows.

**Disposition:** Stage A remains a specification, not an implementation. No SQL was written or executed, no database object or permission was changed, no backfill was performed, and no feature was enabled. The payout, fleet-transfer and dispatch-volume HOLD remains unchanged.


## 42. Stage B — canonical transaction and lock-order contract

**Status:** transaction design and review checklist only. This section defines the contract that Stage B must implement after Stage A is approved. It is not executable SQL and does not authorize database functions, lock changes, migrations, Edge Function edits, or deployment.

### 42.1 Transaction boundary and invariants

Every operation that can create, transfer, release, receive, reconcile, or settle driver cash exposure must execute its database state changes in one transaction. The transaction must either commit the complete business transition and its audit/outbox records, or roll back all of them.

The canonical contract must preserve these invariants:
1. At most one active cash exposure exists for a waybill.
2. A cash booking cannot become assigned to a driver without the matching exposure being reserved in the same transaction.
3. A driver cannot receive a cash exposure transfer unless the old and new driver locks are both held and custody status permits transfer.
4. A pre-pickup release requires authoritative evidence that pickup/cash custody did not begin. Post-pickup failure remains an open custody liability or exception; it is never released by ordinary reassignment.
5. Receipt, deposit, reconciliation and closure transitions are idempotent, amount-bounded under the approved accounting model, and linked to immutable evidence.
6. Every payout claim checks both the authoritative cash ledger and active exposure under the same canonical driver lock. Any non-zero, missing, NULL, malformed, stale, or unreadable liability result blocks the claim.
7. No provider API call, email, WhatsApp, FCM send, or other network side effect occurs inside the database transaction.
8. Audit and outbox records commit atomically with the business state. Outbox delivery is retried separately and idempotently.

### 42.2 Canonical lock hierarchy

The current source review found distinct advisory-lock families (dispatch seed `20261219` and cash/payout seed `0`). Stage B must not simply add another lock while leaving those families as competing authorities. The implementation must choose one documented canonical lock namespace and migrate every participating writer to it in a coordinated cutover.

Proposed global acquisition order:

1. **Driver advisory locks:** acquire all affected driver locks first, sorted by canonical immutable driver UUID/user ID ascending. For reassignment, lock both old and replacement drivers in the same sorted order. Never acquire a second driver lock after progressing to a later lock class.
2. **Waybill/booking advisory locks:** acquire all affected waybill locks second, sorted by canonical waybill key. For multi-stop routes, sort the complete set before acquiring any.
3. **Database rows:** lock rows in a documented table order, and within each table by primary key ascending. Candidate order: driver profile/eligibility rows; booking rows; offer rows; route and route-stop rows; exposure rows; receipt/deposit/ledger rows; payout request/queue/claim rows. Confirm actual FK and trigger interactions against a fresh schema before finalizing this order.
4. **Write and commit:** perform conditional state transitions, financial ledger changes, audit insertion and outbox insertion only after all required locks and revalidation are complete.

This hierarchy is a proposed contract, not a claim that existing functions already comply. Any trigger or called function that takes a lock outside this order must be identified and redesigned or proven safe before rollout. Do not mix advisory-lock and row-lock acquisition in different orders across callers.

### 42.3 Lock identity and compatibility requirements

- Use one namespaced lock-key derivation for each logical resource; document collision behavior and ensure driver and waybill namespaces cannot alias.
- Use stable database identifiers, not display names, phone numbers, mutable vehicle IDs, or client-provided arbitrary lock keys.
- For multiple resources, deduplicate and sort identifiers before acquisition. All callers must use the same ordering and key derivation.
- Lock acquisition must occur inside the same transaction as the state change. Session-level locks or locks released before commit are not acceptable.
- Define bounded lock-wait behavior. A timeout/deadlock must abort the whole transaction and return a retryable, non-success result; never continue with a partial lock set.
- Inventory every existing advisory lock, row lock, trigger and nested function. Replace or bridge legacy seeds only in a coordinated migration after proving no caller can bypass the canonical lock.
- PostgreSQL transaction-level advisory locks serialize cooperating callers only. They do not protect against unreviewed direct service-role writes; revoke or route those writes through the canonical functions.

### 42.4 Canonical transaction operations

The database API should expose narrowly scoped operations rather than a generic arbitrary-table mutation helper. Exact function names and argument signatures are implementation decisions, but the required semantics are:

| Operation | Required atomic work | Fail-closed conditions |
|---|---|---|
| Reserve exposure / assign cash booking | Lock driver + waybill; revalidate driver eligibility, booking state, payment/refund status, capacity/stacking and offer/route ownership; assign booking and create exposure together; write audit/outbox | Existing active exposure, ineligible driver, stale offer, invalid payment state, capacity conflict, unresolved custody |
| Convert payment method to cash | Lock driver + waybill; re-read current booking/payment state; reserve exposure and update payment method together | Payment already captured/ambiguous, assignment mismatch, no valid driver, amount semantics unresolved |
| Transfer exposure / reassign | Lock old and new drivers in sorted order plus waybill; revalidate booking and custody; transfer exposure and assignment atomically with lineage/audit | Pickup/cash custody unresolved, missing old exposure, conflicting active exposure, replacement ineligible |
| Release pre-pickup exposure | Lock driver + waybill; verify authoritative no-pickup/no-receipt evidence; release exposure and update booking/assignment consistently | Any pickup, receipt, custody exception, ambiguous state or missing evidence |
| Record cash receipt | Lock driver + waybill; verify assigned booking and expected amount under approved accounting rule; insert receipt/ledger and advance exposure once | Duplicate receipt, mismatched amount/driver/waybill, stale exposure version |
| Submit/reconcile deposit | Lock driver and all affected waybills in canonical order; bind deposit to unique bank-credit identity; record partial allocation and residual exposure; maker/checker separation | Duplicate bank credit, self-approval, mismatched account/currency/amount, ambiguous statement identity |
| Close authorized variance | Lock driver + waybill; require explicit authorized reason, evidence and approval; retain full history | Missing checker/authority, unexplained variance, unresolved provider or custody state |
| Claim payout | Lock driver; inspect exact cash ledger and all active exposure; atomically reserve payout claim and earnings; create durable provider outbox/claim record | Any non-zero liability, active exposure, missing/unreadable records, competing claim, stale balance |

A function must return a stable outcome code and committed entity identifiers. Callers must not infer success from HTTP 200 alone; they must inspect the transaction result and persisted state.

### 42.5 Revalidation and idempotency contract

- Treat Edge Function prechecks as user-experience hints only. Re-read and revalidate every mutable eligibility, booking, offer, payment, refund, capacity, stacking, route and custody condition after locks are held.
- Require an idempotency key for every externally retriable command. Scope it to actor/service + operation + stable business resource, with a unique database constraint and a stored request fingerprint.
- Reuse of a key with the same fingerprint returns the original committed result. Reuse with a different fingerprint returns a conflict and performs no mutation.
- Increment exposure version exactly once per successful transition; use expected-version checks where a caller has observed a prior state.
- A retry after transaction rollback may safely re-run. A retry after commit must return the prior result without duplicating assignment, receipt, deposit allocation, ledger event, audit event, outbox event or payout claim.
- Never use client timestamps or client-supplied actor IDs as authoritative evidence. Use server timestamps and authenticated/verified service identity.

### 42.6 Audit, outbox and provider boundary

The transaction must write:
- A structured audit event with actor/service, operation, waybill, affected driver(s), prior and next state, reason code, idempotency key, transaction timestamp and correlation ID.
- An outbox event with a stable event ID and allowlisted payload sufficient for downstream processing, without secrets or unnecessary personal data.
- For payout, a durable claim/attempt record before any provider call; provider calls happen after commit, and accepted-then-timeout is resolved by querying the same provider reference before any retry.

Outbox workers must claim work idempotently, use bounded retries, record provider acceptance separately from delivery/settlement, and never repeat the underlying assignment or financial ledger transition. Notification, email and WhatsApp delivery must use controlled sinks in tests. No real provider calls are part of Stage B verification.

### 42.7 PostgreSQL concurrency and failure test matrix

Stage B is not accepted by static assertions or in-memory mutex tests alone. Use a disposable PostgreSQL instance with independent connections and real transactions/advisory locks. At minimum prove:

1. Two simultaneous cash assignments to the same driver cannot exceed capacity or create duplicate active exposure.
2. Two drivers accepting the same offer produce exactly one assignment and one exposure.
3. Concurrent multi-stop route creation and single-job assignment serialize capacity and waybill ownership correctly.
4. Reassignment locks old/new drivers deterministically; opposing reassignment attempts do not deadlock or double-own exposure.
5. Cash-method conversion racing payment capture or payout cannot create an unreserved cash liability or release a captured payment.
6. Receipt submission racing pre-pickup cancellation produces one valid terminal ordering, never a released exposure plus a receipt.
7. Partial deposit and payout claim serialize; residual liability blocks payout.
8. Deposit reconciliation racing another deposit cannot claim the same bank credit twice.
9. Post-pickup failure/reassignment preserves custody liability until authorized resolution.
10. Refund/reversal racing payout claim cannot pay out reversed earnings or erase cash exposure.
11. Duplicate command and webhook/outbox retries return the same result without duplicate ledger/audit/provider effects.
12. Injected errors at every write boundary roll back all business, ledger, audit and outbox writes.
13. Lock timeout, deadlock, missing row, NULL balance, malformed amount and permission failure all return non-success and leave state unchanged.
14. Client roles cannot execute privileged transitions or mutate exposure directly; service-role entrypoints enforce caller scope and idempotency.

Capture transaction timelines, lock waits, SQLSTATE/error outcomes, before/after row snapshots and invariant queries. Tests must assert both the winning result and absence of forbidden side effects.

### 42.8 Stage B implementation acceptance checklist

Stage B may be proposed for review only after:
- Stage A schema and accounting semantics are approved and merged under separate approval.
- A fresh schema/trigger/function inventory confirms the final lock hierarchy and no hidden lock-order inversion.
- Every assignment, conversion, receipt, deposit, reconciliation, payout and fleet payout writer has an identified canonical caller.
- Legacy lock seeds and direct service-role write paths are removed or safely bridged with proof that no bypass remains.
- The transaction API is narrow, least-privilege, idempotent and audited.
- Disposable PostgreSQL concurrency tests pass with multiple real connections, including deadlock and rollback injection.
- Provider and notification adapters are mocked; no live side effects occur.
- No staging database migration, function deployment, payout or dispatch behavior is changed without separate explicit approval.

**Disposition:** Stage B remains a design specification. No SQL function, advisory-lock implementation, migration, Edge Function caller, database permission, outbox worker or runtime behavior was created or changed. The payout, fleet-transfer and dispatch-volume HOLD remains unchanged.


## 43. Stage C — assignment and cash-method writer integration matrix

**Status:** design and caller-mapping only. No Edge Function edits, SQL changes, migrations, deployments or live dispatch are authorized by this section.

### 43.1 Integration rule

Every active assignment, reassignment, route-creation and cash-method-conversion writer must use the Stage B canonical database transaction. Edge Function prechecks are advisory only; the transaction must re-read and validate mutable state after acquiring canonical locks. No direct-write fallback is permitted if the canonical operation fails or returns an unknown outcome.

### 43.2 Writer integration matrix

| Writer reviewed | Existing behavior / gap | Required integration | Essential tests |
|---|---|---|---|
| `dispatch-offers` v59 — `respond_offer` / `accept_driver_delivery_offer_with_route_proof` | Existing atomic offer acceptance and route-proof checks use dispatch lock seed `20261219`; cash exposure is not reserved under the cash/payout lock family. Audit is also written separately by caller. | Preserve current acceptance safeguards; extend transaction to canonical driver + waybill locks, reserve cash exposure, and commit booking, offer, route stops, audit and outbox together. Remove redundant non-atomic audit mutation. | Two-driver race; expired offer; cash/electronic booking; capacity, stacking and route proof; exactly one assignment/exposure. |
| `dispatch-operations` v84 — dispatcher `assign` | Service-role reads and conditional booking update are followed by separate event insert, route-stop reads/upserts and notification work. Capacity and multi-write atomicity gaps remain. | Replace mutation sequence with one canonical transaction covering eligibility, capacity, stacking, payment/custody, assignment, route stops, audit and outbox. Deliver notifications only after commit. | Competing dispatchers; final-capacity race; failure injected after each former REST step; no partial state. |
| `dispatch-routes` v29 — `create_dispatch_route` | Route/stops and booking updates are atomic, but reviewed SQL does not take the dispatch route lock, lock driver profile, validate full capacity/stacking, or reserve cash exposure. | Lock driver and all waybills in sorted order; validate every stop and driver constraint; reserve each cash exposure; commit route, stops, assignments, audit and outbox together. | Overlapping routes; route versus single assignment; mixed payment methods; duplicate stop; all-or-nothing rollback. |
| `reassign_failed_delivery_atomic` | Atomic reassignment locks old/new drivers in the dispatch lock family but does not transfer/preserve cash exposure or prove custody ended. | Lock both drivers deterministically plus waybill; require authoritative custody state; transfer exposure only where permitted; otherwise retain liability with custodian and create operations exception. | Opposing reassignment; pre/post-pickup; receipt present/missing; no duplicate ownership or exposure loss. |
| `dispatch_assign_booking_atomic` | Atomic SQL assignment exists but no active caller was found in reviewed Edge Functions; no exposure reservation. | Prove reachability and external callers. If active, route through canonical transaction; if unreachable, document ACL/call-site containment and safely retire or retain as restricted legacy. | ACL/dependency scan; full concurrency tests if retained active. |
| `customer-portal` v75 — cash payment-method conversion | Can update an accepted booking to cash through service-role REST, creating liability after assignment without reservation. | Replace direct update with atomic conversion: lock assigned driver + waybill, verify payment/provider state and authoritative price, reserve exposure and update method together. Reject captured, pending/ambiguous or unpriced cases. | Conversion racing payment capture, payout, cancellation and reassignment. |
| `paystack-payment-initialize` — method switch/restore | Payment initialization can switch/restore method around provider initialization; this can race cash conversion/payment confirmation. | Route method changes through canonical payment-state contract. Never restore cash while provider state is pending/unknown; any transition to cash reserves exposure atomically. | Timeout, definitive failure, pending, successful capture and retry. |
| `apply_paystack_payment`, `apply_payfast_payment`, webhook confirmation | Payment confirmation changes state and may create an offer; not assignment writers, but can race cash conversion and assignment eligibility. | Coordinate by same waybill lock or proven compatible order; confirm exact reference/amount/currency idempotently. Provider network calls remain outside DB transaction. | Webhook replay/order; confirmation versus conversion; refund/reversal race. |
| `dispatch-routes` progress/start/stop operations | Not a new assignment writer, but route progress can establish pickup and custody milestones. | Emit authoritative idempotent custody transitions. Never release exposure merely because booking/route status changes. | Duplicate progress; pickup/receipt/cancellation race; post-pickup failure. |

### 43.3 Transaction request and response contract

Callers provide only stable resource identifiers, operation, idempotency key, expected version/state, route-stop ordering and relevant reason/evidence references. Actor identity is derived server-side. The transaction derives amount, currency, payment status, driver eligibility and custody from locked database rows; it must not trust client-supplied amounts, timestamps, eligibility flags or assertions that pickup did not occur.

Return a stable result containing outcome code, committed booking/route/exposure identifiers, resulting state/version, correlation ID and retryability. Same idempotency key plus same request fingerprint returns the original result; a different fingerprint conflicts without mutation. Unknown outcome is not success.

### 43.4 Audit, outbox and notification boundary

Assignment, route, exposure, audit and outbox records commit atomically. No email, WhatsApp, FCM, push or provider call occurs before commit or inside the transaction. Outbox delivery is separate, bounded, idempotent and tested against controlled sinks. Provider acceptance is not equivalent to message delivery. Remove separate caller-side audit writes where they can fail after assignment or duplicate on retry.

### 43.5 Required refreshed source inventory

Before implementation, refresh deployed versions and source digests; RPC definitions/signatures/owners/search_path/EXECUTE grants; direct service-role writes to assignment/payment/route/custody fields; dynamic helper call sites; triggers/nested functions and lock behavior; external service-role clients; and cutover compatibility. The prior review covered 77 active staging Edge Functions and found no additional assignment writer in that snapshot, but does not prove absence of future deployments, external clients, dynamic writes or other projects. Re-run immediately before implementation.

### 43.6 Acceptance tests

Use disposable PostgreSQL with independent connections and mocked Edge Function/provider adapters. Prove every writer either calls the canonical transaction or is unreachable and safely retired; no direct assignment/payment-method bypass remains; cash exposure is reserved atomically; reassignment preserves post-pickup custody; multi-stop and single assignment serialize capacity; payment capture/refund cannot conflict with cash conversion; audit/outbox are atomic; injected failures leave no partial state; and no real email, WhatsApp, FCM, payment, transfer, refund or payout occurs.

### 43.7 Stop conditions and disposition

Stop if any writer or external service-role caller is unaccounted for, any legacy path remains callable during cutover, lock order differs, custody is ambiguous, or provider state is pending/unknown. Do not fall back to direct REST writes to preserve throughput.

**Disposition:** Stage C remains a design and caller matrix. No Edge Function, SQL function, permission, route, booking, payment method, exposure, notification or runtime behavior was changed. No staging dispatch or provider operation was run. Payout, fleet-transfer and dispatch-volume HOLD remains unchanged.


## 44. Stage D — cash receipt, deposit, reconciliation and payout integration matrix

### 44.1 Scope and governing invariant

Stage D carries the Stage A–C exposure and transaction contract through the cash-custody and payout lifecycle. This is a design and source-integration review only. A driver cannot receive a payout while any cash liability is positive, negative, unknown, unreconciled, malformed, unreadable, or represented by an active or custody-exception exposure. A payout is eligible only when the authoritative cash ledger is exactly zero, every relevant exposure is in a payout-safe terminal state, and those facts are revalidated under the same canonical driver/waybill lock used by assignment and cash transitions.

Existing positive-balance-only checks are insufficient: they can allow negative non-zero balances and do not account for active cash bookings before a receipt exists. A missing row or failed read must never be interpreted as zero. A pending provider result must never be interpreted as a definitive failure or permission to retry.

### 44.2 Cash receipt after pickup arrival

The record_driver_cash_receipt transition records collection after the driver reaches pickup and collects the customer's cash. The candidate implementation contract must:

- Acquire the canonical driver lock and waybill lock in the global Stage B order; lock and revalidate the booking, driver, payment method, exposure and receipt state inside the transaction.
- Require expected driver/waybill ownership, a cash payment method, an eligible custody milestone, and exactly one active exposure for that waybill. Reject a receipt if the exposure is absent, belongs to another driver, has already been closed/released, or is already receipted.
- Insert the unique receipt, corresponding immutable ledger event and exposure state transition in one transaction, with a stable idempotency key and payload fingerprint. A retry with the same key and same payload returns the original result; a conflicting payload is rejected and audited.
- Keep receipt evidence and audit provenance durable. A duplicate trigger, client retry or concurrent request must not create a second liability or receipt.
- Treat any booking status alone as insufficient proof of custody. Pre-pickup cancellation may release only after authoritative evidence that cash was not collected; after pickup or uncertain custody, retain a liability/custody exception until reviewed and resolved.

Amount semantics remain unresolved: the amount collected from the customer, driver's share, platform commission, R60 platform fee and any other deductions must be reconciled by Finance in Stage A before schema or code implementation. Do not infer a receipt amount from the fare or use the driver net amount as a substitute for customer cash collected.

### 44.3 Deposit creation and bank-credit evidence

The create_driver_cash_deposit operation records a driver's deposit submission and evidence; creating a deposit is not the same as receiving or reconciling bank funds. The transaction contract must:

- Bind the deposit to the driver, source ledger items/exposures, declared amount, currency and immutable evidence references.
- Enforce unique bank statement/credit identity where available, plus idempotency for client retries. A reference number supplied by a user alone is not proof of bank credit or uniqueness.
- Keep the exposure in deposit_pending (or an equivalent explicitly non-clear state) until independent bank-credit verification and allocation are complete.
- Support partial deposits with residual liability calculated from reconciled allocations, not by closing the whole exposure on the first deposit.
- Reject over-allocation, cross-driver allocation, duplicate allocation and allocation to an already closed or unrelated exposure. Preserve original deposit and allocation evidence for correction rather than deleting or rewriting financial history.

### 44.4 Deposit reconciliation and maker-checker controls

The reconcile_driver_cash_deposit path currently acquires a deposit-ID lock and then the driver seed-0 lock. This is not the proposed Stage B global lock order and can deadlock against flows that acquire driver/waybill locks first. Refactor the design to acquire canonical driver locks (sorted if multiple), then sorted waybill locks, then deposit and ledger rows in one documented order.

Reconciliation must be a single database transaction that revalidates bank-credit evidence, driver ownership, deposit status, all allocations and remaining exposure/ledger amounts. It must enforce maker-checker separation for manual verification or variance approval, preserve actor and evidence provenance, and be idempotent. Partial reconciliation leaves the unreconciled residual exposure open. A deposit marked submitted, uploaded or reviewed is not equivalent to confirmed bank credit.

A reversal, returned deposit or corrected bank statement must create compensating ledger/exposure events and reopen the corresponding liability where appropriate; it must not erase the original reconciliation. If bank state is ambiguous or cannot be independently verified, retain the hold.

### 44.5 Reconciled-cash payout enqueue and downstream worker

The enqueue_reconciled_cash_delivery_payouts operation and its trigger/worker chain are downstream scheduling mechanisms, not authority to pay. Enqueue must be transactional with the reconciliation event or use a durable transactional outbox; enforce a unique idempotency key per eligible waybill/beneficiary and tolerate duplicate trigger delivery. Queue insertion must not itself clear cash exposure or mark a payout successful.

Before a payout claim, the worker must re-read authoritative ledger and exposure state under the canonical lock. A reconciled deposit for one portion of a driver's cash liability must not release unrelated or residual exposures. Queue state, notification delivery, or successful enqueue must never be treated as proof of bank settlement.

### 44.6 Automatic delivery-payout claim

The active driver-delivery-payout-worker v9 calls claim_driver_delivery_payout_batch. The inspected claim path takes the cash/payout seed-0 lock and checks positive cash ledger balances, but it does not inspect a durable active-cash-exposure relation (none existed in the inspected schema). This is insufficient to protect bookings accepted for cash before receipt, pending deposits, custody exceptions or negative non-zero balances.

The replacement claim contract must, within one transaction and under the canonical lock:

- Reject any cash ledger result other than an authoritative exact zero. Positive, negative, NULL, missing, malformed, duplicate/ambiguous, timed-out or unreadable results all fail closed.
- Reject any active exposure, pending/partial deposit, unresolved custody exception, unreconciled receipt, reversal or open variance.
- Revalidate eligible earnings, beneficiary, driver status, prior queue/claim state and idempotency before reserving a single payout claim.
- Atomically reserve the payout batch/waybills and write the audit/outbox record before returning a claim token. Competing workers must serialize and receive the same idempotent claim or a definitive no-op, never two independent claims.

The worker must not call Paystack while holding a database transaction or advisory lock. After commit, it may invoke the provider through a durable state machine. Provider acceptance followed by timeout or local persistence failure is an unknown outcome: query the same provider reference and reconcile before any retry. Do not generate a new transfer reference merely because the first response was lost.

### 44.7 Manual driver payout request, approval and Paystack transfer

The active driver-payouts v41 flow includes request_driver_payout, request_driver_payout_secure and review_driver_payout; the SQL cash guard reviewed so far is attached to driver_payout_requests and blocks positive cash balances only. This leaves two design gaps: negative non-zero balances may pass, and a request-time check can become stale before approval or claim.

The same canonical exposure/ledger gate must run at request, approval and final claim, each revalidating under the common lock. The guard must require exact zero and no active exposure, not merely "not positive". The request and approval transaction must bind payout amount, beneficiary, currency, idempotency key and actor; approval must not override a cash/custody hold. Any maker-checker requirement must prevent the requester from approving their own request.

The active paystack-driver-payout v27 operates on driver_payout_requests. Its exact deployed source is archived in PR #165. The PR #152 candidate is not identical to deployed v27 and is not deployed. Likewise, the deployed automatic worker v9 still uses the generic /bank/resolve path, whereas the PR #152 candidate uses /bank/validate; this remains a source-parity and bank-validation gap, not a completed remediation. No candidate PR or static CI result changes deployed behavior.

For both automatic and manual payout paths, persist the provider reference and request fingerprint before or atomically with durable initiation state; reconcile provider status by that same reference after timeout; verify amount, currency, beneficiary and final status; and make duplicate webhook/worker delivery idempotent. Provider network calls remain outside database transactions. A provider success with failed local persistence must enter recovery, not a second transfer.

### 44.8 Legacy payout RPC reachability and containment

The reserve_paystack_driver_payout RPC writes to driver_payouts, whereas the reviewed manual flow uses driver_payout_requests. The RPC was inspected as service_role/postgres-only and no callsite was found in the reviewed active Edge Functions. That does not prove it is unreachable from every external service-role client, older deployment, scheduled task or unreviewed branch. It is therefore not a confirmed live bypass, but remains a reachability/containment item.

Before any payout release, enumerate all callers and grants across the active project, deployed Edge Functions, cron/jobs, external service-role integrations and repository branches. If no supported caller exists, retire or safely contain the legacy path through an approved change; if a caller exists, route it through the canonical exposure and exact-zero claim contract. Do not assume the guard trigger on driver_payout_requests also protects writes to driver_payouts.

The paystack-payouts v26 function currently returns HTTP 410 for new legacy direct payout/weekly-batch transfer requests and provides history behavior only. Preserve that containment; do not re-enable the old route as a fallback.

### 44.9 Fleet payouts and beneficiary overlap

The inspected fleet_payout_transfers relation has uniqueness for waybill/beneficiary but no equivalent cash-liability guard or canonical claim marker. Fleet payout source/entrypoint inventory must be refreshed before implementation because a fleet transfer may benefit the same driver who is holding customer cash, even if represented under a fleet/company beneficiary.

Every fleet payout path must establish whether the economic beneficiary is the driver, fleet operator or company, and whether payment settles driver earnings or another obligation. If it pays or advances value to a driver with cash-handling exposure, it must use the same exact-zero and no-active-exposure gate under the canonical driver lock. A fleet/company label must not become a way to bypass a driver cash hold. Distinct corporate obligations may be handled separately only with documented accounting ownership and an independently reviewed control.

Require a durable claim/idempotency marker, provider reference, timeout recovery and duplicate-transfer protection equivalent to individual payouts. Absence of an existing guard is a gap, not evidence that fleet payouts are safe.

### 44.10 Offline acceptance and failure-injection tests

Before implementation is accepted, use disposable PostgreSQL with independent connections and mocked provider/persistence adapters. Do not use live Supabase, Paystack, bank APIs or real recipients. At minimum prove:

1. Receipt retry with same idempotency key and same payload returns one receipt; conflicting payload is rejected.
2. Two concurrent receipt attempts for one waybill produce one receipt and one ledger event.
3. Deposit submission alone does not clear exposure; independently verified full deposit does.
4. Partial deposit leaves exact residual exposure open; multiple valid allocations reconcile only their own source items.
5. Duplicate bank statement identity, cross-driver allocation, over-allocation and duplicate reconciliation are rejected.
6. Reconciliation racing with receipt, payout claim or deposit reversal serializes under the documented lock order.
7. Exact-zero ledger plus no active exposure is eligible; positive, negative, NULL, missing, malformed and unreadable ledger states all block.
8. Active assigned cash booking with no receipt blocks; pre-pickup release requires authoritative no-custody proof; post-pickup failure retains custody exposure.
9. Automatic and manual payout claims racing for the same driver/waybill cannot create two transfers.
10. Provider accepted-then-timeout, accepted-then-local-persistence-failure and verification-unavailable cases recover using the same reference before retry.
11. Duplicate trigger, worker delivery and webhook replay/order do not duplicate a payout or erase a reversal.
12. A fleet payout to a driver with active cash exposure is blocked; an unrelated corporate payment is only allowed after documented classification and separate control.
13. A legacy RPC call is either proven unreachable/retired or demonstrably subject to the same canonical guard.
14. Failure at every transaction boundary leaves no partial receipt, allocation, claim, audit or outbox state.

The existing in-memory recovery harness is useful for state-machine tests but is not evidence of PostgreSQL advisory-lock behavior, row-lock ordering, transaction rollback or production ACLs. Those require independent PostgreSQL sessions and catalog/permission assertions.

### 44.11 Stage D acceptance gates and disposition

Stage D is complete only when the full cash and payout writer/caller inventory is refreshed; all receipt, deposit, reconciliation, automatic, manual, legacy and fleet paths share the canonical lock/exposure contract; exact-zero and no-active-exposure checks occur at every request/approval/claim boundary; all unknown provider states recover by the same reference; duplicate operations are idempotent; maker-checker and accounting semantics are signed off; and independent PostgreSQL concurrency/failure tests pass.

Stop if any caller is unknown, any path uses positive-only balance checks, any negative/non-zero/unknown balance can pass, any active exposure is ignored, any deposit is treated as cleared before bank verification, any fleet or legacy route can bypass the gate, lock ordering is inconsistent, or provider state is ambiguous. Keep payout and fleet-transfer operations on HOLD.

**Disposition:** Section 44 is a design and integration matrix only. No SQL, migration, table, index, trigger, permission, Edge Function, payout worker, fleet transfer, provider call, bank verification, cash receipt, deposit, reconciliation, notification or runtime behavior was changed or executed. No APK build or release was run. All payout, fleet-transfer and dispatch-volume HOLD gates remain in force.


## 45. Stage E — read-only cash-exposure backfill inventory

### 45.1 Scope, source and safety

A read-only aggregate inventory was run against the active SwiftHaul staging Supabase project on 2026-12-29. Queries were limited to public-schema metadata and aggregate counts/sums/groupings for bookings, cash receipts, cash clearing ledger, cash deposits, payout queue/requests/records, legacy driver payouts and fleet transfers. No customer, driver, bank-account, address, phone, signature, identity or payment credential values were selected. No rows were inserted, updated, deleted, locked for mutation, or exported. Production was not queried.

This is a point-in-time staging snapshot, not a historical audit of every external bank statement, provider dashboard, prior database backup, deleted row, or external service-role client. It does not authorize or perform a backfill.

### 45.2 Current aggregate snapshot

The inspected public-schema inventory returned the following aggregate counts:

| Area | Rows | Aggregate result |
|---|---:|---|
| customer_bookings | 5 | 1 delivered card/Paystack; 1 in-transit card/Paystack; 1 assigned dispatch with null payment_source; 2 pending dispatch with null payment_source |
| Cash-method bookings | 0 | No rows with payment_method = cash |
| driver_cash_receipts | 0 | R0.00 recorded; no receipt waybills |
| driver_cash_clearing_ledger | 0 | R0.00 net; no event types |
| driver_cash_deposits | 0 | R0.00 recorded; no deposit statuses |
| driver_delivery_payout_queue | 0 | No queued delivery payouts |
| driver_payout_requests | 0 | No manual payout requests |
| paystack_driver_payout_records | 0 | No provider payout records |
| driver_payouts (legacy) | 0 | No legacy payout rows |
| fleet_payout_transfers | 0 | No fleet transfer rows |

The five booking rows are all represented by either card/Paystack or dispatch with a null payment_source. The aggregate does not establish that dispatch means cash; it must not be reclassified as cash without source-contract evidence. In particular, do not infer cash collection, driver cash liability or a receipt from the dispatch payment label alone.

The inspected public schema has no driver_cash_exposures relation. The read-only duplicate checks found zero duplicate receipt waybills, zero duplicate cash-ledger event keys and zero duplicate non-null deposit bank-statement references. These zero counts describe only the currently present rows; they do not prove the future constraints or external statement identities are complete.

### 45.3 Backfill disposition

There are no current cash-method booking rows, cash receipts, cash-ledger events, cash deposits or payout rows in this staging snapshot to backfill into a new exposure relation. Therefore the immediate candidate backfill set from the inspected tables is empty. Do not create placeholder exposure rows for the five non-cash/dispatch-labelled bookings, and do not treat an empty cash ledger as proof that every future payout is safe.

The two dispatch-labelled bookings in pending/assigned states remain a classification question until the payment-method source contract and any legacy UI aliases are confirmed. Their null payment_source is not sufficient evidence to classify them as cash or non-cash. Resolve the source semantics before a future backfill script is designed.

### 45.4 Required pre-backfill reconciliation sources

Before any future backfill is approved, reconcile all of the following in a repeatable, read-only dry run:

- Every active and historical cash booking and its payment-method change history, including bookings changed from card/dispatch to cash or restored after a pending provider result.
- Driver cash receipts, unique waybill linkage, receipt evidence metadata and the exact customer-collected amount semantics.
- Every cash-clearing ledger event, event key, reversal, adjustment, deposit allocation and residual balance.
- Deposit submissions against independently verified bank-statement credits, including partial deposits, duplicate references, reversals and unallocated credits.
- Booking pickup/custody milestones and failed/cancelled transitions, so post-pickup or ambiguous custody is not released as pre-pickup cancellation.
- Delivery payout queue, payout requests, provider payout records, legacy driver_payouts and fleet payout transfers, including unknown/pending provider states and beneficiary overlap.
- Deployed Edge Functions, database triggers, scheduled jobs and external service-role clients that can create or mutate any of those records.

The dry-run output must classify each waybill as exactly one of: no cash obligation; active reserved exposure; cash received; deposit pending/partial; reconciled; released with verified pre-pickup no-custody proof; custody exception; or unresolved/manual review. It must include reason codes and source references without exporting sensitive personal or bank data. Conflicting sources, missing evidence, unknown provider status or amount-semantic ambiguity must be quarantined for human review, never auto-zeroed.

### 45.5 Backfill controls and validation gates

A future implementation must be idempotent and resumable, keyed by immutable waybill/source event identity, with source fingerprint, migration batch ID, row version and audit provenance. It must preserve original receipt, ledger, deposit, provider and booking records; corrections must be compensating events, not destructive rewrites. Backfill must run first in dry-run mode, produce per-class counts and exception samples with sensitive values redacted, and receive Finance/Operations signoff before any write-mode execution.

Acceptance requires: source inventory completeness; exact reconciliation of receipt/ledger/deposit amounts; one active exposure for every unresolved cash obligation and none for verified non-cash bookings; no duplicate waybill/source event; residual liability retained after partial deposits; provider unknown states held; all custody exceptions held; zero unexplained variance; independent review of sample cases; and repeatable dry-run output. Only then may a separately reviewed migration/backfill PR be prepared. Any actual schema change or write-mode backfill requires explicit user approval and its own release gate.

### 45.6 Limitations and disposition

The snapshot is limited to the active staging public schema and current rows. It does not establish production state, prove that external bank credits are absent, prove that dispatch-labelled bookings are cash or non-cash, or certify payout safety. Empty payout and cash tables are not a substitute for the Stage D exact-zero plus no-active-exposure invariant; the exposure relation does not yet exist.

**Disposition:** Stage E read-only inventory found no current cash rows to backfill in the inspected staging tables. No exposure table, SQL, migration, index, trigger, policy, grant, backfill script, data change or runtime behavior was created or changed. No payout, deposit, reconciliation, provider, notification, dispatch, APK build or release action was run. Payout, fleet-transfer and dispatch-volume HOLD gates remain in force.


## 46. Stage F — isolated PostgreSQL concurrency and failure-test specification

### 46.1 Purpose and boundary

Stage F defines the evidence required to prove the future cash-exposure transaction contract against PostgreSQL itself. The existing provider-independent in-memory recovery harness (PR #166) is useful for payout state-machine and retry behavior, but cannot prove transaction isolation, advisory-lock compatibility, row-lock ordering, trigger effects, rollback, uniqueness constraints, RLS or grants. Those require a disposable PostgreSQL instance with independent database connections.

This section is a test specification only. No database container was started, no schema or migration was applied, no test credentials were created, and no live Supabase or provider endpoint was contacted. A future implementation must use a dedicated ephemeral database created from reviewed migrations and deterministic fixtures. It must not copy production or staging customer/driver records, secrets, bank details, provider tokens or personal information.

### 46.2 Required test layers

Run four separately reported layers; a pass in one layer cannot substitute for another:

1. **Pure state-machine tests:** retain the existing fake provider and persistence adapters for accepted/timeout/recovery, idempotency, duplicate delivery and invalid provider responses.
2. **PostgreSQL function tests:** execute the candidate SQL functions and triggers against disposable schema, with assertions on persisted rows, audit and outbox state.
3. **Independent-session concurrency tests:** use two or more real PostgreSQL connections coordinated by explicit barriers, not sequential simulations or a single transaction. Capture SQLSTATE, lock waits/timeouts, final rows and transaction outcomes.
4. **Privilege and integration tests:** inspect effective roles, grants, RLS policies and service-role-only entrypoints; call candidate Edge Function adapters with mocked database/provider boundaries and controlled notification sinks.

Record PostgreSQL version, migration commit, schema fingerprint, test command, test seed, isolation level, lock timeout, number of independent sessions and complete pass/fail totals. Do not claim a PostgreSQL concurrency pass from unit tests, mocked locks or static source assertions.

### 46.3 Disposable fixture model

Use synthetic identifiers and amounts only. The fixture set must include:

- Two synthetic drivers with different immutable IDs; one driver with two independent active waybills; and two drivers competing for the same waybill.
- Cash and non-cash bookings in pending, assigned, accepted, pickup-arrived, picked-up, in-transit, delivered, failed and cancelled states.
- Exposure states reserved, cash_received, deposit_pending, custody_exception, reconciled, released_pre_pickup and closed_authorized_variance.
- Positive, negative, zero, NULL, missing, malformed and deliberately unreadable ledger cases, represented through valid schema fixtures or controlled database faults rather than corrupting production-like data.
- Full, partial, duplicate, over-allocated, reversed and unverified deposit fixtures.
- Payout requests and queue rows in pending, claimed, initiating, unknown, succeeded, failed and reversed states.
- Mock provider responses for definitive rejection, accepted, accepted-but-timeout, lookup-unavailable, mismatched amount/beneficiary, delayed success, reversal and duplicate webhook.
- Audit and outbox fixtures that can be asserted for atomicity and duplicate suppression.

Fixtures must be reset between test cases. Use fixed synthetic values, deterministic clocks and provider response scripts. No real phone numbers, emails, bank accounts, user IDs, tokens or Paystack references.

### 46.4 Canonical lock-order tests

Before testing business outcomes, encode the agreed Stage B lock hierarchy as a single test helper and assert every candidate writer follows it: sorted immutable driver advisory locks; sorted waybill locks; booking/offer/route rows in a fixed table and primary-key order; then deposit, ledger, payout-claim, audit and outbox rows. The exact advisory-lock namespace and key derivation must be documented in the implementation PR and shared by every writer. Do not mix the existing dispatch seed 20261219 and cash/payout seed 0 as separate authorities.

Required lock tests:

- Two transactions acquire the same driver and waybill in reversed input order; both complete without deadlock and produce one valid state transition.
- Two transactions acquire two drivers for a reassignment in opposite input order; sorted locking prevents a cycle.
- Receipt, deposit reconciliation, cash conversion, dispatch acceptance, reassignment and payout claim each use the same canonical hierarchy.
- A deliberately inverted lock-order test demonstrates the test harness detects a deadlock/lock-timeout; this is a harness self-check, not an acceptable product behavior.
- Lock timeout or serialization failure rolls back every write and is safely retryable with the same idempotency key.
- No network/provider call occurs while a database transaction or advisory lock is held.

Test both the configured production isolation level and any stronger isolation required by the design. Do not assume that advisory locks alone protect against code paths that fail to take them; assert the actual lock call and final state for every writer.

### 46.5 Independent-session race matrix

Each race must use separate database connections and a barrier so both transactions reach the intended contested boundary before either proceeds. Verify both return values and the final persisted state.

| Race | Required invariant |
|---|---|
| Two drivers accept the same offer/waybill | One owner and one accepted offer only |
| One driver accepts two capacity-conflicting bookings | Capacity never exceeded |
| Offer acceptance vs dispatcher assignment | One assignment path wins; no duplicate route stops or audit/outbox events |
| Single booking assignment vs multi-stop route creation | One consistent owner and route membership |
| Failed-delivery reassignment vs payout claim | Custody/exposure and earnings cannot be transferred or paid twice |
| Cash payment-method conversion vs payment initialization/restore | No unreserved cash booking; unknown provider state cannot silently restore cash |
| Cash conversion vs dispatch acceptance | Booking and exposure commit together or both roll back |
| Receipt vs duplicate receipt | One receipt and one ledger event |
| Receipt vs pre-pickup cancellation | Exactly one authoritative transition; no false release after cash collection |
| Deposit reconciliation vs receipt/reversal | No lost update; allocations and residual liability remain exact |
| Partial deposit vs payout claim | Residual exposure blocks payout |
| Two automatic workers claim same driver/waybill | One durable claim and one provider initiation |
| Manual approval vs automatic claim | One claim authority; no duplicate transfer |
| Fleet payout vs driver cash exposure | Driver-benefiting transfer cannot bypass cash hold |
| Refund/reversal vs payout claim | Refunded/reversed amount is not paid |
| Duplicate trigger/outbox delivery/webhook | Idempotent result; no duplicate receipt, allocation or transfer |

For each race, assert exactly which transaction committed, which was rejected/retried, and why. A test that merely observes “no duplicate rows” without checking exposure, booking owner, ledger, payout claim, audit and outbox is incomplete.

### 46.6 Exact-zero and cash-exposure gate matrix

The payout gate must be tested as a single authoritative decision under the canonical lock. Expected outcomes:

- Ledger exactly zero and no active exposure, unresolved deposit, custody exception, reversal or variance: eligible for further payout checks.
- Positive or negative non-zero ledger: blocked.
- NULL, missing row, malformed amount, duplicate/ambiguous aggregate, query error, timeout or unreadable source: blocked.
- Any reserved, cash_received, deposit_pending, partial, custody_exception or otherwise active exposure: blocked.
- Fully reconciled deposit with all source allocations verified and residual liability exactly zero: cash gate may pass, subject to other payout eligibility.
- Pre-pickup release: gate may pass only with authoritative no-custody evidence and an audited terminal release.
- Post-pickup cancellation/failure or uncertain custody: blocked until explicit reviewed resolution.
- A zero aggregate produced by offsetting positive and negative unresolved items is not enough; every source item and exposure must be reconciled, with no open exception.

Exercise the gate at payout request, approval, automatic claim, manual claim and fleet-beneficiary classification. Prove that a previously eligible result cannot be reused after a concurrent booking, receipt, deposit reversal, refund or exposure transfer changes the underlying state.

### 46.7 Transaction rollback and outbox atomicity

Inject a failure after each candidate write boundary: exposure reservation, booking assignment, route-stop creation, receipt insertion, ledger insertion, deposit allocation, exposure transition, payout claim, audit event and outbox insert. The transaction must leave either the complete intended state or no partial state. If audit/outbox is committed in a separate system, prove the durable outbox record exists in the same database transaction as the state transition and that delivery is independently retryable.

Test duplicate outbox delivery and worker restarts. A failed notification sink must not roll back a valid booking or financial state, and a notification retry must not repeat a financial transition. No real email, WhatsApp, push notification or customer/driver message may be emitted; use a controlled sink that records only synthetic payloads.

### 46.8 Provider boundary and unknown-outcome tests

The provider adapter must be a fake implementation in every automated test. It should record requests and return scripted results without network access. Test:

- Definitive rejection before acceptance: persist a safe failed state and allow a controlled retry only under the same idempotency policy.
- Provider accepted, response lost: state becomes unknown; lookup the same provider reference before any retry.
- Provider accepted, local database persistence fails: recovery discovers the same transfer and repairs local state without a second transfer.
- Provider lookup unavailable: keep payout on hold; do not issue a new reference.
- Provider reports success with amount, currency or beneficiary mismatch: quarantine for review; do not mark paid.
- Duplicate or out-of-order webhooks: deduplicate by provider event identity and monotonic state transition rules.
- Reversal after success: append compensating state and restore the relevant liability/hold where applicable; do not erase original transfer evidence.

Assert that each logical payout has at most one provider initiation reference and one successful transfer. A provider mock pass does not certify bank validation or live Paystack behavior.

### 46.9 Security, ACL and data-isolation checks

For every security-definer function and service-role Edge Function entrypoint, assert the intended owner, search_path, EXECUTE grants and caller identity. Verify anon/authenticated cannot call service-role-only assignment, cash, reconciliation or payout claim functions. Confirm RLS policies do not expose another driver's receipts, deposits, exposures, ledger or payout state. Check that service-role REST code is not used to bypass the canonical database transaction.

Run tests using least-privilege roles as well as the privileged integration role. Ensure no test logs or artifacts contain secrets or personal data. Confirm the test harness cannot reach live Supabase, Paystack, bank endpoints, FCM, Resend or WhatsApp: use blocked egress or an allowlist limited to the disposable database and local controlled sinks.

### 46.10 Evidence pack and release gate

The Stage F evidence pack must include:

- Migration and function commit hashes plus schema fingerprint.
- A map of every writer and its canonical lock helper.
- Test inventory with independent connection count and barrier methodology.
- Full test totals, failed cases, SQLSTATEs and lock-timeout/deadlock diagnostics.
- Before/after row-count and invariant assertions for booking, route, exposure, receipt, ledger, deposit, payout claim, audit and outbox.
- ACL/RLS/grant assertions and least-privilege results.
- Mock-provider request counts proving no duplicate initiation.
- A statement confirming network egress was blocked or restricted to the disposable environment.
- Independent review by engineering and Finance for amount semantics, plus Operations review for custody and cancellation rules.

Acceptance requires all mandatory races and failure injections to pass repeatedly from a clean database, no unexplained deadlocks, no duplicate financial transitions, no bypassing writer, no unhandled unknown provider state and no sensitive data in fixtures or logs. Flaky tests are failures until understood and corrected. A single successful run is not sufficient for concurrency-sensitive cases; repeat race suites under varied scheduling and record deterministic seeds.

### 46.11 Disposition

Stage F remains a specification until a separately approved implementation PR introduces the canonical schema/functions and a disposable PostgreSQL harness. The current in-memory recovery harness remains supplemental evidence only. No live or staging database mutation, migration, Edge Function deployment, payout, deposit, reconciliation, provider call, customer/driver communication, dispatch, APK build or release was performed for this section.

**Release disposition:** payout, fleet-transfer and dispatch-volume expansion remain HOLD until Stages A–F have implementation evidence, accounting/operations signoff and explicit release approval.


## 47. Stage G — current deployed source-level implementation gap review

### 47.1 Snapshot scope and refreshed deployed versions

A read-only review was performed against the active staging Supabase project on 2026-12-29. It inspected the current active Edge Function inventory, selected PostgreSQL function definitions, function execution grants and enabled triggers. No function was invoked, no provider request was made, and no database object or row was changed.

The currently listed relevant active Edge Function versions are:

| Edge Function | Current active version | Earlier review version |
|---|---:|---:|
| driver-cash-operations | 20 | 19 |
| driver-delivery-payout-worker | 10 | 9 |
| paystack-driver-payout | 28 | 27 |
| driver-payouts | 42 | 41 |
| paystack-payouts | 27 | 26 |
| customer-portal | 76 | 75 |
| paystack-payment-initialize | 33 | 33 |
| paystack-webhook | 43 | 43 |
| dispatch-offers | 60 | 59 |
| dispatch-operations | 85 | 84 |
| dispatch-routes | 30 | 29 |

The deployed source digests for driver-delivery-payout-worker v10 and paystack-driver-payout v28 match the exact source digests archived in PR #165 for the previously inspected v9 and v27 snapshots respectively. The version increments do not represent a source-content change for those two functions. This is a digest match, not a general assumption that other version increments are no-ops. The other listed functions require their own current-source comparison before any candidate is described as parity-complete.

### 47.2 Confirmed cash receipt implementation

The active record_driver_cash_receipt SQL function is security-definer, owned by postgres, and has an empty search_path. It takes a driver advisory transaction lock using hash seed 0, then a waybill advisory lock using seed 0, locks the booking row, verifies the authenticated driver owns the booking, requires payment_method='cash', status='accepted', and arrived_pickup_at to be set, and requires a positive amount equal to customer_total_cents (falling back to rounded price * 100). It inserts a receipt and cash_received_from_customer ledger event, then marks the booking paid with payment_source='cash'.

This confirms useful protections: assigned-driver ownership, pickup-arrival gate, exact booking-total match, signature-object ownership, and a database uniqueness constraint on receipt waybill (as previously inventoried). It does not implement the Stage A–C exposure relation, a canonical lock namespace shared with dispatch, or a client-supplied stable idempotency key/payload fingerprint. The receipt reference is generated server-side; a retry after an ambiguous client response needs a defined way to recover the existing receipt instead of treating the unique-waybill conflict as an unexplained failure. The driver/waybill lock pair also needs to be reconciled with the final global lock order rather than considered canonical by itself.

### 47.3 Confirmed deposit submission and reconciliation implementation

The active create_driver_cash_deposit SQL function is security-definer, owned by postgres, empty search_path. It takes the driver seed-0 advisory lock, permits eft or participating_store, rejects another deposit in awaiting_deposit or proof_submitted, sums the driver's cash ledger, rejects a requested deposit larger than that balance, and creates a deposit instruction with a generated reference. submit_driver_cash_deposit_proof verifies the authenticated driver's ownership of a storage object and changes the instruction to proof_submitted.

These are submission/evidence controls, not independent confirmation of bank credit. The deposit creation path does not bind an independently verified bank-statement credit identity, and the proof-submission path does not reconcile ledger liability. No active cash-exposure rows exist in the inspected schema.

The active reconcile_driver_cash_deposit function requires an active admin and a deposit in proof_submitted. It first locks the deposit ID using seed 0, then locks the driver using seed 0, checks that the submitted deposit amount does not exceed the current ledger balance, marks the deposit reconciled with a supplied bank statement reference, and inserts a negative cash_deposit_reconciled ledger event. Partial deposits are therefore possible, with residual ledger liability remaining. However, the supplied statement reference is not itself proof of an independently verified bank credit. The current lock order (deposit, then driver) differs from the Stage B proposed driver, waybill, then deposit/ledger order. Maker-checker separation, unique external bank-credit identity, allocation-level provenance, and compensating reversal workflow remain unproven or absent from the inspected function.

### 47.4 Reconciliation trigger and automatic queue behavior

An enabled trigger enqueue_cash_delivery_payouts_after_reconciliation runs after insertion of a cash_deposit_reconciled ledger event. Its function takes the driver seed-0 advisory lock, sums the cash ledger with coalesce(sum(...),0), and returns without enqueueing if the aggregate is not exactly zero. At exact zero it selects delivered, paid, non-refunded cash bookings with verified recipient PIN and positive earning-ledger entries, then inserts queue rows with ON CONFLICT (waybill) DO NOTHING.

This is a useful exact-zero check at the enqueue boundary and idempotency on waybill. It still lacks the proposed exposure check, does not establish that every source item has been reconciled rather than offset by unrelated entries, and uses a trigger as a scheduling side effect rather than a fully specified durable outbox contract. The queue trigger subsequently invokes the payout worker; that provider path must independently revalidate under the canonical lock.

### 47.5 Confirmed automatic payout claim gap

The current claim_driver_delivery_payout_batch function is security-definer, owned by postgres, empty search_path, and takes the driver seed-0 advisory transaction lock. It verifies queue ownership/status, active driver account, approved profile, valid approved PrDP, bank details and eligible delivered bookings. Its cash gate calculates coalesce(sum(amount_cents),0) from the cash clearing ledger and blocks only when the result is greater than zero.

Therefore a negative non-zero balance passes this specific cash gate. A missing ledger row is converted to zero, and no active exposure table is checked. A pending or partial deposit is represented only indirectly through ledger balance; an accepted cash booking with no receipt has no ledger liability to detect. The exact deployed worker source digest matches the archived worker snapshot, so PR #152's different candidate source does not remediate this deployed claim path. This remains a confirmed HOLD blocker.

### 47.6 Confirmed manual payout request and approval gaps

Both request_driver_payout and request_driver_payout_secure take the driver seed-0 advisory lock, verify active/approved driver state, prevent an existing pending/approved request, calculate available earnings and create a payout request plus earnings reservation. Neither function checks the cash ledger or a cash-exposure relation in its own body. The enabled guard_driver_payout_cash_liability trigger on driver_payout_requests takes the same seed-0 driver lock and blocks only when v_outstanding > 0. A negative non-zero cash balance is not blocked by that condition; a missing ledger row becomes zero through coalesce.

The trigger is attached to driver_payout_requests only. It does not protect writes to driver_payouts or fleet_payout_transfers. The current review_driver_payout function locks the payout request row and changes it to approved/rejected/paid; the trigger runs on the request table update, but its cash test remains positive-only and there is no active exposure check. The review function does not itself acquire the common canonical driver lock before the request-row lock, so the final global lock order needs to be applied consistently across review, request, cash receipt and deposit reconciliation.

The reserve_paystack_driver_payout function remains present, security-definer, owned by postgres, and configured with search_path=public. It takes the driver seed-0 lock, checks earnings and inserts into legacy driver_payouts plus an earnings reservation. It does not check cash liability or active exposure. Prior source review found no callsite in the reviewed active Edge Functions and its EXECUTE grant is restricted to service_role/postgres (anon/authenticated cannot execute). It is not proven to be a reachable live bypass, but its external service-role reachability and retirement/containment still require verification. The search_path=public on security-definer routines should also be reviewed for safe object resolution and schema CREATE privileges in the dedicated security pass.

### 47.7 Current execution grants and enabled trigger coverage

The inspected function grants show anon cannot execute the selected cash, payout or dispatch acceptance RPCs. Authenticated can execute the driver-facing cash receipt, cash deposit creation, deposit proof submission and deposit reconciliation functions; authenticated cannot execute the selected payout claim, payout request, secure payout request, payout review, legacy payout reservation or dispatch offer acceptance RPCs. Service_role has EXECUTE on all selected functions.

The enabled payout cash guard trigger is on driver_payout_requests only. The reconciliation enqueue trigger is on driver_cash_clearing_ledger for cash_deposit_reconciled; the payout worker hook and admin event trigger are on driver_delivery_payout_queue. No equivalent cash guard trigger was found on driver_payouts or fleet_payout_transfers. This does not alone prove a bypass, but confirms those tables need explicit writer and beneficiary inventory and must not be assumed protected by the request-table trigger.

### 47.8 Source-to-requirement disposition

| Stage F requirement | Current source evidence | Gap/disposition |
|---|---|---|
| Shared canonical driver/waybill lock | Dispatch acceptance uses the dispatch lock namespace; cash receipt/deposit/payout use seed 0; reconciliation locks deposit before driver | Not implemented as one shared lock contract |
| Active cash exposure reservation | No driver_cash_exposures table exists; receipt creates liability only after pickup collection | Pre-receipt active cash bookings are not represented in payout gate |
| Cash receipt idempotency | Unique waybill/receipt and server-generated receipt reference; no caller idempotency fingerprint | Duplicate retry recovery contract missing |
| Deposit evidence | Driver-owned proof object and admin-supplied bank reference | Proof upload does not independently verify bank credit |
| Partial deposit | Ledger debit permits partial amount; residual balance remains | Useful behavior; no allocation-level exposure lineage or verified-credit uniqueness |
| Reconciliation locking | Deposit lock then driver seed-0 lock | Does not follow proposed global lock order |
| Enqueue exact zero | Trigger blocks when ledger aggregate is not exactly zero | Useful control; no exposure or per-source-item reconciliation gate |
| Automatic payout exact zero | Worker claim blocks only balance > 0; coalesces missing ledger to zero | Confirmed blocker: negative/missing state can pass |
| Manual payout exact zero | Request-table trigger blocks only balance > 0; coalesces missing ledger to zero | Confirmed blocker: negative/missing state can pass |
| Manual payout exposure gate | No exposure relation/check in request, secure request or review definitions | Not implemented |
| Legacy payout protection | Legacy RPC writes driver_payouts, no cash guard trigger; service_role-only and no reviewed active callsite | Reachability/containment unresolved; do not call it a proven live bypass |
| Fleet payout protection | No equivalent guard confirmed on fleet transfer table | Current fleet writer inventory required; HOLD |
| Independent PostgreSQL concurrency proof | Existing harness is in-memory; no disposable PostgreSQL race evidence attached to these live definitions | Not yet tested |
| Provider timeout recovery | Candidate harness covers mocked recovery scenarios; deployed source parity differs for the automatic worker | Not certified in deployed runtime |

### 47.9 Required implementation sequence after this review

1. Freeze Finance amount semantics and the distinction between customer cash collected, driver earnings, platform commission and platform fee.
2. Design and separately approve the additive exposure schema and audited read-only backfill; current staging snapshot has no cash rows to backfill, but dispatch-labelled bookings remain unclassified until source semantics are confirmed.
3. Implement one canonical lock helper and transaction contract; migrate cash receipt, deposit reconciliation, dispatch assignment/acceptance, cash-method conversion, reassignment and every payout claim to it.
4. Add exact-zero plus no-active-exposure enforcement to automatic, manual, legacy and fleet paths. Fail closed on missing, NULL, negative, malformed or unreadable state.
5. Make bank-credit verification and partial allocation independently auditable; retain residual exposure and reversals.
6. Build the disposable PostgreSQL harness and pass all Stage F races with independent sessions and least-privilege roles.
7. Compare each updated Edge Function version's full source against the candidate branch, then use mocked provider/notification sinks only. No candidate source is deployed by this review.
8. Require Engineering, Finance and Operations signoff plus explicit user approval before any schema write, migration, deployment, payout, dispatch expansion or APK release.

### 47.10 Disposition

The current deployed SQL definitions confirm that cash receipt, deposit submission, reconciliation, enqueue, payout request, payout review and automatic claim are separate paths with different lock behavior and incomplete shared exposure protection. The most direct confirmed payout blockers are the positive-only cash gates in automatic claim and manual request-table guard, missing-ledger-as-zero behavior, absent exposure checks, and the unprotected legacy/fleet tables pending reachability and writer review.

This section is a read-only source review. No function was called, no RPC was executed, no trigger fired by a test, no row was changed, and no SQL, migration, permission, Edge Function or provider configuration was modified. No payment, deposit, reconciliation, dispatch, notification, APK build or release action was run.

**Disposition:** automatic driver payouts, manual driver payouts, legacy payouts, fleet transfers and dispatch-volume expansion remain HOLD pending the Stage A–F implementation and independent evidence gates.


## 48. Stage H — cross-service cash, dispatch and payout writer map

### 48.1 Scope and method

This map connects the active staging Edge Function entrypoints retrieved on 2026-12-29 with the live PostgreSQL function and trigger inventory. It is a source-level call graph, not a runtime trace. The current Edge Function versions below were retrieved from Supabase, and the relevant source files were read without invoking their HTTP handlers. The map includes the principal identified writers and their database transaction boundaries. It does not prove the absence of external service-role clients, scheduled jobs outside the inspected project, dynamically constructed REST writes, or other projects using the same database.

### 48.2 Cash selection and receipt writers

| Entry point | Write path | Transaction/lock behavior | Stage H assessment |
|---|---|---|---|
| Customer Portal v76 — select_cash | Reads payment_transactions, then directly updates customer_bookings.payment_method/payment_source to cash | Separate REST read and conditional REST update; no shared advisory lock or exposure reservation | Identified conversion race boundary. Pending-payment lookup and booking update are not one DB transaction. Needs atomic method-switch RPC with canonical locks and exposure reservation |
| Customer app direct RPC — record_driver_cash_receipt | Inserts driver_cash_receipts and cash_received_from_customer ledger event; marks booking paid/source cash | One SQL transaction; driver seed-0 lock, waybill seed-0 lock, booking row lock | Pickup/amount/signature controls exist; no active exposure pre-reservation or stable client idempotency fingerprint |
| Driver Cash Operations v20 | Reads cash receipt/deposit/ledger data and invokes balance-read RPCs in inspected source | No direct table mutations found in this Edge Function source | Not itself the receipt/deposit ledger writer; do not confuse its admin dashboard/read path with the RPC writers |
| Driver direct RPC — create_driver_cash_deposit | Inserts deposit instruction | One SQL transaction; driver seed-0 lock | Checks ledger total and open deposit state; no independently verified bank-credit identity |
| Driver direct RPC — submit_driver_cash_deposit_proof | Updates deposit proof/status | One SQL update transaction; no advisory lock | Ownership of storage object is checked; proof is not proof of settled bank credit |
| Admin direct RPC — reconcile_driver_cash_deposit | Updates deposit and inserts negative clearing-ledger event | Deposit-ID seed-0 lock first, then driver seed-0 lock | Partial deposits supported; lock order differs from canonical proposal; statement reference remains an asserted input rather than independently verified bank evidence |

### 48.3 Dispatch assignment, offer, route and reassignment writers

| Entry point | Write path | Transaction/lock behavior | Stage H assessment |
|---|---|---|---|
| Dispatch Operations v85 — manual assign | Direct REST update to customer_bookings, then separate status-event insert and driver_route_stops upsert | Multi-request sequence; capacity/stacking checks occur before booking update; no lock_driver_dispatch_route call in this path | Primary manual assignment gap. Booking assignment may commit even if later route-stop/event writes fail. Driver capacity can race. Does not use dispatch_assign_booking_atomic |
| dispatch_assign_booking_atomic SQL | Atomic booking assignment and route-stop work; checks cash/payment eligibility | Uses lock_driver_dispatch_route and row locks | Safer existing SQL candidate, but no active caller was found in the reviewed active Edge Function sources. Must not be treated as the current manual assignment path |
| Dispatch Offers v60 — accept offer | Updates offer state/events and calls accept_driver_delivery_offer | Acceptance delegates to five-argument accept_driver_delivery_offer_with_route_proof wrapper; underlying function takes the dispatch route lock and row locks | Offer acceptance is more atomic than manual assignment. It still has no cash-exposure check/reservation |
| create_next_driver_offer SQL | Creates a driver offer for a pending booking | Locks booking row and takes a waybill seed-0 advisory lock; does not take the driver dispatch route lock | Offer creation and driver-capacity/acceptance locking are not one shared transaction contract |
| Dispatch Routes v30 — create route | Calls create_dispatch_route SQL RPC | Atomic SQL function and booking row locks; no canonical driver dispatch advisory lock found | Atomic route creation, but may race with driver offer/assignment paths that use the driver lock |
| Dispatch Routes v30 — reorder route | Calls reorder_dispatch_route SQL RPC | Route/stop row locks; no driver dispatch lock found | Route-local serialization only |
| Dispatch Routes v30 — start route | Direct conditional REST update to dispatch_routes | Single conditional row update; no shared driver lock | Route state writer is separate from assignment/acceptance lock domain |
| Dispatch Operations v85 — failed-delivery reassignment | Calls reassign_failed_delivery_atomic | SQL function locks old and replacement drivers through lock_driver_dispatch_route and locks relevant booking/route rows | Atomic reassignment, but no cash exposure transfer/clearance; failed status alone does not prove parcel was never collected or custody ended |

The helper lock_driver_dispatch_route is the dispatch-side lock namespace. Its key is intentionally distinct from the seed-0 cash/payout advisory locks. The acceptance and reassignment paths use the dispatch helper, while cash receipt, deposit, payout request, payout claim and payout guard use driver seed-0 locks. A single driver can therefore be concurrently modified by code paths that do not mutually serialize.

### 48.4 Payment confirmation and booking-state writers

| Entry point | Write path | Transaction/lock behavior | Stage H assessment |
|---|---|---|---|
| Paystack Payment Initialize v33 | Creates/updates payment_transactions and booking payment selection/state | Multiple REST operations plus apply_paystack_payment RPC on confirmation | Must be tested against Customer Portal select_cash; no shared method-switch lock contract established |
| Paystack Webhook v43 | Calls apply_paystack_payment and payout/refund functions; updates payment, payout and refund records | SQL RPCs for payment/payout events, plus direct REST updates for some payout records | Provider callbacks are independent writers and must share idempotency/reference rules with manual/admin paths |
| PayFast ITN v25 | Calls apply_payfast_payment for booking confirmation | SQL function locks payment and booking rows | Booking payment confirmation path; no cash exposure reservation |
| PayFast Checkout v25 | Inserts/updates payment_transactions | REST operations | Must be included in payment-initialize versus cash-selection race tests |
| Customer EFT Admin v26 | Calls review_customer_eft_payment | SQL RPC | EFT confirmation can update booking paid state; no cash exposure reservation required for card/EFT itself, but method exclusivity must remain atomic |
| Booking delivery completion — Dispatch Operations v85 | Updates proof_of_delivery PIN verification, then updates customer_bookings to delivered; inserts status event and completes route stop separately | Several REST operations, not one DB transaction | Delivery completion is not an atomic outbox/state transition. Earning settlement triggers must tolerate partial retries and duplicate events |

### 48.5 Earnings, legacy payout, fleet payout and refund writers

| Entry point | Write path | Transaction/lock behavior | Stage H assessment |
|---|---|---|---|
| settle_driver_delivery_earning SQL and booking triggers | Inserts driver earnings and fleet wallet/transfer records; creates fleet_payout_transfers for eligible beneficiaries | Trigger/function transaction; booking row lock and uniqueness/idempotency keys; no shared cash exposure check | Fleet transfer creation is a real database writer. Must be gated on exact-zero plus no active cash exposure where the beneficiary/waybill is cash-funded |
| Driver Payouts v42 | Calls request_driver_payout; admin review calls review_driver_payout | SQL request RPC takes driver seed-0 lock; review locks request row; request-table trigger checks cash liability | Request guard only; positive-only check; review lock ordering is not the canonical global order |
| Paystack Driver Payout v28 | Reads approved request, creates Paystack transfer record, calls provider, updates transfer status and earnings records | Provider call and database writes are separate operations; recovery uses the existing reference/transfer record | Same-reference recovery is important; deployed source digest matches archived v27 snapshot. The provider workflow does not replace the database cash/exposure guard |
| Driver Delivery Payout Worker v10 | Calls claim_driver_delivery_payout_batch, then creates/updates Paystack transfer records and queue status | Atomic database claim followed by external provider call and later REST status updates | Deployed source digest matches archived v9 snapshot. Claim's positive-only cash gate remains a confirmed blocker |
| Legacy reserve_paystack_driver_payout SQL | Inserts driver_payouts and earnings reservation | Driver seed-0 lock; service_role/postgres EXECUTE only | No reviewed active Edge Function caller found; external service-role reachability remains unproven. No cash/exposure gate |
| Paystack Webhook v43 — legacy payout callback | Calls apply_paystack_payout_event, which updates driver_payouts and inserts payout reversal ledger entries on failure | SQL RPC; row lock on legacy payout | Callback remains a writer even though paystack-payouts v27 returns 410 for new legacy direct payout/batch paths. Preserve legacy callback/reversal history during containment |
| Paystack Webhook v43 — fleet callback | If the driver legacy payout RPC does not match, directly updates fleet_payout_transfers by reference | Separate REST lookup and update; no fleet beneficiary/driver cash lock | Fleet status update path has no equivalent cash-liability guard; it is a callback writer, not a new transfer creator |
| Refund Admin v31 / Paystack Refund Admin v23 / Paystack Webhook v43 | Calls review_booking_refund and updates provider refund records/booking refund state | SQL RPC and separate provider-record updates | Refund/reversal paths must be included in earnings reservation, payout eligibility and duplicate-webhook tests; they do not constitute a substitute cash-deposit reconciliation |

### 48.6 Canonical transaction ownership matrix

The future shared transaction contract must explicitly cover all of these operations, not merely the cash receipt and payout worker:

1. Booking cash-method conversion: lock driver and waybill; verify accepted state, distance eligibility, no paid/refunded booking and no pending/complete card/EFT transaction; atomically reserve exposure and switch payment method.
2. Manual assignment: lock driver and waybill; re-check booking state, cash method/exposure, account eligibility, capacity and stacking; atomically write assignment, route stops, audit and outbox.
3. Offer creation/acceptance: lock booking/waybill and driver in the same deterministic order; preserve offer expiry, route proof, cargo proof, capacity and stacking rules.
4. Multi-stop route creation/reassignment: lock all driver IDs in sorted order, then all waybills in sorted order, then route/stop/exposure rows in the documented order; preserve custody and cash liability through reassignment.
5. Cash receipt/deposit/reconciliation: use the same driver/waybill lock domain; keep receipt, ledger, deposit allocation, exposure state, audit and outbox changes in one transaction.
6. Payment confirmation/refund: lock payment transaction and waybill consistently; prevent cash/card method races and duplicate financial settlement.
7. Earnings/fleet settlement: lock beneficiary drivers and waybills; preserve 75/25 economics and any fleet contractual split; create durable transfer intent only after the exposure gate passes.
8. Automatic/manual/legacy/fleet payout claim and review: lock every affected driver and waybill; enforce exact-zero ledger and no active exposure at request, approval, claim, provider retry and finalization.
9. Webhook/callback handling: idempotently reconcile the same provider reference; never create a second transfer because the first provider response timed out; use a transactional outbox for follow-up notifications and tax/remittance documents.

The lock hierarchy must be written once and implemented by every path. Current code mixes driver seed-0 locks, waybill seed-0 locks, dispatch lock keys, deposit-ID locks and row locks. It is not safe to simply add one extra lock to a single function; all paths must adopt the same sorted, deterministic ordering or deadlocks/races will remain.

### 48.7 Newly confirmed priority gaps

- **P0 — Manual assignment bypasses the existing atomic assignment RPC.** Dispatch Operations v85 directly updates the booking, then writes event and route stops in separate requests. Replace only through a separately approved implementation and parity-tested migration to a single transaction.
- **P0 — Cash selection is a read-check-write sequence.** Customer Portal v76 checks for existing payment transactions, then updates payment_method/payment_source in a separate request. Paystack initialization and cash selection need an independent-session race test and a single atomic method-switch transaction.
- **P0 — Driver and waybill lock domains are split.** Dispatch lock helper and seed-0 cash/payout locks do not mutually serialize; route creation and offer generation have additional lock patterns.
- **P0 — Fleet transfers are a payout surface.** settle_driver_delivery_earning creates fleet transfer rows, and Paystack Webhook v43 updates them. A driver-payout-request trigger cannot protect this table.
- **P1 — Delivery completion spans multiple REST writes.** PIN proof, delivered booking, event and route-stop updates can partially succeed. Tests must prove idempotent repair and settlement trigger behavior.
- **P1 — Refund and webhook callbacks are financial writers.** Include duplicate, out-of-order and provider-timeout cases in the same reference/idempotency model.
- **P1 — Current manual assignment path can send external notifications after a partial write.** All tests must replace SMS/push/email/WhatsApp and provider calls with controlled sinks; never use live handlers as a test harness.

### 48.8 Verification boundary and disposition

This source map is based on active staging function source retrieval and PostgreSQL function/trigger inspection. It does not execute handlers, RPCs, SQL mutations, webhook deliveries or provider calls. The current active Edge Function sources for the listed critical paths were retrieved; the payout worker and manual Paystack driver-payout source digests match the archived snapshots. The reviewed source map does not claim exhaustive proof against external service-role callers or dynamic writes from clients outside the inspected Edge Functions.

No schema, row, permission, trigger, Edge Function or provider configuration was changed. No dispatch, notification, email, refund, payout, bank transfer, payment, APK build or release action was run.

**Disposition:** all cash-bearing manual assignment, cash conversion, automatic/manual/legacy/fleet payout and dispatch-volume expansion remain HOLD. The next engineering artifact should be a proposed canonical transaction design and writer-by-writer migration plan only; implementation requires a separate approved PR and disposable PostgreSQL concurrency harness.

## 49. Stage I — proposed canonical transaction and lock contract (design only)

### 49.1 Objective

Replace the split advisory-lock domains and multi-request financial/dispatch mutations with one database-owned transaction contract. Every writer that can create, transfer, release or settle cash custody, booking assignment, driver earnings, payout liability or fleet transfer must serialize against the same driver/waybill scope.

This is a proposal for engineering review only. It is not SQL, a migration, deployment authorization or permission to change the staging database. Existing functions remain unchanged.

### 49.2 Canonical lock namespace and deterministic order

Adopt one versioned lock namespace, such as swifthaul-financial-dispatch:v1, with typed keys for driver, waybill, payment, deposit and route scopes. Each key includes its type. Hash collisions may cause harmless extra serialization but must never weaken correctness.

Every transaction follows this order:

1. Resolve immutable ownership references with non-locking reads only where necessary to discover scope (for example, deposit ID to driver ID or payout request ID to driver ID).
2. Acquire every affected driver lock in ascending canonical UUID text order.
3. Acquire every affected waybill lock in ascending normalized waybill order.
4. Acquire payment, deposit and route-scope locks in their respective ascending canonical key order.
5. Lock rows in one documented table order: bookings; cash exposures; cash receipts/ledger; deposits/allocations; payout claims/requests/queues; earnings/fleet transfers; route/offer rows; audit/outbox rows.
6. Re-read and verify every ownership, status and reference used during scope discovery. Abort and retry if any changed.
7. Commit business writes, audit records and outbox inserts in the same transaction.

No path may lock a deposit or payout-request row and then acquire the driver lock. No path may acquire the dispatch lock and later acquire the cash lock. Existing dispatch seed 20261219 and seed-0 cash/payout advisory locks are transitional legacy mechanisms; after migration all callers use the same typed lock helper and order.

For multi-driver reassignment or multi-stop routes, acquire the complete sorted driver set first, then the complete sorted waybill set. Never lock in caller-supplied order.

### 49.3 Exposure lifecycle and ledger relationship

Create a durable, unique-per-waybill cash exposure record (exact schema and constraints require separate review). Minimum lifecycle:

- reserved: cash selected and expected customer amount reserved before pickup.
- cash_received: signed receipt and matching positive clearing-ledger event committed.
- deposit_pending: some or all liability assigned to a deposit instruction but not independently verified.
- custody_exception: pickup/custody may have occurred but receipt, deposit or delivery state is disputed; payout-blocking.
- reconciled: verified deposit allocations cleared the liability represented by the exposure.
- released_pre_pickup: valid cancellation or payment-method change before pickup/custody, with evidence no cash was collected.
- closed_authorized_variance: separately authorized and audited variance resolution; never an automatic zeroing operation.

A failed/cancelled booking after pickup is not eligible for released_pre_pickup. It moves to custody_exception until custody and funds are resolved. Reassignment after pickup preserves the original cash custodian and liability history; it must not silently move exposure to the replacement driver.

The exposure row is the forward-looking liability record; the clearing ledger remains immutable accounting history. A deposit-allocation relation links one verified bank-credit identity to one or more exposures, preserves partial residuals and prevents the same external credit from being applied twice. Corrections use compensating uniquely keyed events with actor, reason and source reference; never edit the ledger to force zero.

### 49.4 Writer-by-writer transaction requirements

| Writer | Required atomic transaction |
|---|---|
| Customer cash selection | Lock driver + waybill; validate accepted booking, cash eligibility, no payment in progress/completed/refund and no payout claim; reserve exposure and switch method together |
| Card/EFT initialization | Lock waybill/payment scope; reserve one payment attempt and enforce method exclusivity against cash selection |
| Manual dispatch assignment | Lock driver + waybill; revalidate booking, account, eligibility, capacity, stacking, payment and exposure; update booking, route stops, status event, audit and outbox together |
| Offer generation/acceptance | Lock driver + waybill using common helper; preserve expiry, route proof, cargo proof, capacity and stacking in the acceptance transaction |
| Route creation/reassignment | Lock sorted driver set then waybills; validate every stop and custody state; atomically update route, booking ownership, stops, audit and outbox |
| Cash receipt | Lock driver + waybill; require reserved exposure, exact amount and owned signature evidence; insert receipt and immutable ledger event; transition exposure; return existing receipt for the same idempotency key/fingerprint |
| Deposit creation/proof/reconciliation | Lock driver, affected waybills and deposit in canonical order; distinguish uploaded proof from verified bank credit; allocate only verified unique credits; preserve partial residuals |
| Delivery completion/refund | Lock driver + waybill + payment scope; atomically commit proof verification, booking state, earnings/reversal entries, route stops, audit and outbox |
| Earnings/fleet settlement | Lock every beneficiary driver and waybill; compute contractual split once; insert earning and fleet transfer intents with stable unique keys; apply payout clearance to cash-bearing beneficiaries |
| Automatic/manual/legacy/fleet payout | Lock beneficiary drivers and affected exposures; create durable payout claim only when ledger is exactly zero and no blocking exposure exists; retain claim through provider timeout/retry/final callback |
| Provider callback | Reconcile the same provider reference idempotently; never create a second transfer or release a claim on timeout/unknown status |

### 49.5 Payout clearance and cash-selection exclusion

One database-owned clearance routine is the source of truth for every payout surface. It fails closed unless:

- The clearing ledger is readable and exactly zero. Positive, negative, NULL, malformed or unavailable state is not clear.
- No exposure remains reserved, cash_received, deposit_pending or custody_exception.
- Every exposure expected to have ledger evidence has the required receipt/deposit/allocation events; missing rows are not equivalent to zero.
- No unresolved refund, reversal, custody exception or duplicate provider reference remains.
- Driver and payout-beneficiary mapping is verified and stable.
- No other payout claim is in progress for the driver/beneficiary.

The inverse rule is equally important: cash selection/reservation is rejected while a payout claim is pending, approved, submitted, provider-unknown, retrying or otherwise reserved. A provider timeout is not a failed transfer. Reuse the same reference until a definitive terminal provider state is reconciled. Only an explicit terminal failure/rejection with a compensating event may release the claim under the state machine.

Install database-level guards on every payout writer/table, including driver_payout_requests, driver_payouts and fleet_payout_transfers. A guard on the request table alone is insufficient. Webhook finalization must record the outcome of an already-valid claim without opening a second claim or bypassing its idempotency identity.

### 49.6 Audit, outbox and external side effects

Business-state changes, audit events and outbox rows commit or roll back together. External actions happen after commit through a controlled dispatcher: SMS, WhatsApp, email, web/native push, Paystack/PayFast transfers and verification, refunds, and tax/remittance documents.

Outbox events need stable unique IDs, aggregate identity, event type/schema version, creation time, retry count, delivery status and sanitized failure detail. Consumers must be idempotent. Tests use fake providers and controlled sinks only. Never use live dispatch handlers as a test harness because current paths can send real customer/driver notifications after partial writes.

### 49.7 Privilege requirements

Prefer SECURITY INVOKER. Where SECURITY DEFINER is necessary, keep the routine in a non-exposed schema where practical, set an empty search_path, schema-qualify objects, validate the authenticated actor, revoke default PUBLIC execution, and grant EXECUTE only to exact required roles. Review schema CREATE privileges and every service_role caller. Re-run Supabase security checks after implementation. A service-role caller is not proof that business authorization or beneficiary ownership was validated.

### 49.8 Migration and rollout sequence

1. Approve lifecycle, amount semantics, custody responsibility and lock order with Engineering, Finance and Operations.
2. Design an additive schema and disposable PostgreSQL migration test; do not write to shared staging.
3. Build pure state-machine and PostgreSQL function tests with synthetic fixtures.
4. Implement common locks and exposure/allocation primitives behind non-live test adapters.
5. Migrate cash selection/receipt, then assignment, offer acceptance, route/reassignment, deposit reconciliation and payment/refund paths.
6. Migrate automatic/manual/legacy/fleet payout claim and callback paths; guard every payout table and verify every service-role writer.
7. Run independent-session Stage F races, rollback, duplicate, deadlock, lock-timeout, permission and provider accepted-then-timeout tests.
8. Compare complete candidate source with every current deployed Edge Function and prove no live path still uses a legacy sequence.
9. Any staging migration/deployment requires separate approval. Start with read-only/shadow checks and fake providers; no real customer/driver dispatch or funds.
10. Production rollout and APK release remain separate explicit approvals after beta safety signoff.

### 49.9 Open decisions before implementation

- Whether reservation occurs at booking creation for preselected cash or at post-acceptance cash selection; both must converge on one idempotent RPC.
- Evidence needed to prove no custody when a cash booking fails before versus after pickup.
- Bank statement import/verification source and maker-checker separation.
- Partial-deposit allocation policy for multi-waybill credits.
- Fleet contract liability ownership when a fleet driver collects customer cash.
- Refunds, chargebacks, reversed bank credits and late provider success after admin rejection.
- Outbox retention and reconciliation SLAs.
- Whether legacy driver_payouts can be made unreachable to all external callers before retirement; no destructive retirement until caller inventory is proven.

### 49.10 Disposition

The design unifies dispatch and cash under one transaction boundary. It avoids a partial fix that protects the payout-request table while leaving manual assignment, cash selection, fleet settlement or webhook writers outside the lock/exposure model.

**Status:** design proposal only. No SQL, migration, function, trigger, permission, Edge Function, provider setting or row was changed. Implementation and staging rollout require separate explicit approval, a dedicated PR and independent PostgreSQL evidence under Stage F.


## 50. Stage J — implementation acceptance criteria and writer-by-writer test matrix

### 50.1 Purpose and test boundary

This section converts the Stage I design into measurable acceptance criteria for a future, separately approved implementation. It is a test specification, not implementation authorization. No SQL, schema, application code, Edge Function, trigger, permission, provider configuration or live data is changed by this section.

All database race tests must run against a disposable, isolated PostgreSQL instance created for the test suite. Use synthetic UUIDs, waybills, driver profiles, booking/payment records, ledger events and bank-credit references. Disable network egress at the test environment boundary. Payment, payout, refund, notification, email, WhatsApp, SMS and push integrations must be replaced by deterministic fakes or controlled sinks. Never copy real customer, driver, bank or provider data into fixtures.

### 50.2 Release-blocking acceptance criteria

An implementation is not accepted unless every applicable gate below has reproducible automated evidence and a reviewer can trace each active writer to the tested transaction contract.

| Gate | Acceptance criteria | Required evidence |
|---|---|---|
| A — canonical lock helper | One versioned, typed lock namespace is used by all affected writers. Driver IDs and waybills are normalized, deduplicated and acquired in sorted order. Ownership is re-read after locks. No writer acquires a lower-order lock after a higher-order lock. | Unit tests for key normalization/order, PostgreSQL lock tests, source/call-site inventory and deadlock test |
| B — cash exposure | One active exposure per waybill is enforced by database constraint. Every transition is legal and audited. Post-pickup failure/reassignment retains the original custodian/liability until explicitly resolved. No silent deletion, zeroing or release after custody. | Constraint tests, state-machine transition coverage, rollback tests and exposure-to-ledger reconciliation |
| C — payment method exclusivity | Cash selection and Paystack/PayFast/EFT initialization serialize on the same waybill/payment scope. Only one method/attempt can become authoritative. Pending or unknown provider state cannot be converted to cash. | Independent-session cash-vs-card/EFT races, duplicate initialization tests and unknown-provider recovery |
| D — manual assignment | Manual assignment uses one atomic database transaction, rechecks eligibility/capacity/stacking/payment/exposure after locks, and commits booking, route stops, event, audit and outbox together. | Assignment-vs-assignment and assignment-vs-offer races; forced failure at each write boundary; no partial state |
| E — offer acceptance | Existing route proof, offer expiry, cargo proof, driver eligibility, capacity and stacking semantics remain intact while the common lock/exposure checks are added. Exactly one driver can win. | Two-driver acceptance race, expired offer, invalid proof, capacity boundary and source parity tests |
| F — route and reassignment | Multi-stop creation/reorder/start and failed-delivery reassignment use the same lock order. All affected drivers are locked in sorted order before waybills. Cash custody is never implicitly transferred. | Multi-driver route races, reassignment before/after pickup, overlapping stop sets and custody-provenance tests |
| G — receipt | Receipt requires a valid reserved exposure, correct driver/booking ownership, pickup/custody evidence and exact customer amount. Stable idempotency key/fingerprint returns the original receipt on retry; it cannot create a second receipt or ledger event. | Duplicate/retry tests, wrong amount/driver tests, simultaneous receipt tests and immutable ledger assertions |
| H — deposit and reconciliation | Uploaded proof is not treated as bank-credit verification. External credit identity is unique and atomically claimed. Maker/checker separation, allocation provenance, partial deposits, residual liability, reversals and abandoned instruction handling are explicit. | Duplicate bank-credit race, maker=checker denial, partial allocation, proof-only hold, reversal and expiry tests |
| I — delivery and refund | PIN/proof validation, booking completion, route stop, earnings, refund/reversal state, audit and outbox are transactionally consistent or recover through a documented idempotent state machine. Duplicate/out-of-order events cannot settle twice. | Completion fault injection, refund-vs-payout race, duplicate webhook tests and accounting reconciliation |
| J — earnings and fleet transfer | Earning split is calculated once from authoritative inputs. Driver and fleet transfer intents have stable unique keys and beneficiary ownership. Fleet payout has the same cash/exposure gate as every driver payout surface. | Duplicate settlement, beneficiary mismatch, fleet-vs-cash exposure and 75/25 split regression tests |
| K — payout claims | Request, approval, automatic claim, manual transfer, legacy reservation and fleet claim all invoke the same database-owned clearance rule at the appropriate final claim boundary. Ledger must be readable and exactly zero; no blocking exposure, unresolved reversal/refund or competing claim may exist. | Positive, negative, NULL, missing-ledger, unreadable-ledger, active-exposure and two-claim race tests for every payout table |
| L — provider callbacks/recovery | Provider reference and idempotency identity are stable across retries. Accepted-then-timeout remains unknown until same-reference verification. Late success, duplicate callback and out-of-order callback cannot create a second transfer or release a valid claim incorrectly. | Fake provider accepted/timeout/recovery matrix; duplicate/out-of-order callback tests; no-egress assertion |
| M — audit and outbox | Business mutation, audit and outbox insert commit or roll back together. Consumers are idempotent; retries are bounded and observable. Provider acceptance is not misreported as final delivery. | Transaction rollback tests, duplicate consumer delivery, retry exhaustion and controlled-sink event counts |
| N — privileges and RLS | Exact roles can execute only intended entrypoints. SECURITY DEFINER routines have safe search_path, qualified objects, actor/ownership checks and no unintended PUBLIC/schema CREATE grants. Direct table paths cannot bypass the invariant. | Effective-role/ACL/RLS tests, negative privilege tests and security review output |
| O — deployed-source parity | Every active Edge Function, SQL RPC, trigger, webhook, client REST writer, scheduled task and service-role integration is inventoried. No production-bound writer can retain a legacy path that bypasses the contract. | Versioned source hashes, call-site inventory, static assertions and reviewer-signed parity matrix |

**Global fail condition:** a test fails if it produces the expected business result but also permits duplicate assignment, over-capacity, missing audit/outbox evidence, a phantom notification, duplicate payment/transfer/refund, or any payout clearance while the ledger is non-zero/unreadable or a blocking exposure exists.

### 50.3 Independent-session PostgreSQL concurrency matrix

Each race below must use two or more genuinely independent database sessions and explicit barriers so the competing operations overlap deterministically. Record transaction start, lock acquisition, result, final rows and ledger/exposure invariants. Run each race repeatedly with varied session ordering and injected delays.

| ID | Competing operations | Required outcome |
|---|---|---|
| CC-01 | Two manual assignments for the same booking and/or driver | One valid assignment only; no duplicate active route stop and no capacity overrun |
| CC-02 | Manual assignment versus offer acceptance for the same booking | Exactly one winner; loser receives a safe conflict; one authoritative assignment/event |
| CC-03 | Cash selection versus Paystack initialization | Exactly one payment method wins; no cash exposure plus active card attempt |
| CC-04 | Cash selection versus PayFast/EFT initialization | Same exclusivity and recovery behavior as CC-03 |
| CC-05 | Receipt versus cancellation before pickup | Either cancellation releases a provably pre-pickup reservation, or receipt commits; never both |
| CC-06 | Receipt versus reassignment after pickup | Original custodian and exposure remain attributable; reassignment cannot erase or silently transfer liability |
| CC-07 | Two identical receipt submissions and retry after lost response | One receipt and one ledger event; retry returns the same result |
| CC-08 | Deposit reconciliation versus automatic payout claim | Reconciliation and payout serialize; payout cannot pass on stale/pre-commit zero |
| CC-09 | Partial deposit allocation versus payout claim | Residual exposure blocks payout until fully cleared or explicitly authorized variance is recorded |
| CC-10 | Two simultaneous automatic/manual payout claims for one beneficiary | At most one claim obtains the exclusive claim state/reference |
| CC-11 | Payout claim versus new cash reservation | One operation wins; no interval exists in which both a new cash liability and an incompatible payout claim are committed |
| CC-12 | Fleet settlement/transfer claim versus driver cash exposure | Fleet transfer is held when its responsible beneficiary has any blocking exposure |
| CC-13 | Refund/reversal versus payout request, approval or final claim | Refund/reversal reserves or blocks the affected earnings; no overpayment or stale clearance |
| CC-14 | Duplicate and out-of-order payment, payout and refund webhooks | One authoritative transition per provider reference; stale events cannot regress terminal state |
| CC-15 | Provider accepts transfer but response times out; local status persistence also fails | Claim/reference remains recoverable; retry queries/reuses same reference; never issues a second transfer |
| CC-16 | Transaction fails after booking write but before route/event/audit/outbox write | Entire business transaction rolls back; no partial assignment or phantom outbox event |
| CC-17 | Outbox delivery succeeds remotely but acknowledgement is lost | Retry is idempotent at the controlled sink; one logical message/event, bounded attempts |
| CC-18 | Multi-driver reassignment and multi-stop route operations acquire overlapping driver/waybill sets in opposite caller order | Canonical sorting prevents lock-order inversion; no deadlock or lost custody |
| CC-19 | Lock timeout, transaction retry and serialization failure | Whole transaction retries safely with the same idempotency identity; no duplicate side effect |
| CC-20 | Authenticated, anon, service_role and unauthorized actor attempts against RPCs/direct tables | Only intended roles and owners succeed; direct paths cannot bypass database invariants |

### 50.4 State and invariant assertions after every race

The harness must evaluate these assertions against committed database state, not merely the RPC response:

1. A booking has no more than one active authoritative driver assignment; route stops and assignment history agree.
2. Driver active workload never exceeds the applicable capacity/stacking rule, including simultaneous acceptance.
3. A cash exposure cannot disappear after pickup/custody. Reassignment preserves original custody provenance until an explicit, audited resolution.
4. Each cash receipt, deposit allocation, payment settlement, earning settlement, payout claim and provider reference is unique under its documented idempotency identity.
5. Payout clearance is impossible unless the ledger query succeeded and returned exactly zero, all expected evidence is present, no blocking exposure exists and no competing claim exists.
6. Cash reservation is impossible while a payout claim is pending, approved, submitted, provider-unknown, retrying or otherwise reserved.
7. A timeout or missing provider response is unknown—not success and not terminal failure. Same-reference recovery must be used.
8. Business state, audit and outbox rows either all commit or all roll back.
9. No network request leaves the test environment. Fake-provider and controlled-sink call counts are asserted explicitly.
10. No test mutates shared staging or production, and no test sends a real message or moves real funds.

### 50.5 Fault injection and negative-path coverage

For every transaction boundary, inject failure before the first write, between each material write, immediately before commit, immediately after commit but before response, and during downstream fake-provider acknowledgement. Include deadlock, lock timeout, serialization failure, duplicate request, stale ownership, missing ledger row, malformed amount, negative amount, NULL amount, wrong currency, wrong beneficiary, missing PRDP/eligibility, expired offer, unavailable bank verification and unknown provider state.

Expected behavior is fail-closed and recoverable: no partial business mutation; no silent exposure release; no duplicate side effect; no payout on incomplete evidence; and a stable retry path using the original idempotency key/reference. Where a transaction has committed but its response was lost, the retry must return or reconcile the committed result rather than create a second one.

### 50.6 Test execution sequence and evidence pack

1. Pure state-machine tests and lock-key/order unit tests.
2. Disposable PostgreSQL schema/constraint/function/trigger tests.
3. Independent-session concurrency and fault-injection matrix CC-01–CC-20.
4. Effective-role, RLS, ACL and direct-write bypass tests.
5. Fake-provider accepted/timeout/late-success/duplicate-callback recovery tests with network egress blocked.
6. Controlled outbox sink retry/idempotency tests.
7. Full active-writer inventory and deployed-source parity review.
8. Read-only staging shadow comparison only after a separate approval; no staging mutation is implied by this plan.

The evidence pack must include commit and schema revision, test image/PostgreSQL version, fixture seed, exact test command, session/race trace, pass/fail output, final invariant query output, fake-provider/sink call counts, ACL results, source hashes and a list of untested writers. Redact credentials, tokens, bank details and personal data. A green unit suite alone is not sufficient.

### 50.7 Rollout gates and approval boundary

Implementation must be split into reviewable PRs with no unrelated UI changes: (1) disposable schema and state machine, (2) common lock/exposure primitives, (3) cash selection/receipt/deposit, (4) assignment/offers/routes, (5) payment/refund/completion/earnings, (6) all payout/fleet claims and callbacks, and (7) outbox, privilege and source-parity closure. Each PR must state the invariants it owns and the writers still outside its scope.

No shared-staging migration, Edge Function deployment, provider configuration change, real notification, dispatch, payment, refund, payout, APK build or release follows automatically from passing these tests. Each requires its own explicit approval. PRs remain draft/unmerged until separately reviewed and approved. Dispatch-volume expansion remains HOLD until all operational and technical gates in this document are evidenced.

### 50.8 Disposition

Stage J provides measurable implementation and test acceptance criteria for the Stage I contract. It does not claim that any race has been run or that the current implementation passes. The known manual-assignment, payment-method, lock-domain, fleet-payout, delivery-completion and callback gaps remain open until code is implemented and independently tested.

**Status:** documentation-only specification. No runtime code, database object, permission, provider, notification, dispatch, payment, payout, refund, APK or release action was changed or run.


## 51. Stage K — current pull-request, CI and remaining-blocker triage

### 51.1 Review scope and evidence date

This is a read-only repository/CI snapshot taken on 2026-12-29 after the Stage J documentation update. Pull-request metadata, head commits, base branches and completed workflow runs were inspected. No branch was rebased, no PR was merged/closed, no workflow was dispatched or rerun, and no application/database/provider action was performed.

A passing static workflow proves only the assertions and commands in that workflow on the tested commit. It does not prove database concurrency, migration safety, provider behavior, physical-device behavior, production parity or operational readiness.

### 51.2 Current review-path snapshot

| PR | Current role | Observed state | What it closes | What remains open |
|---|---|---|---|---|
| #131 | Capacitor 8 dependency migration | Open, draft; mergeable at snapshot | Dependency and package migration candidate; earlier install/audit checks were clean | Native sync, APK build, plugin compatibility and three-device validation require separate approval and device evidence |
| #149 | Integrated Firebase/FCM/first-use setup chain | Open, draft; mergeable at snapshot | Consolidated source candidate for app-scoped consent, retryable setup and durable unregister | Depends on its Firebase wiring ancestry; secret correctness at build time, physical permission behavior, registration/cleanup and device tests remain unverified |
| #152 | Paystack source remediation candidate | Open, draft; mergeable at snapshot | Static source changes and regression assertions | Not deployed; current deployed payout worker/manual source still differs from this candidate; migration lineage, webhook event atomicity, ACL, provider sandbox and runtime recovery remain gates |
| #154–#155 | Cash source parity and reconciliation design | Open, draft; mergeable at snapshot | Source-parity correction and documented reconciliation safeguards | No exposure schema, atomic bank-credit claim, maker/checker, independent customer cash confirmation, PostgreSQL race proof or fleet payout guard |
| #156 | Operational readiness plan | Open, draft; mergeable at snapshot | Sections 1–51 consolidate operational findings, technical gaps, acceptance criteria and test specifications | It is a plan; no runtime gap is thereby closed |
| #157–#160 | Vehicle, support, Paystack and dispatch review documents | Open, draft; mergeable at snapshot | Documented source findings and proposed test/acceptance criteria | These documents do not implement the proposed safeguards or certify runtime behavior |
| #161 | Customer vehicle contract CI repair | Open, draft; mergeable at snapshot | Restores the missing Customer vehicle static test; its tested workflow completed successfully | It has not been merged into the base branch; PRs based on that branch family may still lack the test file |
| #165 | Exact deployed payout source archive | Open, draft; mergeable at snapshot | Preserves exact staging payout worker/manual source snapshots and hashes | Archival does not remediate or certify those deployed functions |
| #166 | Offline payout recovery harness | Open, draft; mergeable at snapshot | Fake-provider recovery state tests; previously recorded 15/15 tests passed | No PostgreSQL advisory-lock, SQL claim, webhook signature, fleet payout or deployed-function certification |
| #175 | WhatsApp opt-out and guarded human reply candidate | Open, draft; mergeable at snapshot | Adds opt-out preference handling, STOP/START parsing, support inbox reply path and delivery-state mirroring | One CI workflow fails; migration lineage, atomic human claim, ambiguous provider outcome recovery and staging/device verification remain unresolved |

The review snapshot shows the listed PRs open and unmerged. The base branches differ across the chain; do not infer that one PR contains another PR's changes merely because both are open or individually mergeable. Revalidate ancestry and exact head/base SHAs before any future integration decision.

### 51.3 Confirmed CI dependency issue — PR #175

On head `f77d5595409b5f29046378bcdcf2a659b0024ec5`, PR #175 completed five workflows:
- Customer/Driver delivery inbox: success.
- Human Support: success.
- Cloudflare AI assistant: success.
- AI human-support entry points: success.
- Customer vehicle class selection: failure.

The failed `vehicle-classes` job successfully syntax-checked `source/public/customer.js`, then failed because the merge commit did not contain `source/tests/customer-vehicle-class-static-check.cjs`. The failure was `MODULE_NOT_FOUND`, not a failing assertion about vehicle behavior.

PR #161 contains that missing test file and its own vehicle-class workflow passed on head `25e469884f6a38d7f9cb5c572669ffe3ff21f06a`. However, #161 is still an unmerged draft, and #175 is based on `main`; therefore #175's CI cannot assume the file exists until the test repair is integrated into its base or explicitly included in its ancestry. Preserve the independent test repair and make the dependency explicit; do not weaken or remove the vehicle contract check to obtain a green workflow.

PR #156's latest documentation head `0578504c2c360810ed2559f0f44ad22c0f15c9c7` has five completed successful checks in the retrieved workflow snapshot. These checks validate their named static/docs workflows only; they do not execute the Stage F or Stage J PostgreSQL concurrency matrix.

### 51.4 PR #175 source-level review observations

The WhatsApp candidate is still a draft and has not been merged or deployed. Its source changes include two new SQL migrations, notification dispatch preference checks, inbound STOP/START handling, and a support inbox function that can call the WhatsApp provider.

Before the candidate can be treated as safe for staging deployment, resolve and test these items:

1. **Migration lineage:** the previously observed staging migration ledger contains 200 applied entries while the integration branch has 121 SQL migration files, with no one-to-one identifier mapping. The new preference and idempotency migrations must not be applied to shared staging until migration history and actual schema definitions are reconciled.
2. **Human claim concurrency:** the candidate's `agent_claim` path performs a direct update by conversation ID and assigns the current agent; the reviewed patch does not show a conditional compare-and-set or database claim RPC that prevents two agents from winning concurrently. PR #158's atomic claim contract remains an open requirement.
3. **Provider-accepted/response-unknown recovery:** the agent reply path creates a queued idempotency row before the provider call, which is a useful duplicate-send safeguard. However, the reviewed catch path records provider errors as failed and refuses a duplicate retry for that key. A timeout can be ambiguous if Meta accepted the message but the response was lost. The candidate needs an explicit unknown/submission-pending recovery state and same-reference/provider reconciliation proof before claiming exactly-once or safe retry behavior.
4. **Concurrent opt-out/send:** the final preference recheck narrows the race, but a read immediately before the external call is not an atomic lock with inbound STOP processing. Test STOP racing with queued and in-flight sends; document the unavoidable provider boundary and required suppression semantics.
5. **Delivery truth:** provider acceptance, delivery receipt, persistence failure and final customer delivery must remain distinct states. A successful API response must not be represented as delivered without a corresponding delivery receipt.

These are source-review observations and test requirements, not a claim that an unsafe message was sent. No WhatsApp send, migration, Edge Function invocation or deployment was performed during this review.

### 51.5 Remaining blocker classification

| Blocker | Can be closed without live service changes? | Safe closure path | Still requires separate approval/evidence |
|---|---|---|---|
| Missing/weak static contract tests | Usually yes | Add deterministic tests and run PR CI against the exact candidate head | Merge and release approval remain separate |
| Vehicle taxonomy and legacy alias ambiguity | Documentation and test baseline only | Preserve current IDs/tariffs; define mapping and static regression assertions | Product decision, database/source migration, analytics backfill and dispatch regression |
| Paystack source drift | Source archive/parity review only | Compare exact deployed source and candidate hashes; extend fake-provider tests | Migration/ACL reconciliation, sandbox verification, approved deployment and provider tests |
| Cash exposure and reconciliation gaps | Design/tests can be prepared | State-machine tests, fake bank-credit adapter, disposable PostgreSQL race suite | Schema/RPC implementation, migration lineage, maker/checker and approved staging migration |
| Manual assignment and cash/payment race | Test specification can be completed | Build independent-session tests in disposable PostgreSQL | Atomic SQL/RPC and Edge Function/client integration |
| Fleet/manual/automatic/legacy payout guard | Fake-provider tests can be expanded | Cover every claim table and callback with synthetic beneficiaries | Database-level guards, source parity, approved provider sandbox and deployment |
| Support agent claim and WhatsApp send recovery | Static checks and fake provider tests can be added | Atomic claim race harness, STOP-vs-send race, accepted-then-timeout simulation | Schema/RPC implementation, migration review and approved sandbox/device test |
| Driver/vehicle legal eligibility | Checklist and evidence register can be prepared | Document required PrDP, identity, registration, insurance, capacity and review evidence | Human verification of current real documents; no test-only status can authorize live dispatch |
| Firebase/FCM/permissions/maps/GPS | Source checks and test scripts can be prepared | Review app-scoped consent and native plugin code; prepare physical-device scripts | Explicit APK build approval, physical Android devices, controlled FCM sink and active-delivery GPS consent tests |
| Customer/Driver/Admin UX and Driver Dash | Static/browser regression can be prepared | Verify source-level flows and offline/fallback test cases | Physical device behavior, native camera/maps/ads, rewards and payout-adjacent verification |
| Support response and customer communication | Runbooks and mock message templates can be prepared | Controlled sink tests, support workflow and escalation acceptance criteria | Real human-agent SLA evidence and any customer-facing communication test approval |
| Dispatch volume and live beta expansion | No | Keep HOLD and maintain readiness evidence | Explicit operational approval after all safety, compliance, cash, payout, support and device gates pass |

### 51.6 Recommended safe closure order

1. Keep #156 as the master readiness register; keep all PRs draft until their own scope, base ancestry, static checks and review are verified.
2. Integrate the missing vehicle contract test through the separately reviewed #161 path before treating #175's vehicle check as resolved. Do not remove the check.
3. Finish source-only reviews and fake-provider tests for #152, #166 and #175, including provider-unknown recovery, idempotency and STOP/send concurrency.
4. Reconcile migration lineage and current schema definitions before authoring or applying any new shared-staging DDL.
5. Build the canonical cash/dispatch transaction implementation only in a separate approved PR, first against disposable PostgreSQL with independent sessions.
6. Prepare the Android physical-device checklist and human compliance evidence register without building APKs or changing live driver eligibility.
7. Keep payout, fleet cash, dispatch-volume expansion and live customer/driver beta operations on HOLD until the corresponding implementation and independent evidence gates pass.

### 51.7 Disposition

The current repository has useful documentation, source snapshots, static checks and fake-provider tests that can be improved without live service changes. They reduce uncertainty but do not close the underlying database, provider, compliance or physical-device blockers.

**Status:** read-only PR and CI triage plus documentation. No PR was merged or closed, no workflow was dispatched or rerun, no branch was rebased, no migration or runtime code was applied, and no customer/driver message, dispatch, payment, refund, payout, APK build or release was performed.


## 52. Stage L — focused WhatsApp human-support source review and acceptance gaps

### 52.1 Scope and exact candidate

This review inspects the current PR #175 candidate source, including the opt-out migration, outbound idempotency migration, messaging webhook, notification dispatch helper, Cloudflare Worker and Supabase `swift-support-inbox` Edge Function. It is source inspection only; no handler, provider endpoint, database migration or real WhatsApp message was invoked.

The PR head changed during review. Re-read the current PR head and its associated checks before using this section as a release decision. A previous workflow snapshot for an earlier head is not evidence for a later commit.

### 52.2 Safeguards present in the candidate

The inspected candidate contains several useful controls:
- WhatsApp preference records are private to service-role code under RLS, with E.164 phone validation.
- STOP-like commands and START are recognized from text/button/interactive inbound payloads.
- Outbound notification dispatch checks the opt-out preference and fails closed if the preference lookup errors; it also suppresses SMS fallback for an opted-out contact.
- Human handoff pauses automated replies and records a system message.
- Free-form support replies check the 24-hour customer-service window; approved template discovery filters to approved Utility templates with BODY-only components and validates parameter shape.
- Outbound support messages require an idempotency key and persist a queued row before calling Meta. The provider message ID and delivery receipts are mirrored into support message state.
- The send path rechecks preference, assignment/human status and, for free-form replies, the service window immediately before the provider call.
- The candidate attempts to avoid a second send when persistence of the provider receipt ID fails.

These are source-level safeguards, not evidence of concurrency correctness or successful delivery in a real account.

### 52.3 Release-blocking gaps to resolve

| ID | Observed source behavior | Required correction or proof | Required isolated test |
|---|---|---|---|
| WA-01 | `agent_claim` performs an unconditional PATCH by conversation ID, setting `assigned_agent` to the caller. | Replace with a database compare-and-set/claim RPC that succeeds only if unassigned or already owned by that same agent and the conversation is still claimable. Return conflict for the losing agent. | Two independent agents claim the same conversation behind a barrier; exactly one wins and the loser cannot send. |
| WA-02 | Human reply and template paths read ownership, then separately PATCH assignment/status before queue/send. | Make ownership claim, automation pause and outbound message reservation one atomic database transaction. Verify ownership again at the final claim boundary. | Agent A and B race to claim/send; only the winner obtains a durable reservation and provider call. |
| WA-03 | A thrown error from `fetch` or a response without a provider message ID is caught and the message row is marked `failed`. | Distinguish definitive provider rejection from ambiguous transport timeout, connection reset, malformed/empty response and accepted-but-response-lost. Ambiguous outcomes must be `provider_unknown`/reconciliation-pending, not failed. | Fake Meta accepts then drops response; assert no second send, same-reference reconciliation and no false terminal failure. |
| WA-04 | Duplicate idempotency lookup returns an existing queued/sent row and deliberately does not resend. | Add a recovery operation that can reconcile queued/provider-unknown rows with Meta delivery/status evidence using the same stable reference. Do not require a new idempotency key to recover. | Simulate provider accepted, database receipt update failed, process restart and retry; reconcile the original send exactly once. |
| WA-05 | The final opt-out check is a read followed by an external provider call; inbound STOP updates preference independently. | Define the linearization point and operational guarantee for STOP during an in-flight send. A database transaction cannot atomically include Meta's external side effect; use a durable send claim/outbox and document that already-submitted messages cannot be recalled. | Race STOP against queued, claimed and in-flight fake sends; no new provider call may start after the durable opt-out barrier; an already submitted send is accurately reported. |
| WA-06 | `agent_send_template` rechecks opt-out and assignment but has no customer-service-window check. | Confirm approved Utility template eligibility and current consent/opt-in requirements independently of the 24-hour window; templates must not be treated as permission to contact an opted-out user. | Expired window + opted-in contact permits only an approved Utility template; opted-out contact blocks every template; unverified template blocks. |
| WA-07 | Template lookup and actual send each fetch the approved template list independently. | Bind the selected template's approved name/language/category/body and parameter schema to the queued message; reject if provider state changes before send. Avoid logging sensitive parameter values. | Template approval removed/changed between list and send; no unapproved template is sent. |
| WA-08 | The preference upsert is idempotent by phone, but inbound webhook replay may insert repeated system notes and handoff notes. | Deduplicate command/handoff processing by verified provider inbound message ID, with one durable processing result. | Deliver identical signed webhook twice and concurrently; one command transition and one system note. |
| WA-09 | Delivery receipt updates support rows by provider ID, while webhook processing also updates notification logs. | Verify provider message IDs are globally unique in the expected provider scope and support/notification updates cannot cross-update unrelated rows. Enforce monotonic, documented status transitions. | Duplicate and out-of-order sent/delivered/read/failed receipts across support and transactional notifications. |
| WA-10 | The outbound idempotency unique index is global to `support_messages` and the key is supplied by the client. | Generate or validate a cryptographically strong key server-side and bind it to conversation, sender, channel, payload hash and operation. A reused key with different payload must return conflict, not the prior message result. | Same key/same payload returns prior result; same key/different conversation or payload is rejected; concurrent insert yields one durable row. |
| WA-11 | Preference migration grants service_role access and revokes anon/authenticated, but the migration alone does not demonstrate the complete effective role/schema posture. | Test table owner, service_role, authenticated, anon, SECURITY DEFINER functions and schema CREATE grants. Ensure only trusted webhook code can change preferences. | Effective-role and direct REST/RPC bypass tests against disposable PostgreSQL. |
| WA-12 | SMS fallback suppresses on opted-out or preference lookup error, but the fallback log update itself may fail. | Make fallback suppression durable and observable; do not mark fallback complete unless the suppression record is committed. Reconciliation must detect stale queued/fallback rows. | Preference lookup failure plus log-write failure; retry remains suppressed and is surfaced for operator review. |

### 52.4 Required WhatsApp state model

Before provider integration is accepted, outbound state must distinguish at least:
- `reserved`: durable intent and idempotency identity committed; no provider call started.
- `submitting`: one worker owns the provider attempt under a lease/claim.
- `provider_unknown`: request may have reached Meta but outcome is not yet known; no new send is allowed.
- `accepted`: Meta returned a provider message ID; this is not delivery confirmation.
- `sent`, `delivered`, `read`: provider receipt states, with documented monotonic transitions.
- `rejected_terminal`: provider definitively rejected the request and no send occurred.
- `suppressed`: opt-out, closed window, ownership loss or policy check prevented the provider call.
- `delivery_failed`: a provider receipt definitively reports delivery failure after acceptance.

Never map a network timeout, process crash or missing provider response directly to `rejected_terminal` or `delivery_failed`. Preserve the original idempotency identity and provider correlation data for recovery. The exact provider API capabilities for querying an accepted message must be verified against current Meta documentation/account support before implementation; if lookup is unavailable, retain an operator-review state rather than automatically sending again.

### 52.5 Isolated WhatsApp test matrix

All cases use synthetic phone numbers and conversation IDs, fake Meta endpoints, fake auth and a disposable database with network egress blocked.

| ID | Scenario | Required outcome |
|---|---|---|
| WAT-01 | Two agents claim one waiting conversation | One owner; one claim audit; loser receives conflict |
| WAT-02 | Claim versus human reply from a second agent | Non-owner cannot reserve or send |
| WAT-03 | STOP before queue creation | Suppressed; no provider call or SMS fallback |
| WAT-04 | STOP after queue reservation but before provider claim | Send reservation cancelled/suppressed; no provider call |
| WAT-05 | STOP after provider request has started | No subsequent send attempt; state records in-flight boundary accurately |
| WAT-06 | Preference database lookup unavailable | Fail closed; no WhatsApp or SMS send |
| WAT-07 | 24-hour window just inside, exactly at and just outside boundary | Free-form reply accepted only strictly inside valid window |
| WAT-08 | Expired window with approved Utility template | Template allowed only if consent/opt-in and all other policy checks pass |
| WAT-09 | Opted-out contact requests template reply | Suppressed regardless of template approval |
| WAT-10 | Template is pending, rejected, marketing, unsupported component or wrong language | No provider call |
| WAT-11 | Duplicate inbound STOP/START webhook | One preference transition and one audit/system note |
| WAT-12 | Two concurrent outbound requests with same key and payload | One durable intent and at most one provider submission |
| WAT-13 | Same idempotency key reused with different text/template/recipient | Conflict; never reuse another payload's result |
| WAT-14 | Meta accepts then transport times out | `provider_unknown`; no duplicate submission; recovery uses original identity |
| WAT-15 | Meta definitively rejects before acceptance | Terminal rejection is recorded; retry policy is explicit and safe |
| WAT-16 | Meta accepts but database persistence of provider ID fails | Durable reservation remains recoverable; no second send |
| WAT-17 | Delivery receipts arrive duplicated and out of order | One provider message; state follows documented monotonic rules |
| WAT-18 | Agent loses ownership after queue reservation | Pre-send claim check suppresses; no call from former owner |
| WAT-19 | Worker lease expires during provider timeout | Second worker reconciles original attempt; does not send a new one |
| WAT-20 | SMS fallback races with STOP | No SMS fallback begins after the durable STOP barrier |
| WAT-21 | Authenticated/anon attempts to read or mutate preferences | Denied; only authorized server-side path succeeds |
| WAT-22 | Provider error text contains sensitive details | Logs and user responses contain only bounded, sanitized error identifiers |

### 52.6 CI and review requirements

The latest observed PR #175 head during this review was `42d06ae1e66c8ae17e213be5a40d303264ca2da7`; five workflows had been queued for that head at the time of inspection. Earlier workflow outcomes for a different head must not be reused as evidence. After those automatically triggered checks complete, inspect the exact tested SHA and retrieve failed job logs before making any CI disposition.

Static CI should assert:
- Every outbound WhatsApp path checks opt-out and ownership.
- All provider calls originate only after a durable reservation/claim.
- Ambiguous provider errors map to provider-unknown, never terminal failure.
- Retry paths reconcile the original idempotency identity and cannot create a second provider call.
- STOP suppresses both WhatsApp and fallback channels.
- Template sends require approved Utility template metadata and the correct consent/window policy.
- Agent claim is conditional/atomic, not an unconditional overwrite.
- Migrations are ordered and the test schema matches the intended existing support schema.

Static assertions are necessary but insufficient. WAT-01–WAT-22 require deterministic fake-provider and disposable PostgreSQL evidence. No real Meta account or customer phone may be used for these tests.

### 52.7 Disposition

PR #175 contains meaningful opt-out and support reply safeguards, but it is not yet safe to characterize as exactly-once or concurrency-safe. The two highest-priority blockers are atomic agent ownership and ambiguous provider-outcome recovery. STOP/send linearization, inbound webhook deduplication, template eligibility and migration lineage also require closure.

**Status:** read-only source review and documentation. No migrations, Edge Functions, Cloudflare Worker, provider settings, customer preferences, support conversations, messages or notifications were changed or invoked. No real WhatsApp/SMS/email was sent.


## 53. Stage M — PR #175 CI failure diagnosis and narrow test correction

### 53.1 Exact failed candidate evidence

A later read-only check of PR #175 head `4f492937102c09da15e997372ec39e5629be23d0` found five completed workflows:
- Human Support: success.
- Customer/Driver delivery inbox: success.
- Cloudflare AI assistant: success.
- AI human-support entry points: failure.
- Customer vehicle class selection: failure.

The AI human-support job failed at the static assertion `fetch approved templates from Meta`. The candidate source does contain `fetchApprovedUtilityTemplates`, reads Meta's `message_templates` endpoint, filters `APPROVED` and `UTILITY`, and restricts the supported component shape. The workflow's two new template assertions used double-escaped character classes `[\\s\\S]`, which matched literal backslash/s/S characters rather than arbitrary content across lines. This was a test-pattern defect, not evidence that the source template lookup was absent.

The vehicle workflow again failed with `MODULE_NOT_FOUND` for `source/tests/customer-vehicle-class-static-check.cjs`. This is the same known ancestry issue: PR #175 targets `main`, while the missing test file exists in the separate, still-unmerged PR #161. The source syntax check passed before the missing test invocation failed.

### 53.2 Narrow correction made

On PR #175 branch `feature/whatsapp-opt-out-controls`, only the two malformed workflow regex patterns were corrected to use the proper JavaScript multiline-any-character expression `[\s\S]`. No safeguard was removed, weakened or skipped, and no runtime source was changed by this CI correction.

Correction commit: `33e93f06901f751cebf32681100d919afd1ad3a2`.

The corrected workflow file was fetched again and verified to contain the proper patterns. Five new workflows were automatically queued by GitHub for that commit. Their results were pending at the time this section was written; do not claim the correction has passed until those exact-SHA runs complete.

### 53.3 Remaining CI integration decision

Do not copy the same vehicle test into PR #175 merely to hide the branch dependency, and do not remove the vehicle workflow assertion. PR #161 is the dedicated test-restoration change and should remain independently reviewable. Its own successful workflow is evidence that the test file works on its branch, but because it remains unmerged, it does not make the file available to PR #175's `main` base.

The vehicle workflow can be considered resolved for PR #175 only after the test restoration is integrated into its base ancestry through an explicitly approved repository integration decision, followed by a green run on the resulting exact PR head. No merge, base-branch change or rebase was performed here.

### 53.4 Disposition

The WhatsApp static-test defect has a narrow correction committed and awaits its new workflow results. The vehicle test dependency remains unresolved and continues to fail independently. PR #175 remains open/draft/unmerged; the WhatsApp provider-unknown, atomic agent claim and concurrency gaps in Section 52 remain release blockers even if CI turns green.

**Status:** read-only workflow/log review plus one test-only correction in the existing draft PR #175. No runtime function, migration, database, provider setting, customer preference, message, notification or deployment was changed or invoked.


## 54. Stage N — follow-up correction of all WhatsApp multiline test patterns

A subsequent exact-head CI run on PR #175 showed that the first narrow correction did not cover every duplicate template assertion in the same workflow. The remaining assertion `verify template approval again before send` still used a double-escaped multiline character class and failed even though the source function and its template-list revalidation call were present.

A second test-only correction replaced all remaining double-escaped `\\s`/`\\S` pattern sequences in `.github/workflows/validate-whatsapp-support.yml` with their intended single-escaped JavaScript regex forms. The workflow was fetched again and the relevant assertions were verified in the branch file.

- Follow-up correction commit: `26e33c8178e8b3af9c8b0c90f306c1d1053a6944`.
- Five workflows were automatically queued for that exact commit; at the latest read, three were in progress and two remained queued.
- The separate vehicle-class workflow remains expected to fail until the missing test file from PR #161 is present in PR #175's base ancestry. Do not count this as resolved by the regex correction.

This follow-up does not change runtime behavior or remove safeguards. It corrects only the workflow's static pattern matching. Final disposition must use the completed results for commit `26e33c8178e8b3af9c8b0c90f306c1d1053a6944`, not the earlier failed run.

**Status:** test-only correction in the existing draft PR #175; CI pending. No runtime code, database, migration, provider, message, notification or deployment action was performed.


## 55. Stage O — current Support Copilot integration candidate #184 review

### 55.1 Candidate and CI snapshot

PR #175 explicitly identifies itself as superseded for integration and directs reviewers to PR #184, branch `integration/whatsapp-support-controls`. PR #184 is based directly on current `main`, is open, non-draft and mergeable at the latest metadata snapshot. Its reviewed head is `afe2fca6a6afdcc44ea50e160b203cb09d93d8fd`. PR #175 remains open but is behind current main and not mergeable; it must not be treated as the active integration candidate.

Five workflows completed on PR #184's reviewed head:
- Customer/Driver delivery inbox: success.
- Cloudflare AI assistant: success.
- SwiftHaul Human Support: success.
- AI human-support entry points: success.
- Customer vehicle class selection: failure because `source/tests/customer-vehicle-class-static-check.cjs` is absent from the base ancestry.

PR #161 is the separate test-only restoration of that exact missing file. Its latest reviewed head `25e469884f6a38d7f9cb5c572669ffe3ff21f06a` has its vehicle-class workflow and the other three associated workflows successful; GitHub currently reports it open, draft and mergeable. No merge has been performed. PR #184 remains dependent on the test file being integrated into its base ancestry or another approved, non-duplicative integration solution.

### 55.2 Source review: controls present

The #184 integration candidate preserves the current Support Copilot workspace and contains:
- STOP/START parsing for supported inbound WhatsApp message forms.
- A private preference table with RLS enabled and direct anon/authenticated table privileges revoked.
- Transactional notification suppression and SMS fallback suppression when opted out or when preference lookup errors.
- Human handoff and automation pause.
- Free-form reply 24-hour-window checks, approved Utility template discovery, bounded Meta pagination and template approval revalidation.
- Durable support-message idempotency keys and provider message ID / delivery status mirroring.
- Deno type-check steps for both the support inbox function and messaging webhook in the integration workflow.

These controls are useful, but static checks and successful builds do not prove transactional or provider-level exactly-once behavior.

### 55.3 Confirmed release blockers remain in #184

The current source still has the following issues:
1. **Agent claim is not atomic.** `agent_claim` PATCHes a conversation by ID and overwrites `assigned_agent` without a conditional predicate or compare-and-set RPC. Two agents can both believe they claimed the same conversation.
2. **Send ownership is read-then-write.** Human free-form and template reply handlers read conversation/ownership, then separately PATCH assignment and insert an outbound message. The later pre-send read narrows but does not close the race.
3. **Provider ambiguity is marked failed.** Both free-form and template send catches mark the queued message `failed` after a thrown provider request or missing response. A timeout or connection reset can occur after Meta accepted the message; this state can falsely imply a definitive rejection.
4. **No durable provider-attempt lease/state machine.** The idempotency row prevents a repeated request from automatically resending, but there is no distinct `submitting` / `provider_unknown` state, lease owner, or same-reference recovery workflow.
5. **Idempotency identity is not payload-bound.** The key is supplied by the UI and the unique index is global to `support_messages`; no server-side payload hash or conflict check proves the same key is not reused for a different conversation/body/recipient.
6. **Inbound command handling is not independently deduplicated.** Existing webhook message dedupe may suppress replayed inbound IDs in the surrounding flow, but preference updates and handoff notes are separate writes. Add explicit test proof that duplicate and concurrent webhook deliveries cannot create repeated state transitions or notes.
7. **STOP has no atomic barrier with provider submission.** The final preference read is separate from the external Meta call. Define the durable submission boundary and ensure no new provider attempt can start after the committed STOP barrier; a message already submitted externally cannot be recalled.
8. **Template path needs an independent policy check.** Approved Utility category is not a substitute for consent/opt-in. Ensure the same fail-closed preference and final ownership/submission contract applies to both free-form and template paths.

### 55.4 Migration and runtime gate

The two migrations in #184 create the private preference table and add the support-message idempotency column/index. They do not implement atomic claim, a provider-attempt state machine, payload binding, a transactional outbox, or recovery. Do not treat them as sufficient to close the blockers above. Before staging migration, reconcile migration lineage and validate the complete effective grants/RLS posture against a disposable database. No migration or Edge Function deployment was performed during this review.

### 55.5 Disposition and next safe sequence

- Keep #175 superseded and do not merge it.
- Keep #161 as a separate test-only PR; its merge requires explicit approval.
- Keep #184 as the current integration candidate for review, but do not merge or deploy it merely because four workflows pass and GitHub reports it mergeable.
- Next implementation work should be a separate, isolated database contract and fake-provider test proposal for atomic agent claims, outbound reservation, provider-unknown recovery and STOP/send ordering. Use disposable PostgreSQL and a fake Meta endpoint; no real WhatsApp account or customer phone.
- Re-run all workflows against the exact final candidate head after any changes and require the vehicle-class dependency to be resolved.

**Status:** source and CI review only. No database writes, migrations, Edge Function deployment, Worker configuration changes, real messages, notifications or merges were performed.


## 56. Stage P — externally observed PR #184 merge and staging publisher state

### 56.1 Repository state changed after the previous snapshot

A fresh repository read found that PR #184 was merged into `main` at `2026-12-29T18:38:17Z`, merge commit `4879375bc0e73e15a8068f2933085cbb1b4723a3`. This merge occurred outside the actions taken in this review; no merge action was issued here.

The merge changes the status recorded in Section 55: PR #184 is no longer an open candidate. PR #175 remains superseded. The merged source was re-read from `main` and still contains the unconditional `agent_claim` PATCH and does not contain a `provider_unknown` state. The previously identified atomic-claim and ambiguous-provider-outcome blockers therefore remain present after the merge.

### 56.2 Automatically triggered staging workflow

The merge triggered GitHub Actions workflow run `52587705953`, **Publish SwiftHaul staging browser apps**, against the merge commit. At the latest read:
- Job `build` was in progress.
- Consolidated application/Supabase source verification had passed.
- Node setup had passed.
- Workforce Edge Function TypeScript validation was in progress.
- Browser builds, landing-page overlays, navigation fixes, staging isolation checks and GitHub Pages artifact/configuration steps were still pending.

This workflow is a staging publisher. Its existence and in-progress status do not prove a successful build or completed deployment. Do not state that staging is live or updated until the exact run completes successfully and the resulting published revision is verified. No workflow was started, cancelled or modified in this review.

### 56.3 Readiness PR consequences

PR #156 and PR #161 were re-read after the merge. GitHub currently reports both as open and unmerged, but not mergeable against their existing base snapshots. Their mergeability must be recalculated/reconciled against the new main ancestry before any integration decision. PR #156 remains documentation-only and must not be merged without explicit approval. PR #161 remains the separate vehicle-test restoration candidate; its earlier passing checks do not eliminate the need to reconcile its now-stale base.

### 56.4 Immediate safety disposition

The merged #184 code must not be treated as production-ready or as a complete WhatsApp exactly-once implementation. The merged PR does not close the atomic agent claim, provider-unknown recovery, payload-bound idempotency or STOP/submission linearization gaps. Do not send real WhatsApp messages or enable live support sending until those controls have been implemented and verified with isolated database concurrency tests and a fake provider.

**Status:** externally observed merge and read-only workflow/source inspection. No merge, deployment, cancellation, migration, database write, Edge Function invocation, provider call or customer message was initiated by this review.


## 57. Stage Q — staging publisher failure after PR #184 merge

### 57.1 Exact workflow result

The automatically triggered staging publisher run `52587705953` completed with **failure** on merge commit `4879375bc0e73e15a8068f2933085cbb1b4723a3`. The only failed job was `build`, job ID `162720789242`; the failed step was **Verify all three app entry points and staging isolation**. The log ends with a failure from the workflow's staging Supabase routing assertion. The job did not reach the subsequent GitHub Pages configuration and artifact upload steps. Therefore this run does not establish a successful Pages publish.

### 57.2 Source check performed

The exact merge-commit versions of the three source configs were fetched:
- `source/public/supabase-config.js` (Customer)
- `source/apps/driver/public/supabase-config.js`
- `source/apps/company/public/supabase-config.js`

All three source files individually contain the four strings the workflow expects: the GitHub Pages staging path, the apex domain, the www domain, and the staging Supabase project URL. This does not prove the generated `dist/customer`, `dist/driver` and `dist/company` config files contain those values at workflow runtime. The downloaded job log does not expose a reliable per-file JSON result identifying which generated file/check failed. Do not guess which app is at fault.

### 57.3 Safe follow-up

A targeted CI-only repair is needed:
1. Preserve the four routing assertions and all three-app coverage.
2. Add explicit diagnostics that print the generated config path and each failed boolean before throwing.
3. Reproduce `scripts/build-pages.cjs` and inspect the generated three config files in CI.
4. Verify the generated configs against the exact merge commit and confirm they route GitHub Pages staging and the official staging domain to the staging project, not production.
5. Only after a code/test correction, run a non-publishing validation workflow or an isolated build/test job. Do not rerun the publisher as a diagnostic because a passing rerun could publish the site.

### 57.4 Current release state

The staging publisher failed before GitHub Pages configuration/artifact upload. The staging deployment state is therefore **unverified**; do not infer that the merge updated the live site. No publisher rerun, deployment, rollback, cancellation or configuration change was performed here.

The merged WhatsApp source still contains the atomic-claim and provider-unknown recovery blockers recorded in Sections 52 and 55–56. The publisher failure is a separate release gate and does not reduce those risks.

**Status:** exact workflow/job/step inspection and source-file read only. No deployment or runtime action was taken.
