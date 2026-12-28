# Cash Deposit Reconciliation Atomicity and Safeguards Design

**Status:** Design only — not an executable migration or implementation specification.  
**Scope:** Driver-held cash, deposit instructions, proof submission, company reconciliation, and downstream payout eligibility.

## 1. Existing controls to preserve

The staging audit found these controls already active:

- A cash delivery receipt is accepted only for the assigned active/approved driver, a cash booking, an arrived-at-pickup booking, and the exact customer amount.
- Receipt and clearing-ledger uniqueness prevent a second receipt or duplicate ledger event for the same waybill.
- Deposit creation is limited to the driver's positive cash-held balance, with one open instruction per driver and a per-driver advisory lock.
- Proof uploads are private and ownership-checked.
- Reconciliation requires an active administrator, a proof-submitted deposit, a non-empty bank statement reference, and an amount no greater than outstanding cash. The deposit and negative ledger entry are updated atomically.
- Driver payouts are held while cash liability remains outstanding; automatic ordinary cash-delivery payout enqueueing waits for the cash-clearing balance to reach zero and the delivery/payment/PIN conditions to pass.

Do not weaken these checks or move privileged mutation RPCs into a public client path.

## 2. Priority gaps and target controls

### 2.1 Prevent reuse of one bank credit across deposits

**Observed gap:** bank_statement_reference is not unique, and the reconciliation operation does not claim a bank transaction identity. A typed reference alone is not independent proof that a credit exists or has not already been allocated.

**Target design:**

1. Introduce a durable bank-credit identity scoped to the receiving company bank account and bank/provider. Prefer a provider/bank transaction ID when available.
2. Enforce a database unique constraint on the normalized identity within that receiving account/provider scope. Do not rely on a UI duplicate check.
3. Claim the identity and reconcile the deposit in one database transaction. Concurrent attempts for the same credit must result in exactly one successful claim.
4. Record amount, currency, transaction date, receiving account identifier, source/provider, and a stable transaction identity. Store only the minimum evidence needed; avoid full account numbers and unrelated statement data.
5. Where only manual statements are available, treat the reference as a weaker manual control: require a second reviewer and retain a statement evidence reference. Do not represent it as bank-feed verification.
6. Support legitimate partial deposits only through distinct, independently identifiable bank credits. One credit must not be split across multiple driver deposits unless an explicitly designed allocation model atomically tracks the remaining unallocated amount.

### 2.2 Maker/checker for reconciliation

**Observed gap:** one active administrator can reconcile a proof-submitted deposit.

**Target design:**

- Separate submitted_by/maker and approved_by/checker identities.
- Require distinct authenticated administrator accounts for maker and checker; reject self-approval in the database function, not only in the UI.
- Use a configurable amount threshold: require two-person approval for every reconciliation by default during beta; any later lower-risk exception must be explicitly approved and audited.
- Require a fresh authenticated session or step-up confirmation for the checker where supported.
- The checker must review the driver, amount, currency, receiving account, transaction identity, proof, and remaining liability before approval.
- Approval, bank-credit claim, deposit status change, and clearing-ledger debit must commit atomically. If any step fails, none may persist.
- Record immutable decision timestamps, actor IDs, decision, and reason. Do not permit edits that rewrite the original maker/checker history.

### 2.3 Deposit instruction expiry and cancellation

**Observed gap:** there is no verified automatic expiry process; an abandoned open instruction can prevent the driver from creating another instruction.

**Target design:**

- Add an explicit expires_at and lifecycle reason; define a beta-safe expiry window.
- Expiry must close only the instruction, never erase or reduce the driver's underlying cash-held liability.
- An expired instruction may be replaced only after the system re-reads the outstanding cash balance under the same per-driver lock.
- A proof-submitted instruction must not silently expire while awaiting review. It should move to an overdue-review queue or require an explicit administrator decision.
- Cancellation must be auditable and must not release liability or unlock payout.
- Use a server-side scheduled process or transaction-safe lazy expiry with clear monitoring; do not rely on a browser timer.

### 2.4 Independent customer confirmation of cash receipt

**Observed gap:** the delivery signature is captured on the driver's device. Object ownership and signature presence do not establish that the customer independently confirmed the cash handover.

**Target design:**

- Add a customer-side confirmation flow or one-time confirmation code for cash received at pickup.
- Keep cash receipt confirmation separate from the recipient delivery PIN. They prove different events.
- Bind confirmation to the booking, expected amount, customer account/contact, and a short expiry.
- Rate-limit attempts, invalidate after successful use, and record the confirmation method and timestamp.
- Provide a documented fallback for customers without app access, requiring an auditable exception and additional review. Do not let a driver self-confirm as the customer.
- Retain the current assigned-driver, exact-amount, arrived-at-pickup, and duplicate-receipt checks.

### 2.5 Fleet-driver payout cash-liability parity

**Observed gap:** the ordinary cash-delivery payout queue is keyed to paid-delivery:<waybill>, while fleet allocations can use different earning-event keys. The audit did not establish a live fleet payout worker or prove an active bypass.

**Target design:**

- Before any fleet transfer can be created or executed, calculate the driver's total outstanding cash liability under the same per-driver lock used by cash reconciliation.
- Require zero outstanding cash liability, delivered and paid booking state, no refund, correct assigned driver, and verified recipient PIN.
- Apply the same rule to manual, automatic, retry, and administrative payout paths.
- Treat missing booking linkage or unknown earning-event type as fail-closed and route it to manual review.
- Add regression tests for ordinary and fleet earning keys, partial deposits, refunds, retries, and concurrent reconciliation/payout attempts.

### 2.6 Evidence uploads, rejection reasons, and operations

- Rate-limit proof and receipt uploads by authenticated user and booking/deposit.
- Clean up orphaned private objects only after a safe age threshold and a database check confirms no referenced record exists. Never delete evidence linked to an open dispute or audit.
- Store rejection reason separately from bank_statement_reference; do not overload a bank reference with a REJECTED marker.
- Keep proof buckets private, use short-lived signed URLs, and enforce owner/admin access.
- Treat participating_store as a manual channel until a real provider integration and independent reconciliation feed exist.

## 3. Transaction and data-integrity invariants

A future implementation must preserve these invariants:

1. A cash receipt, clearing-ledger credit, and booking cash-paid transition are one atomic operation.
2. A bank-credit identity can be allocated at most once within its receiving-account/provider scope.
3. Reconciliation approval, credit-identity claim, deposit update, and clearing-ledger debit are one atomic operation.
4. A failed or conflicting transaction leaves the deposit, bank-credit claim, and ledger unchanged.
5. Partial reconciliation reduces the liability only by the verified amount; it does not release payout while a positive balance remains.
6. Expiry/cancellation changes instruction state only; it never changes the cash-held balance.
7. Every payout path checks the same authoritative outstanding-liability calculation immediately before reservation/transfer.
8. Concurrent requests serialize by driver and by bank-credit identity; unique constraints remain the final duplicate barrier.
9. All mutations enforce authenticated identity, active role, ownership, and allowed state transitions inside the database boundary.
10. No browser/client-supplied amount, role, driver ID, or approval flag is trusted without server-side derivation and validation.

## 4. Required isolated database test matrix

Use a disposable database with schema and role grants matching staging. Do not test by writing to the live staging database.

| Area | Required test | Expected result |
|---|---|---|
| Bank credit uniqueness | Same bank transaction claimed by two deposits concurrently | Exactly one succeeds |
| Bank account scoping | Same provider transaction ID on two distinct receiving accounts | Allowed only if genuinely distinct account-scoped credits |
| Partial deposits | One verified credit smaller than liability | Liability falls by exact amount; payout remains held |
| Over-allocation | Reconcile more than unallocated credit or outstanding liability | Rejected; no partial writes |
| Maker/checker | Maker attempts own approval | Rejected |
| Maker/checker | Two distinct authorized admins approve | One atomic approval and ledger debit |
| Authorization | Inactive/non-admin checker | Rejected |
| Expiry | Awaiting-deposit instruction expires | Instruction closes; liability unchanged |
| Expiry | Proof-submitted instruction reaches expiry | Remains reviewable; no automatic liability release |
| Cancellation | Driver cancels open instruction | Instruction closes; liability unchanged |
| Customer confirmation | Driver attempts to self-confirm customer handover | Rejected |
| Confirmation replay | Same confirmation code submitted twice | One success only |
| Fleet payout | Fleet earning event with positive cash liability | Payout blocked |
| Fleet payout | Fleet earning event with zero cash liability and all other guards | Eligible only after all checks |
| Concurrency | Payout reservation races with deposit reconciliation | No overpayment or liability bypass |
| Evidence | Orphan cleanup sees referenced proof | Evidence retained |
| Rollback | Ledger insert or status update fails mid-transaction | Entire transaction rolls back |

Also test audit history immutability, duplicate webhook/event retries if applicable, malformed references, currency mismatch, stale sessions, account switching, and service-role-only internal operations.

## 5. Migration and rollout gates

No executable migration or RPC change should be prepared for application until all gates pass:

1. Reconcile the staging migration ledger with repository migration history. The current audit found 200 applied ledger entries versus 121 SQL files, only 17 exact timestamp matches, duplicate ledger names, and a repository timestamp collision. Do not infer that a migration is missing or safe to replay from filename matching alone.
2. Reconstruct migration identity using historical commits, checksums where available, schema/function definitions, and deployment records. Identify already-applied equivalents and missing historical source.
3. Re-read live table definitions, indexes, triggers, function bodies, effective grants (including inherited PUBLIC execute), RLS, and storage policies immediately before implementation.
4. Produce a reviewed forward migration and rollback/forward-recovery plan on a disposable database first.
5. Run concurrent transaction tests, role/privilege tests, and Supabase security advisors against the isolated schema.
6. Obtain explicit approval before any staging database write, migration, Edge Function deployment, or production action.

## 6. Safety boundary

This document is a design and test plan only. It does not create tables, indexes, triggers, RPCs, scheduled jobs, policies, storage changes, or runtime behavior. No live cash records, bank details, proof files, credentials, or payment data were read or changed for this design. No deposit, payout, transfer, notification, or payment was initiated.


## 7. Migration-lineage evidence update (read-only, 2026-12-28)

A fresh read-only comparison of the live Supabase migration ledger and the main repository tree confirmed:

- The staging ledger contains 200 applied migration records.
- The current repository contains 121 files under `source/supabase/migrations/`.
- 100 live ledger names match a repository migration filename either exactly or after removing the repository timestamp prefix.
- 100 live ledger names have no corresponding name in the current Supabase migration directory.
- 21 repository migration files have no corresponding live ledger name.
- Only 17 repository migration timestamps exactly match a live ledger version.
- The live ledger has three repeated names: `encrypt_complete_driver_bank_details`, `driver_offer_capacity_confirmation_and_defer`, and `atomic_admin_dispatch_assignment`.
- The repository has two duplicate migration timestamps: `20261128210000` and `20261129120000`.

The Git history provides an important provenance limitation: the main repository's source-consolidation commit `d07604ae1ba7ddde6365013849657e4bb762a27f` introduced the `source/supabase/migrations/` snapshot as part of a bulk source import. Its parent commit `c7707526d4cf30001920ad071b126e697a553d70` has no SQL migration files in its recursive tree. The path history for `source/supabase/migrations` therefore begins at that consolidation/import, rather than preserving the original per-migration commit lineage in this repository.

This does **not** prove that the live database is wrong or that any migration is unapplied. It means the main repository alone cannot currently establish the provenance of all 200 applied records. The next required evidence is the original source repository/export or historical migration bundle used for the consolidation, plus any deployment logs/checksums available from the original migration process.

Until that evidence is obtained:

- Do not replay or rename migrations to force a filename match.
- Do not generate a baseline migration by guessing from the live schema.
- Do not delete or rewrite migration ledger rows.
- Do not create a new migration timestamp that collides with an existing file.
- Keep future schema work isolated and compare actual live object definitions and effective grants before proposing any SQL.


### 7.1 Original source repository recovered

The consolidation provenance records the imported source as:

- Repository: `Bongat061-SwiftHaul-SA/swifthaul-sa`
- Branch: `fix/mandatory-prdp-all-delivery-drivers-20261218`
- Exact imported commit: `839722074891f9c0b543648fb19b8fceaf25925d`

A read-only inspection of that exact source commit found 108 Supabase migration files. Compared with the live 200-record ledger, 91 records match a migration filename after allowing for the timestamp prefix; 109 ledger names do not match a file in that imported snapshot. Seventeen files in the imported snapshot do not match a live ledger name.

The original source repository retains a migration-directory history of 74 commits. This confirms that some filename alignment work happened before consolidation, but the history also contains explicit removals and renames. Examples include:

- The insurance migration was renamed to align its filename with the already-applied staging migration history; a superseded filename was removed.
- PayFast ledger and pending-index migrations were renamed to match applied Supabase versions, while duplicate timestamped filenames were removed.
- The driver signup and internal-definer migration filenames were similarly aligned to applied database versions.

These are concrete reasons not to treat a missing current filename as proof that its database change is absent. However, the 74-commit path history and imported snapshot still do not explain all 200 live records. Some ledger entries may represent direct dashboard SQL, historical files no longer retained, follow-on invoker migrations, or other source changes; those possibilities remain hypotheses until each is tied to a commit, migration body, checksum, or live object definition.

**Next forensic step:** map each unmatched ledger record to the original source commit(s) and SQL content where recoverable, then compare the resulting effects with live schema/functions. Keep unresolved entries explicitly unresolved. Do not synthesize a migration from a name or assume a function/table exists because a similarly named migration appears in Git.


### 7.2 Historical commit-to-ledger mapping (read-only)

A targeted review of the original source repository's commit API and the live Supabase migration ledger now establishes the following migration lineage for cash and adjacent payment controls. The commit hashes below are source-history evidence; the applied status is independently checked against the current staging migration ledger.

| Migration purpose | Original source commit evidence | Live ledger name | Ledger status |
|---|---|---|---|
| Driver cash collection and deposit reconciliation | Introduced by `342328b4b0aae28510bd53d58f3c1458dcc0e166`; then modified by `3237c460f358874afa9e5eb62b9e12c7cfbdf04a`, `64cae99f0aa97274cfa3cd5d6412bfe1b5468853`, `8f14c30f6b9507bfead239584e4f69dbea3cc60b`, `cbd280adc87b32f6d23eca21d7a7de9afee913c7`, and `8052b7a6a11eacaf3814e37c6c2d49a911d389c8` | `driver_cash_collection_reconciliation` | Present |
| Paystack provider/payment-source support | `62f5e598aa4e99e131435b63e0efd3d80dd7e9ff` | `paystack_provider_support` | Present |
| Customer EFT proof and admin verification | `5b35db281fae0f97b480a9b48c329414bf9acd2a` | `customer_eft_proof_and_admin_verification` | Present |
| Harden EFT review RPCs and indexes | `5060d12e304402a118a987cdea57adcee9fd12ea` | `harden_customer_eft_review_and_indexes` | Present |
| Use booking reference for EFT | `502987c1e0342318dbb272d3abe29809db860f31` | `use_booking_reference_for_customer_eft` | Present |
| Prevent EFT confirmation after another payment method | `86d211708e785108ecfe19854afdbfbbdc7b0c48` | `prevent_eft_confirmation_after_other_payment` | Present |
| Driver delivery offers | `1e016c3a364aad60ac6b7cb41a39a6f7e0183577` | `driver_delivery_offers` | Present |
| Secure live driver locations | `d54fdc6a1ea4d2457d95d5c0b7d367bd7252e5c9` | `add_secure_driver_live_locations` | Present |
| Driver premium rewards/microloan foundation | `f00448ad4cdb67e055035974aec3adf6cb73e049` | `driver_premium_rewards_and_microloan_foundation` | Present |
| Driver 75% delivery share | `94177a777b3050e13a8230a2a156d3df736ddb4d` | `credit_driver_75_percent_on_delivery` | Present |
| Harden driver payout request concurrency | `635f1b1f7fd1220d5362259fcc0641d49c910879` | `harden_driver_payout_request_concurrency` | Present |

The cash migration history is particularly useful: it shows that the original migration was not a one-time static file. The source history records successive changes for private receipt evidence, administrator evidence review, cash-liability serialization, payout guards, authenticated-only RPC execution, and reconciliation serialization. Therefore, a forensic comparison must use the final historical file state at the relevant point in time, not just the initial migration commit.

A counterexample is `20261107210000_customer_settings_private_photos.sql`: its original-source commit `1e1a00b48ab9c4f6fc0505f1e120e97ce77ed1cb` added the file, but the live ledger lookup did **not** find the normalized migration name. The file itself was only a three-line addition in that commit. This is a concrete example of why a source file or commit is not, by itself, proof of application. Its actual effect and any differently named equivalent remain unresolved.

This mapping improves provenance for the listed historical changes, but it does not account for all 200 ledger records. It also does not prove that the current deployed function bodies are byte-identical to the historical migration results. Continue to treat every unmapped ledger entry and every source-only file separately; use live definitions and deployment records to resolve equivalence. No live database writes or schema changes were performed for this mapping.


### 7.3 Exact cash migration snapshot parity

The final historical cash-migration file at source commit `8052b7a6a11eacaf3814e37c6c2d49a911d389c8` was compared with the corresponding file in the current main staging integration branch.

- Original source path: `supabase/migrations/20261108010000_driver_cash_collection_reconciliation.sql`
- Main repository path: `source/supabase/migrations/20261108010000_driver_cash_collection_reconciliation.sql`
- Git blob SHA in both repositories: `c43b895c75a59cbd184d6337dbd2106e79e43d8d`
- Retrieved text length in both: 21,750 characters
- Exact text comparison: identical

This establishes that the main repository contains the exact final historical source snapshot for this cash migration, including the recorded follow-up edits through the reconciliation-serialization commit. Together with the matching live ledger name, it provides strong provenance that the intended cash migration snapshot is represented in Git and marked applied.

It still does not independently prove that the live database's current function definitions, triggers, indexes, and effective privileges are byte-for-byte equivalent to the result of that SQL. Those live-object comparisons remain a separate verification task. No migration was replayed and no live object was changed.


### 7.4 Live cash-object comparison against the verified migration snapshot (read-only, 2026-12-28)

A read-only catalog inspection was performed against staging project `tagkbropgzthsbjlhyvz`. It inspected function definitions and effective execute privileges, trigger definitions, named indexes, cash-table constraints/grants/RLS policies, and the two private evidence buckets. No cash rows, bank details, proof objects, or secrets were queried.

**Tables, indexes, RLS, and grants**

- All three migration tables exist: `driver_cash_receipts`, `driver_cash_clearing_ledger`, and `driver_cash_deposits`.
- All three have RLS enabled. The three active table policies are authenticated SELECT-only policies scoped to `driver_user_id = auth.uid()`.
- The migration's three named secondary indexes exist with the expected columns/order: driver plus descending creation time on the ledger and deposits, and waybill on the ledger.
- The migration's key constraints are present, including unique receipt waybill/reference, unique ledger event key, unique deposit reference, positive/non-zero amount checks, ZAR currency check, allowed channel/status checks, and the deposit/receipt/booking foreign keys.
- Table grants observed: authenticated has SELECT only; service_role has table privileges; no anon table grant appeared in the inspected role grants. RLS is enabled but not FORCE-enabled.
- Both evidence buckets exist and are private. Receipt bucket limits are 5 MiB and JPEG/PNG/WebP; deposit-proof bucket limits are 10 MiB and JPEG/PNG/WebP/PDF. Owner-folder upload/read and active-admin read policies are present.

**Live function differences from the checked-in migration**

The live definitions are not byte-identical to the migration snapshot. The following are observed differences, not evidence of an accidental regression; later source changes or separately applied migrations may explain them:

1. `record_driver_cash_receipt`: the migration snapshot allows receipt only after a delivered booking and computes the expected amount from price plus accepted assistance. The live function instead requires an accepted booking with `arrived_pickup_at`, uses `customer_total_cents` with a price fallback, and additionally checks the storage object's `owner_id` against the authenticated driver. This matches the current pickup cash-collection workflow more closely, but its later migration/commit provenance still needs to be tied to the live ledger.
2. `submit_driver_cash_deposit_proof`: the live function adds explicit active-driver/approved-driver checks and verifies storage `owner_id`; those checks are absent from the snapshot body.
3. `create_driver_cash_deposit`, `reconcile_driver_cash_deposit`, `record_driver_cash_receipt`, `submit_driver_cash_deposit_proof`, and `get_admin_driver_cash_balances`: the live security-definer functions use an empty search path with schema-qualified object references, whereas the snapshot sets `search_path = public`. The live setting is a hardening difference.
4. `credit_driver_earning_on_delivery`: the snapshot directly inserts a 75% earning-ledger event. The live trigger function delegates to `public.settle_driver_delivery_earning(new.waybill)`. Its delegated function and its full downstream effects must be reviewed before asserting earning parity.
5. `guard_driver_payout_cash_liability`: the live trigger function has additional logic recognizing a paid-to-approved reversal and a confirmed Paystack success transition. The snapshot contains a simpler guard that blocks inserts and approval/payment status updates while positive cash liability remains. The live guard still serializes by driver and checks the cash ledger, but its exception paths require dedicated tests.

The live `credit_driver_earning_after_delivery` trigger is defined on updates of `status` and `paid_at`, with a condition requiring delivered and paid. The live payout guard trigger is present on insert/update of `driver_payout_requests`. The observed live trigger definitions are therefore not identical to the trigger definitions in the checked-in migration snapshot.

**Function execute privileges**

- The four cash mutation RPCs are SECURITY DEFINER and currently executable by authenticated and service_role, not anon or PUBLIC.
- `get_admin_driver_cash_balances()` is SECURITY DEFINER and executable by authenticated and service_role, not anon or PUBLIC; the function body checks for an active admin.
- The two trigger functions are not SECURITY DEFINER. PostgreSQL reports their default PUBLIC execute privilege; these are trigger-returning functions and are not ordinary RPC entry points. Do not treat that metadata alone as proof of a callable application route.

**Assessment and next gate**

The live schema contains the expected core cash tables, indexes, constraints, RLS, grants, and private evidence controls. The live RPCs also show additional hardening and workflow evolution. However, exact lineage for those later function/trigger changes has not yet been proven from the complete migration history. In particular, trace the live changes to the pickup-state/owner checks, `settle_driver_delivery_earning` delegation, and Paystack reversal-aware payout guard to their source commits and ledger entries; then inspect the delegated earning function and compare all payout paths.

Do not replace live definitions with the older snapshot, replay the migration, or infer that a function should be reverted. Keep bank-credit uniqueness, maker/checker reconciliation, instruction expiry, and independent customer cash confirmation as separate outstanding design gaps. This was a read-only inspection; no live database writes, migration, deployment, payment, payout, notification, or APK operation occurred.


### 7.5 Fleet earning settlement and transfer-queue boundary (read-only, 2026-12-28)

The live `credit_driver_earning_on_delivery()` delegates to `public.settle_driver_delivery_earning(waybill)`. That SECURITY DEFINER function was inspected directly. It requires a delivered, paid, non-refunded booking, a driver, positive price, and a verified recipient PIN. It is idempotent against the ordinary and fleet earning keys. For an active fleet contract it calculates the platform-net share, writes fleet/driver earning ledger entries, and inserts queued rows into `public.fleet_payout_transfers` for fleet-owner and/or driver beneficiaries.

**Important cash-liability observation:** the inspected `settle_driver_delivery_earning` body does not read `driver_cash_clearing_ledger` or check that the driver's cash-held balance is zero before inserting those fleet transfer queue rows. The live `guard_driver_payout_cash_liability` trigger is attached to `driver_payout_requests`, not `fleet_payout_transfers`; a read-only catalog query found no user-defined trigger on `fleet_payout_transfers`.

The active Edge Function inventory contains the ordinary `driver-delivery-payout-worker`, `driver-payouts`, `paystack-driver-payout`, and legacy `paystack-payouts`; no specifically named fleet-transfer worker was found. The ordinary driver Paystack payout path checks the cash-clearing ledger before creating a transfer, and the legacy `paystack-payouts` POST path returns HTTP 410. These findings do not establish that a fleet transfer is currently executed or that a working fleet transfer sender exists. They do establish that the database can create queued fleet transfer records without an in-function cash-liability check, and the known driver payout guard does not cover that queue table.

**Risk classification: high-priority unresolved payout boundary.** Until the complete fleet transfer consumer path is located and proven to enforce the same authoritative zero-cash-liability rule immediately before transfer initiation, treat fleet transfer queue rows as non-payable when the associated driver has positive cash liability. Do not assume the ordinary driver payout guard protects fleet transfers. Add isolated tests for fleet percentage-share and rental models, both beneficiary types, retries, reversals, partial deposits, and concurrent cash reconciliation. No queue rows or payout records were read; no transfer or payment was initiated.


### 7.6 Fleet payout consumer and migration-source trace (read-only, 2026-12-28)

**Database consumer inventory**

A catalog search of all public-schema function bodies for `fleet_payout_transfers` returned exactly one function: `settle_driver_delivery_earning(text)`. It is SECURITY DEFINER. The existing trigger wrapper `credit_driver_earning_on_delivery()` delegates to this function. No other public database function body referenced the fleet transfer queue in the inspected schema.

The live `fleet_payout_transfers` table has RLS enabled, no user-facing policies, and only postgres/service_role table grants in the inspected role-grant view. No anon or authenticated table grant was present. The same service-role-only/no-policy pattern was observed for the related fleet tables. This is a useful access boundary, but it does not itself ensure that a trusted service-role consumer enforces cash liability.

**Edge Function consumer inventory**

The active staging Edge Function inventory contains no function whose slug includes `fleet` or `transfer`. The ordinary `driver-delivery-payout-worker` v9 source was inspected: it claims `driver_delivery_payout_queue`, loads an approved `driver_payout_requests` row with `request_source='delivery_auto'`, and initiates a Paystack transfer for that ordinary driver payout request. It does not read or claim `fleet_payout_transfers`. The other active payout-related functions are named `driver-payouts`, `paystack-driver-payout`, and `paystack-payouts`; none is identified as a fleet transfer consumer by the active function inventory. No fleet queue consumer was found in the active Edge Function list or in the inspected ordinary worker.

**Migration lineage gap**

The staging migration ledger contains applied entries:
- `fleet_owner_portal_and_split_earnings` (version `20261111221027`);
- `unify_verified_driver_delivery_earnings` (version `20261122150009`);
- `settle_driver_earnings_on_payment_confirmation` (version `20261122150124`);
- `fix_driver_earning_event_type` (version `20261122151615`).

The main integration branch contains the fleet baseline migration `20261112010000_fleet_owner_portal_and_split_earnings.sql`, but the checked-in migration directory does not contain files corresponding to the three later ledger entries above. The fleet baseline creates `credit_driver_earning_on_delivery()` with direct ledger and fleet-transfer queue logic. The live trigger wrapper instead delegates to `settle_driver_delivery_earning(waybill)`, whose body applies paid/non-refunded/verified-recipient-PIN gates and then queues the same fleet beneficiary types. This later runtime evolution is visible in the live database, but the matching later SQL migration source has not been recovered in the main repository.

**Conclusion**

The current evidence supports a narrower, precise statement: the database creates fleet transfer queue rows; no active fleet queue consumer was found; the known ordinary driver payout worker does not consume that queue; and no independent fleet transfer sender has been identified. Therefore, a current fleet payout execution path is **not established** by this audit. The queue is service-role-only and should remain treated as a non-payable ledger/queue until a specific consumer is found and its cash-liability check is proven. The absence of a consumer in the active Edge Function inventory is not proof that no external/manual service or dashboard process exists.

Before any fleet transfer worker is built or enabled, recover and check in the SQL sources for the three later applied migrations, trace the current `settle_driver_delivery_earning` definition to an exact source commit and applied ledger entry, and add an atomic zero-cash-liability check at the final transfer-claim boundary. Cover both fleet-owner and driver beneficiaries, percentage-split and weekly-rental contracts, retries, refunds/reversals, and concurrent deposit reconciliation. No transfer queue rows were read; no payment, transfer, DB write, deployment, or worker execution occurred.


### 7.7 Ordinary automatic-delivery payout queue and cash-liability gate (read-only, 2026-12-28)

A further read-only trace recovered the original-source migration for the ordinary automatic driver-delivery payout queue:

- Original source repository: `Bongat061-SwiftHaul-SA/swifthaul-sa`
- Branch: `feature/automatic-driver-payouts-staging`
- File: `supabase/migrations/20261218210000_create_automatic_driver_payout_queue.sql`
- Git blob: `5e15ff8accd3334fa65117780870457e9f5c468e`

The migration explicitly creates storage only. Its comments state that it enables no trigger, cron job, or Paystack transfer; queue processing was intended to be introduced separately after bank verification and sandbox testing. It creates `driver_delivery_payout_queue`, unique per earning and waybill, enables RLS, and restricts table access to service_role.

**Live ordinary driver queue path**

The current staging database has subsequently evolved beyond that storage-only migration. A read-only catalog trace found:

1. A ledger trigger, `enqueue_verified_paystack_delivery_payout`, creates ordinary queue rows for eligible Paystack-paid deliveries after a positive `paid-delivery:<waybill>` earning event, delivered/paid/non-refunded booking, matching driver, complete ZAR Paystack transaction, and verified recipient PIN.
2. A cash-clearing-ledger trigger, `enqueue_reconciled_cash_delivery_payouts`, runs after a `cash_deposit_reconciled` event. It serializes by driver, recalculates the driver's cash-clearing balance, and enqueues eligible cash deliveries only when the balance is exactly zero. It filters for cash payment source/method, delivered/paid/non-refunded booking, matching driver, positive ordinary earning event, and verified recipient PIN.
3. Queue insertion/status changes invoke `driver-delivery-payout-worker` through a database trigger. The trigger obtains its internal HMAC and publishable key from Vault and sends the signed queue/driver identifiers to the staging worker endpoint. If its required Vault configuration is unavailable, it moves the queue row to held.
4. The active `driver-delivery-payout-worker` is version 9. Its source requires a Paystack test secret key, validates the internal signature, and calls `claim_driver_delivery_payout_batch`.
5. The claim function serializes by driver and checks active driver account, approved onboarding/verification, current approved PrDP, zero cash-clearing balance, no open pending/approved payout request, encrypted/valid bank details, and continuing delivered/paid/non-refunded booking plus ordinary earning-ledger evidence. It reserves the batch in a `driver_payout_requests` row and moves queue rows to initiating. The worker then creates the Paystack recipient and transfer and records pending state; it does not mark a transfer paid merely because initiation succeeded.

This corrects the earlier broad uncertainty for the ordinary driver payout path: an active ordinary queue consumer exists, and the final claim boundary includes a zero-cash-liability check. This is not a claim that a live transfer was executed during this audit; no queue rows or payout records were read and no worker was invoked.

**Important scope separation**

The ordinary worker consumes `driver_delivery_payout_queue` and `driver_payout_requests`. It does not consume `fleet_payout_transfers`. The ordinary earning key it expects is `paid-delivery:<waybill>`. Fleet settlement instead creates `fleet-driver-share:<waybill>` and/or fleet-wallet entries and queues fleet beneficiary transfers. Therefore, the ordinary queue's cash-liability gate does not automatically protect fleet transfers. The fleet queue remains outside the proven consumer path described above.

The live booking trigger inventory also contains both a delivered-status wrapper and a paid-at/driver-change wrapper that call the same idempotent `settle_driver_delivery_earning(waybill)` function. The settlement function's own event-key guards prevent duplicate earning creation for the same waybill; this does not add a cash-liability guard to its fleet transfer inserts.

**Separate bank-validation observation:** the inspected v9 ordinary worker currently uses Paystack's `/bank/resolve` account-name lookup before recipient creation. That is distinct from the newer South African bank-validation remediation designed in PR #152 for other payout paths. Do not assume PR #152's bank-validation changes are present in this deployed v9 worker. This needs a separately scoped source-parity/remediation review before automatic payout is enabled beyond controlled sandbox testing.

**Updated assessment**

- Ordinary non-fleet automatic driver payout: a live queue, trigger, worker, and zero-cash-liability claim guard were found.
- Fleet-owner/driver beneficiary transfers: no fleet queue consumer was found, and the fleet settlement function still inserts fleet transfer rows without checking the driver's cash-clearing balance.
- The storage-only original migration does not explain all later live queue triggers, claim function, schema extensions, and worker wiring. Those later migration/commit sources still require provenance recovery.
- Do not create or enable a fleet transfer worker until the fleet source lineage and an atomic zero-cash-liability check at the final fleet transfer claim boundary are established.

This was a read-only review. No queue rows, payout requests, bank details, secrets, or payment records were read. No Paystack request, transfer, payment, notification, migration, deployment, or database write was performed.


### 7.8 Recovered source migrations for ordinary queue triggers and fleet baseline (read-only, 2026-12-28)

A further Git-history inspection recovered additional migration source files from the historical automatic-payout branch in the staging repository:

- Repository: `Bongat061-SwiftHaul-SA/swifthaul-sa-staging`
- Branch: `feat/automatic-driver-delivery-payouts`
- Branch head: `767501ad2a78f3498c11c025906164b0b5268253`
- `source/supabase/migrations/20261218185809_queue_verified_paystack_delivery_payouts.sql`, blob `23c75f5c5e7e364dd49c80074df0f29fdc9865e7`.
- `source/supabase/migrations/20261218190745_enqueue_cash_delivery_payouts_after_reconciliation.sql`, blob `b89235fb8ed219ed7dcb35026198286c87ac349d`.
- `source/supabase/migrations/20261218203000_allow_delivery_payout_batches.sql`, blob `350f16852f8ef24ee52f87c812db3dcca24ece24`.

The first migration creates the ordinary queue and its Paystack-paid earning-ledger trigger. Its eligibility checks include a positive ordinary `paid-delivery:<waybill>` event, delivered/paid/non-refunded booking, matching driver, complete ZAR Paystack transaction, and verified recipient PIN. It explicitly states that the migration only queues work and does not itself initiate a Paystack transfer.

The second migration creates the cash-reconciliation trigger. It takes a per-driver advisory transaction lock, recalculates the full cash-clearing ledger balance, and returns without queuing if the balance is non-zero. At zero balance, it queues only matching cash bookings that are delivered, paid, non-refunded, have a positive ordinary earning event, and have verified recipient PIN evidence. The third migration permits multiple delivery queue rows to share one payout request for a batched transfer.

The same branch contains the fleet baseline migration `source/supabase/migrations/20261112010000_fleet_owner_portal_and_split_earnings.sql`, blob `b9fceae153e6fc22d9fb88adbb886b138fcdec38`. That historical baseline creates fleet tables and a `credit_driver_earning_on_delivery()` trigger function which, on a delivered-status transition, directly writes fleet wallet entries and queued fleet beneficiary transfers. It does not check the cash-clearing ledger before those fleet queue inserts. This is historical source evidence, not proof that this is the currently deployed function body: the live staging function was separately observed to have evolved to `settle_driver_delivery_earning(waybill)` and the matching later SQL migration source remains unrecovered.

The original source repository also contains branch `feature/automatic-driver-payouts-staging` at commit `f6415d5a37a5c921e394787e9d9a48c94122c1c8`; its queue migration is the previously recorded storage-only migration. The recovered trigger migrations above are from the later staging-repository branch and help explain the ordinary queue trigger path, but they do not recover the three missing live migration sources `20261122150009`, `20261122150124`, and `20261122151615`, nor the exact source for the live claim function and worker wiring.

**Updated provenance assessment:** ordinary queue-trigger source is now partially recovered and matches the observed division between Paystack-paid and cash-reconciled queue creation. Fleet baseline source confirms that the original fleet trigger had no cash-liability guard; the current live settlement implementation still requires exact source recovery and a final-claim cash-liability safeguard. No database rows, secrets, or payout records were accessed; no worker or payment operation was invoked.


### 7.9 Live ordinary payout claim and cash-ledger sign invariant (read-only, 2026-12-28)

The live staging definitions of `claim_driver_delivery_payout_batch`, `record_driver_cash_receipt`, `create_driver_cash_deposit`, `reconcile_driver_cash_deposit`, and `enqueue_reconciled_cash_delivery_payouts` were inspected directly through read-only catalog queries.

**Ordinary payout claim boundary**

The live `claim_driver_delivery_payout_batch(p_driver_user_id, p_trigger_queue_id)` function:
- takes a per-driver advisory transaction lock and verifies that the triggering queue row belongs to that driver and remains queued;
- requires an active driver account, approved driver profile/onboarding, and a current approved PrDP;
- calculates the driver's cash-clearing ledger sum;
- holds queued items when that sum is positive;
- prevents a second pending/approved payout request, checks encrypted bank details, revalidates delivered/paid/non-refunded booking and positive ordinary earning evidence, then reserves the batch in a `driver_payout_requests` row and marks the queue items initiating.

The function's cash condition is specifically `v_cash_balance > 0`, not `v_cash_balance <> 0` or `v_cash_balance = 0`. The ordinary payout claim therefore blocks a positive liability but does not explicitly fail closed on a negative ledger sum. The cash reconciliation enqueue trigger, by contrast, returns unless the balance is exactly zero (`v_outstanding <> 0`).

**Cash ledger sign and write access**

The live `driver_cash_clearing_ledger` table has a non-zero amount constraint, but no table constraint requiring positive receipt entries or negative reconciliation entries by event type. Its allowed event types include customer receipts, deposit reconciliations, receipt reversals, and cash variance adjustments. The inspected customer receipt function inserts a positive amount; deposit creation and reconciliation reject a deposit amount greater than the current outstanding balance, and reconciliation inserts the deposit as a negative amount. Both receipt and reconciliation paths serialize by driver advisory lock.

The role grant view shows authenticated users have SELECT only; INSERT/UPDATE/DELETE are not granted to authenticated. Service_role has table mutation privileges. A catalog scan of current public functions whose definitions reference the ledger found the ordinary cash receipt/deposit/reconciliation functions, payout guards/claims, reporting readers, and queue trigger, but did not find a current public function definition containing the `cash_receipt_reversal` or `cash_variance_adjustment` event names. This is not proof that no trusted external service-role process or future migration can write such events.

**Assessment and required hardening**

The normal customer receipt and bounded deposit-reconciliation paths are designed to preserve a non-negative cash balance when used as intended. However, because the schema permits multiple non-zero ledger event types and trusted service-role writers can mutate the table, the payout claim should not rely on `balance > 0` as equivalent to `balance = 0`. Before automatic payout is considered production-ready, change the final claim gate to require exact zero (or explicitly hold on any non-zero balance), and enforce event-type/sign invariants or a reviewed adjustment workflow. Apply the same fail-closed rule to every payout path that can release funds. This is a source/design finding only; no function, grant, schema, or data was changed.

No ledger rows, customer identities, bank details, payout requests, queue rows, or secrets were read. No payment or transfer was initiated.
