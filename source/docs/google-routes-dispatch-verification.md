# SwiftHaul server-side Google Routes dispatch verification

## Current state

SwiftHaul already uses Google Maps JavaScript API in browser surfaces. The existing browser key is HTTP-referrer restricted and API-restricted to Maps JavaScript API. It is public by design and MUST NOT be reused by Supabase Edge Functions.

The Driver map's OSRM display fallback and browser-rendered DirectionsService route are not authoritative dispatch evidence. Browser-supplied route geometry, distance, duration, or detour values must never authorize a stacked delivery.

Stacked deliveries remain disabled in the feature branch. This is enforced both in the Edge Function and in the database acceptance RPC, so a race between the Edge Function precheck and the atomic acceptance transaction cannot bypass the temporary restriction. Single-delivery acceptance remains available.

## Provider choice

Use Google Routes API (Compute Routes) as the first server-side provider so SwiftHaul can keep one mapping ecosystem. Do not add Mapbox or another provider unless Google Routes API proves unsuitable on cost, coverage, or operational reliability.

Create a separate Google Cloud API key for server-side use:
- Enable Routes API (Compute Routes) on the SwiftHaul Google Cloud project.
- Restrict the key to Routes API only.
- Keep it out of all browser assets, source control, logs, and client responses.
- Store it as the Supabase Edge Function secret `GOOGLE_ROUTES_API_KEY`.
- Configure billing, quotas, and budget alerts. Set quota limits where available.
- Do not weaken or repurpose the existing Maps JavaScript browser key.

If the Supabase deployment environment cannot support a reliable source-IP restriction, retain API restriction, secret storage, quota controls, and key rotation; do not pretend a browser referrer restriction protects a server key.

## Adapter now present on the feature branch

The server-only adapter is `source/supabase/functions/_shared/google-routes-dispatch.ts`. It:
- Calls Google Routes API Compute Routes from server-side code only.
- Requests distance, duration, and encoded route geometry using a field mask.
- Applies an eight-second request timeout and does not expose provider response bodies.
- Rejects malformed coordinates, missing route fields, provider errors, and absent API credentials.
- Compares baseline and candidate road distance/time against two independently configured limits.
- Reads limits from `DISPATCH_MAX_EXTRA_ROUTE_METERS` and `DISPATCH_MAX_EXTRA_ROUTE_SECONDS`.
- Reads the server credential from `GOOGLE_ROUTES_API_KEY`.
- Fails closed if either limit or the server credential is missing.

Deno tests are in `source/supabase/functions/tests/google-routes-dispatch.test.ts`. The GitHub Actions run for commit `1a15c37b1d6ec5961dabcf3f9aee76b475ad12ec` passed the three-app build, browser checks, and Deno adapter tests.

**Important:** the adapter is not yet wired into `dispatch-offers`. It does not activate stacked dispatch.

## Confirmed database route data

The feature-branch migration `20261112002000_stacked_driver_delivery_capacity.sql` defines `driver_route_stops` with:
- `driver_id`, `order_id`, `stop_type` (`pickup` or `dropoff`), `sequence_order`
- `address`, `lat`, `lng`, `status` (`pending`, `arrived`, `completed`)

Rows are private to service role. Existing stop sequence is therefore available to the server and must be preserved when evaluating a new booking.

The migration `20261125000100_add_driver_online_gps_presence.sql` defines private `driver_online_locations` fields `driver_user_id`, `latitude`, `longitude`, `accuracy_m`, and `updated_at`. This is the potential route origin, but integration must enforce freshness and acceptable accuracy.

## Required integration contract

Before offering an add-on, dispatch must build both route sequences from trusted database rows:
- Baseline: fresh verified Driver location followed by every remaining route stop in stored sequence.
- Candidate: same sequence with the new pickup inserted before the new drop-off, preserving all existing stop order.
- Never accept browser-supplied route geometry, distances, durations, or detour values.
- Reject stale/missing Driver location, missing route stops, incomplete coordinates, and route sequences exceeding provider limits.
- Recheck route, capacity, Driver eligibility, and booking state at acceptance. A route verified at offer time can become stale.

The database acceptance RPC currently rejects every second active delivery until the complete verification contract is implemented. This atomic guard must not be removed merely because the Edge Function has checked a route. The acceptance migration deliberately calls `public.driver_can_accept_work(p_driver_user_id)` so the established eligibility policy—including its narrowly allowlisted staging test-driver behaviour—is preserved. Do not replace that helper with a blanket `verification_status = 'approved'` check, and do not broaden the helper's allowlist. The RPC retains invoker security, an empty search path, and a service-role-only execute grant.

The route provider result must not expose the Driver's live location or other customers' stop details to a Customer.

## Detour policy

Do not hard-code a commercial detour allowance based on straight-line kilometres. Store explicit, Admin-configurable limits for both additional road distance and additional driving time. Require both limits to be configured and enabled before stacked dispatch can be activated. Record baseline/candidate values, provider, calculation timestamp, and decision reason for audit.

A candidate is eligible only when all configured limits pass. Fail closed when no route, no fresh Driver location, provider timeout, quota/billing error, or incomplete stop sequence occurs. Do not silently fall back to OSRM or straight-line geometry for acceptance.

## Route-plan builder now present

`source/supabase/functions/_shared/dispatch-route-plan.ts` builds a deterministic plan from service-role database rows. It requires a GPS fix no older than 90 seconds, a reported accuracy of 50 metres or better, complete coordinates for every remaining stop, and unambiguous stored stop ordering. It preserves every existing stop in sequence and uses a conservative append-only policy: the new pickup then drop-off are added after all existing remaining stops. It rejects plans that exceed the adapter's 26-point bound. This avoids combinatorial route permutations and caps each verification at two Google Routes API calls (baseline and candidate).

The append-only policy is deliberately conservative and may not be commercially optimal; it must be reviewed against customer ETAs and Driver workflow before activation. The helper is currently unit-tested but is not yet wired into `dispatch-offers` or the acceptance RPC. The acceptance RPC continues to reject stacked deliveries.

## Remaining rollout

1. Create and restrict the separate server-side Google Routes API key; store it as the Supabase Edge Function secret.
2. Wire service-role reads of GPS presence and ordered route stops into the route-plan builder; reject any active booking whose remaining stops are missing or incomplete.
3. Add Admin-configurable distance/time thresholds and a separate disabled-by-default feature gate.
4. Persist a short-lived server-created verification snapshot tied to Driver, offer, route-stop IDs/order, GPS timestamp, and the candidate booking; acceptance must validate that snapshot atomically against current database state.
5. Implement offer-time and acceptance-time verification without weakening the atomic database acceptance boundary.
6. Add dispatch integration tests for stale GPS, GPS accuracy, missing stops, stop ordering, API quota/timeouts, capacity, and concurrent acceptance.
7. Test against representative Johannesburg routes; inspect geometry, road distances, and durations.
8. Keep stacked offers disabled until Driver/Admin UI and end-to-end tests pass.

## Explicit non-goals

This work does not authorise a new provider subscription, billing change, production secret change, Supabase deployment, live dispatch activation, or GitHub Pages deployment. It does not change the existing single-delivery dispatch flow.


## Atomic verification-record protocol (design; not yet implemented)

A route decision is not reusable merely because it was valid when an offer was first created. The server must persist a short-lived proof and the acceptance transaction must consume it against the exact current state.

### Proof contents

The proposed private record is tied to one Driver and one delivery offer and contains:
- the offer ID, Driver user ID, and candidate waybill;
- provider identifier, verification timestamp, expiry timestamp, and final decision;
- baseline and candidate road distance and duration, plus additional distance/time and the exact configured limits used;
- the Driver GPS latitude/longitude, accuracy, and exact `updated_at` timestamp used as route origin;
- an ordered snapshot of every remaining route stop, including stop ID, waybill/order ID, stop type, sequence, latitude, longitude, and status;
- the new booking's pickup/drop-off coordinates and the append-only candidate sequence.

The record must be inserted only by service-role server code. Enable RLS, revoke table privileges from `anon` and `authenticated`, and grant only the service role. Do not accept proof contents, route metrics, decision flags, or verification IDs as trusted client-generated data.

### Acceptance transaction

The acceptance RPC must take the verification record ID as an explicit argument for an add-on acceptance. Within one transaction it must:
1. Lock the Driver profile row, offer row, and candidate booking row; retain the approved/online/account/payment/counter-offer/cargo/PrDP eligibility checks.
2. Lock the current Driver GPS row and all remaining route-stop rows in deterministic order.
3. Recompute the active delivery count and capacity under the Driver lock.
4. Require a non-expired, passing proof whose Driver, offer, and waybill exactly match the acceptance request.
5. Compare the current GPS timestamp, accuracy, coordinates, and complete ordered route-stop snapshot with the proof. Any changed, missing, completed, or newly added stop invalidates the proof.
6. Confirm the candidate booking pickup/drop-off coordinates still match the proof.
7. Confirm the stored limits are still the enabled Admin-approved limits and the feature gate remains enabled.
8. Mark the proof consumed and perform the booking assignment, route-stop insertion, offer acceptance, and sibling-offer cancellation in the same transaction.

A failed check must raise a stable rejection code and make no assignment. The three-argument legacy RPC must continue to reject all add-on acceptances; only the new proof-requiring path may eventually accept them. Both RPCs must remain service-role-only. Do not add a default-null proof argument that would accidentally preserve an unverified call path.

### Concurrency and freshness

The Driver profile row is the serialization lock for all acceptance attempts. Every code path that mutates a Driver's route stops or active booking assignment must use the same lock discipline; otherwise a concurrent route change could race the snapshot comparison. Lock GPS and route-stop rows before comparing them. Use a short proof lifetime (initial target: 45 seconds, subject to offer expiry and real API latency) and consume each proof once. If the API call takes too long, the GPS changes, the offer expires, or the route changes, rebuild and verify; never extend the old proof.

### Implementation boundary

Before adding the table or changing RPC signatures, inspect the actual offer-table migration and all acceptance call sites to confirm status constraints, foreign keys, and argument use. The current Edge Function calls the three-argument RPC and still has explicit stacked-delivery rejection. The route planner and Google adapter remain helper modules only: neither currently creates a proof nor authorizes an offer. Keep stacked delivery disabled until the offer lifecycle can create, attach, and atomically consume a proof, and until concurrency tests cover all route-stop writers.


## Route-writer audit — additional blocker identified

The current feature branch has more than one way to change a Driver's active route:

- `dispatch-offers` calls the three-argument `accept_driver_delivery_offer` RPC for Driver acceptance. Its Edge Function rejects a second active delivery before calling the RPC.
- `dispatch-operations` has a separate Company Admin `assign` action. It updates `customer_bookings` directly, then separately upserts pickup/drop-off rows into `driver_route_stops`. This is not one database transaction and does not acquire the Driver profile lock used by the acceptance RPC.
- `dispatch-operations` also changes existing route-stop status as Drivers arrive, collect, and complete deliveries. These updates can change the exact stop snapshot used by a route proof.
- The admin assignment path intentionally supports a narrowly allowlisted staging test-driver/customer exception. That exception must remain scoped to its existing database eligibility helper; it must not be turned into a general production stacking bypass.

### Consequence

A route-proof design that locks only the Driver profile and current stop rows is not yet race-safe while Company Admin assignment can update a booking and insert route stops outside the same transaction/lock discipline. A new stop can appear between the acceptance snapshot check and assignment, or an Admin assignment can change the active booking count without first acquiring the Driver lock.

### Required change before route proofs can authorize add-ons

Move normal Company Admin assignment into a single service-role-only database RPC that:
- locks the target Driver profile first, then the booking and relevant offer/route state in a consistent order;
- rechecks account/Driver eligibility, payment/counter-offer state, vehicle compatibility, capacity and current active count inside the transaction;
- preserves the existing allowlisted staging test assignment path and its explicit exception without weakening production checks;
- assigns the booking and inserts both route stops atomically;
- returns a structured result for the Edge Function to send notifications only after commit.

All route-stop writers must follow a consistent serialization contract. Driver progress updates must not bypass the lock/snapshot protocol. The acceptance RPC must acquire the same route-change serialization lock before reading the snapshot, then lock current GPS and stop rows in deterministic order. Consider a per-Driver advisory transaction lock (with a stable key derivation and documented collision handling) shared by acceptance, admin assignment, and route mutation RPCs; do not rely on a lock taken only by one caller. Route-stop row locks alone do not prevent phantom inserts. A practical PostgreSQL implementation is `pg_advisory_xact_lock(pg_catalog.hashtextextended(p_driver_user_id::text, <fixed-versioned-seed>))`. The UUID text and fixed seed make the key deterministic across callers and deployments. A 64-bit hash collision can only serialize two unrelated Drivers unnecessarily; it must never be used as an authorization check or as a substitute for validating the Driver UUID. Version and centralize the seed/helper so every writer uses exactly the same derivation. Acquire this advisory lock before row locks, then use a consistent row-lock order (Driver profile, booking/offer rows, GPS row, route stops ordered by stable ID) to reduce deadlock risk. This is a proposed contract, not yet implemented.

Until the normal Admin assignment path and route-progress writers follow that contract, stacked delivery remains disabled even if Google Routes API returns a passing detour result.


## Transactional Admin assignment milestone — implemented on the feature branch

Migration `20261219120000_atomic_admin_dispatch_assignment.sql` introduces the shared `public.lock_driver_dispatch_route(uuid)` transaction-lock helper and updates both Driver offer acceptance and Company Admin assignment to acquire it before row locks. The helper derives a deterministic 64-bit advisory key from the Driver UUID text and a fixed versioned seed. Hash collisions can only serialize unrelated Drivers unnecessarily; they are not used for authorization.

Company Admin assignment now calls the service-role-only `dispatch_assign_booking_atomic(text,uuid,uuid)` RPC. Within one database transaction it validates the active Admin/dispatcher actor, locks the Driver and booking, rechecks the established staging allowlist, production approval/account/onboarding eligibility, capacity, and booking/counter-offer state, then assigns the booking, inserts both route stops, and writes the assignment audit event. The Edge Function sends notifications only after the RPC returns successfully.

The staging exception remains delegated to `staging_driver_test_job_eligible`; no broad exception or profile mutation was introduced. For non-staging production assignments, the RPC now rejects any existing active delivery until road-route verification is available, even if the Driver profile permits stacking. Driver offer acceptance has the same fail-closed rule.

CI now has static guards for the shared lock, the transactional Admin RPC, its service-role-only grant, the staging helper, and removal of the previous split Admin assignment writes.

### Still outstanding — do not activate stacked delivery

The Driver progress actions in `dispatch-operations` still update booking milestones and route-stop statuses through separate calls. Failed-delivery reassignment also uses a separate atomic RPC whose lock discipline has not yet been audited. These writers must be moved onto the same lock protocol and transaction boundary before route snapshots can be considered race-safe. The current milestone therefore improves Admin assignment atomicity but does not complete the route-writer audit. Stacked delivery remains disabled for production.


## Detailed Driver route-writer audit — current branch snapshot

The remaining Driver-side writes in `source/supabase/functions/dispatch-operations/index.ts` were inspected. They still use direct service-role table updates rather than the shared per-Driver transaction lock:

| Driver action | Current writes | Route-snapshot impact |
|---|---|---|
| `arrive_pickup` | Uses `driver_dispatch_progress_atomic` to update arrival timestamp, event and pickup-stop status together | Serialized by the shared Driver route lock |
| `arrive_dropoff` | Uses `driver_dispatch_progress_atomic` to update arrival timestamp, event and drop-off-stop status together | Serialized by the shared Driver route lock |
| `pickup` | Uses `driver_dispatch_progress_atomic` to update booking status, event and pickup-stop completion together | Serialized and atomic |
| `fail` | Uses `driver_dispatch_progress_atomic` to update failure state/event and remove failed-job route stops together | Serialized and atomic |
| `complete` | Uses `driver_dispatch_progress_atomic` to lock proof, verify recipient PIN, update proof/booking/event and complete the drop-off stop together | Serialized and atomic; PIN attempt lockout and proof verification remain enforced |
| `failed_delivery_reassign` | Calls `reassign_failed_delivery_atomic`; the replacement RPC now acquires old- and new-Driver route locks in deterministic UUID order and commits booking, route-stop and audit changes together | Covered by the shared route lock and database-side eligibility/capacity checks |

The Edge Function still performs prechecks to provide useful user-facing errors, but those checks are not the concurrency boundary. Failed-delivery reassignment now repeats replacement Driver eligibility, active count and capacity checks inside its transaction. The Driver progress actions have now been moved onto the same transactional lock protocol.

### Safe implementation boundary

Do not add a route-proof table or enable stacked dispatch yet. Before implementing replacement RPCs, inspect the exact definition and grants of `reassign_failed_delivery_atomic`, all relevant table constraints/triggers, and the complete booking/route-stop schema. Then move each action above to a service-role-only transaction RPC that obtains `lock_driver_dispatch_route(driver_user_id)` first, locks rows in a consistent order, rechecks the expected booking state and Driver ownership, updates booking + route stop + audit event atomically, and returns a structured result. Preserve the existing recipient PIN, proof-of-delivery, failed-delivery reason, and staging test-driver rules without weakening them.

The current Driver screen and Company Admin interface do not need redesign for this work. The Edge Function retains the existing action names and success response shapes so the existing screens continue to work.

### Failed-delivery reassignment milestone — implemented on the feature branch

Migration `20261219130000_atomic_failed_delivery_reassignment_route_lock.sql` replaces the existing reassignment RPC with an invoker-security, empty-search-path, service-role-only transaction. It:
- acquires the previous and replacement Driver advisory route locks in deterministic UUID order, preventing lock inversion across concurrent cross-reassignments;
- locks the replacement Driver profile and failed booking before mutation;
- rechecks active Admin/dispatcher authority, replacement Driver approval, online eligibility, active account, `driver_can_accept_work()`, payment/refund eligibility and current capacity inside the transaction;
- rejects any replacement Driver who already has an active delivery until road-route verification is implemented, regardless of the profile's stacking preference;
- updates the booking, moves/resets its existing pickup/drop-off route-stop rows, and records the reassignment audit event in one transaction.

The Edge Function keeps the existing `failed_delivery_reassign` action and request/response shape. It now maps the database capacity and stacked-delivery guards to conflict responses rather than generic server errors. The existing Admin screen does not need to change.

CI now checks that the reassignment RPC uses both route locks, row locking, the established Driver eligibility helper, the fail-closed stacked guard, invoker security, an empty search path and a service-role-only execute grant.

At the time of the initial route-writer audit, Driver progress actions (`arrive_pickup`, `arrive_dropoff`, `pickup`, `fail` and `complete`) still performed booking and/or route-stop mutations through separate requests. The subsequent transactional Driver progress milestone below resolves that gap. Do not create route proofs or activate stacked delivery until the full transaction set is validated and concurrency-tested.

No Driver or Company Admin interface redesign is part of this work. The existing action names and response shape are retained.


### Transactional Driver progress milestone — implemented on the feature branch

Migration `20261219140000_atomic_driver_dispatch_progress.sql` adds the service-role-only `driver_dispatch_progress_atomic` RPC. The existing Driver actions (`accept`, `arrive_pickup`, `pickup`, `in_transit`, `arrive_dropoff`, `fail`, and `complete`) now call this RPC instead of making separate booking and route-stop writes.

Every transition acquires the shared per-Driver advisory lock, locks the Driver profile and booking, then locks that booking's route stops in stable ID order. The transaction validates Driver ownership and account state, preserves the narrow staging eligibility helper for acceptance, and commits the booking milestone, route-stop change and status event together.

Completion retains proof-of-delivery and recipient PIN checks. PIN attempts and the 15-minute lockout are updated transactionally; proof verification, delivered status, drop-off completion and the audit event commit together. Failed deliveries have their route stops removed from the active route; the existing failed-delivery reassignment RPC can recreate them for the replacement Driver.

The Edge Function keeps its existing action names and success response shapes. Customer notifications and recipient OTP notification are sent only after the transaction succeeds. CI now checks that Driver progress uses the RPC and no longer directly updates route-stop rows from the Edge Function.

### Remaining verification before route proofs

The shared-lock protocol now covers Driver offer acceptance, Company Admin assignment, failed-delivery reassignment and Driver progress. However, this milestone has not yet been exercised against a live/staging database, and no Supabase deployment has been made. Run migration validation and end-to-end concurrency tests against an isolated staging database before relying on these RPCs. Stacked delivery remains disabled. Do not create route proofs or activate stacked dispatch until these tests, route snapshot invalidation checks and full dispatch offer integration are complete.


### Isolated database validation milestone — test harness added

The staging database was inspected read-only before preparing validation. The deployed migration history currently ends on 18 December 2026; none of the new 19 December route-lock/progress migrations are deployed. The live schema confirms the booking, Driver, proof, event and route-stop columns used by the proposed RPCs, including the unique (order_id, stop_type) route-stop key. No schema, function, Edge Function or data changes were made to the live project.

A disposable PostgreSQL 17 CI job now builds a minimal contract-test schema and applies the four dispatch migrations in order. Its assertions cover:
- Driver offer acceptance and sibling-offer cancellation;
- Admin assignment and the database-side non-cash payment guard;
- failed-delivery reassignment and moving both route stops;
- the complete Driver progress sequence;
- rejection of proof uploaded by a different Driver;
- incorrect recipient PIN accounting followed by valid PIN completion;
- the narrow staging test-Driver/customer allowlist boundary; and
- service-role-only RPC grants.

A separate two-session PostgreSQL test also holds one Driver's advisory transaction lock while checking that a second session for the same Driver waits and a different Driver proceeds independently.

This harness validates SQL compilation and transaction behavior against a controlled schema, not full parity with the hosted staging database. Hosted staging remains unchanged. The disposable CI job must pass before requesting an isolated Supabase development branch or any hosted migration validation.


### Single-use road-route proof — feature-branch implementation

Migration `20261219150000_single_use_stacked_route_verification.sql` adds a private, service-role-only `driver_route_verifications` table and a four-argument offer-acceptance RPC. The existing three-argument RPC remains as a compatibility wrapper, but it cannot accept a second active delivery without a proof.

When a Driver explicitly accepts an add-on offer, `dispatch-offers` now:
1. Rechecks the Driver's online state, stacking preference, capacity, booking payment/counter-offer state and cargo completeness.
2. Reads the Driver's current online GPS and all remaining route stops using the service-role client.
3. Builds an append-only route plan; it preserves all current stop order and rejects stale/inaccurate GPS, invalid coordinates, ambiguous sequence, or a drop-off ordered before its pickup.
4. Calls the server-only Google Routes adapter for baseline and candidate road distance and duration.
5. Stores an approved proof with the exact GPS epoch/accuracy, Driver coordinates, complete ordered stop snapshot, new booking coordinates, provider metrics and configured detour limits. The proof expires after 45 seconds.
6. Calls the database RPC with the proof ID.

Inside the same transaction that assigns the booking, the RPC locks the Driver route, Driver profile, offer, booking, proof, GPS row and current route stops. It compares the full stored snapshot with current database state, rechecks capacity and Driver eligibility, consumes the proof once, creates both route stops, updates the offer and records the audit event. Any changed GPS, route stop, booking coordinate, expired proof, missing proof or reused proof fails closed.

The legacy single-delivery path remains compatible. No browser UI files were changed. Stacked offers are not generated unless the server-side Google Routes key and both detour thresholds are configured; even then, the route is checked again at acceptance. The key has not been configured in this project, so stacked acceptance remains unavailable until that separate secret/configuration step is completed and hosted validation is approved.

The disposable PostgreSQL contract suite now also tests: no proof means no stacking; a valid proof authorizes one stacked acceptance and is consumed; and a GPS update after verification invalidates the proof before assignment. The same-Driver advisory-lock concurrency test remains part of CI.


### Combined cargo-capacity safety gate

A separate read-only schema check confirmed that the hosted `vehicle_classes` table currently stores only `vehicle_type`, `max_concurrent_orders` and `updated_at`; it does not define payload weight or usable cargo-bay dimensions. A Driver's physical-capacity checkbox and a complete measurement for the new parcel do not prove that the combined load fits the vehicle.

For that reason, route verification alone does not activate stacking. Route-proof rows default `cargo_capacity_verified=false`; the acceptance RPC rejects them until a trusted cargo-capacity verification exists. The Edge Function also withholds add-on offers unless `DISPATCH_STACKED_CARGO_VALIDATION_ENABLED=true`, in addition to the Google Routes key and detour thresholds. This environment flag is not enabled, and the Edge Function deliberately records cargo verification as false. The next required milestone is the Driver cargo measurement / combined-load validation and its trusted server-side proof. Do not enable this flag before that system and its vehicle payload limits have been implemented and tested.
