# Dispatch exception source review

**Status:** Read-only source review and implementation gates. No runtime, database, provider, messaging, notification, or deployment changes.

## Evidence reviewed

On 2026-12-29, reviewed the checked-in main-branch source and the deployed staging Edge Function:

- `source/supabase/functions/dispatch-operations/index.ts`
- `source/supabase/functions/dispatch-offers/index.ts`
- Deployed staging `dispatch-operations` version 84
- Deployed staging `dispatch-offers` version 59

The dispatch operations source and deployed version were reviewed for supported actions and exception behavior. This is not an end-to-end test and does not establish successful customer communications.

## Current supported flow

The dispatch operations endpoint currently exposes these relevant driver actions:

- Accept an assigned delivery.
- Confirm arrival at pickup and drop-off.
- Move through pickup and in-transit status.
- Fail an active delivery with a free-text reason.
- Complete delivery after proof-of-delivery and recipient PIN checks.

The dispatcher path includes failed-delivery reassignment. The reassignment flow has eligibility, capacity, payment/refund, and stacking safeguards documented in the operational readiness review.

## Gaps requiring controlled implementation

### 1. Driver cancellation is not a dedicated action

No driver-initiated cancellation action was found in the reviewed dispatch endpoint. A generic failure action is not a safe substitute for cancellation because cancellation before pickup and abandonment after custody begins have different operational and customer consequences.

Required policy and behavior:

- Before pickup: allow a controlled cancellation request with a required reason and a conditional state transition; release the assignment and route stops only after the transition succeeds.
- After pickup: do not treat this as ordinary cancellation. Require a custody-safe exception path, preserve parcel custody, record location/evidence as appropriate, and route to dispatcher resolution or approved return/reassignment.
- Prevent cancellation after delivery, refund, or another terminal state.
- Make retries idempotent and record actor, reason, previous/new status, and timestamp.

### 2. Delay and revised ETA are not represented

No structured delay or ETA action was found. Customer milestone messages cover assignment, driver acceptance, pickup, in-transit, arrival, and completion, but do not provide a dedicated delay lifecycle.

Required behavior:

- Driver submits a delay reason code and a proposed ETA; dispatcher can confirm or amend it.
- Validate ETA format and prevent implausible or stale updates.
- Persist an auditable event and customer-visible status before attempting communication.
- Use an idempotent outbox for in-app, push, email, and opted-in messaging.
- Avoid repeated messages for unchanged ETAs; coalesce rapid updates and rate-limit notifications.
- Do not expose driver private location or continuous tracking as a side effect.

### 3. Recipient/customer unavailable is not a structured exception

The failure action accepts free text, but no dedicated reason code or structured recipient-unavailable workflow was found.

Required behavior:

- Use controlled reason codes, including recipient unavailable, access blocked, unsafe delivery location, customer unavailable, and other (with bounded explanation).
- Capture contact attempts and safe next action without exposing recipient personal data.
- For recipient unavailable, preserve custody and require dispatcher instructions for wait, reschedule, return, or reassignment.
- Distinguish a delivery failure from a driver cancellation and from a customer cancellation/refund request.

### 4. Failure notifications need a durable event path

The reviewed driver `fail` action records the failure status/reason but does not show a direct customer milestone notification call in that action branch. Do not assume a failure notification is delivered merely because other milestones notify customers.

Required behavior:

- Commit the failure event and a notification-outbox record atomically.
- Deliver only after the state transition commits.
- Use idempotency keys per waybill, event type, and event version.
- Retry transient provider failures without repeating the status transition.
- Surface notification failure in Company Admin for manual follow-up.
- Keep SMS/WhatsApp opt-in and channel preferences authoritative.

### 5. Reassignment and custody safeguards

Preserve existing failed-delivery reassignment safeguards. Add explicit tests for custody state, proof and cash/payment state, driver eligibility, vehicle capacity, active work, and route-stop cleanup. A failed reassignment must not leave a booking assigned to an ineligible driver or silently discard the original failure reason.

## Required automated tests

Use mocked providers and a controlled notification sink only. No real email, SMS, WhatsApp, push, payment, refund, or transfer calls.

1. Driver cancellation before pickup succeeds once; duplicate request is idempotent.
2. Cancellation after pickup is rejected by the ordinary cancellation path and routed to custody-safe handling.
3. Cancellation races with pickup, completion, refund, or reassignment; exactly one valid transition wins.
4. Delay submission with valid/invalid ETA, stale ETA, duplicate event, and rapid repeated updates.
5. Recipient unavailable records structured reason, contact attempt, custody state, and dispatcher follow-up.
6. Failure status and outbox record commit atomically; simulate outbox/provider failure and retry.
7. Duplicate and out-of-order notification delivery does not create duplicate customer messages.
8. Reassignment preserves failure reason and verifies driver eligibility, vehicle capacity, route stops, payment/refund state, and custody.
9. Customer/recipient-facing content contains no private driver location or unnecessary personal data.
10. Audit records capture actor, timestamp, reason, previous/new state, and correlation/idempotency key.

## Release gate

Keep dispatch volume on HOLD until these exception paths have source-level tests, staging acceptance evidence, and reviewed customer communications. No live implementation, migration, deployment, or real notification is authorized by this review.

## Live staging verification (read-only, 2026-12-29)

Retrieved deployed staging `dispatch-operations` version 84 directly and compared the exception path with the reviewed source:

- The deployed driver `fail` action accepts statuses `accepted`, `picked_up`, and `in_transit`, requires a free-text reason, calls `setStatus("failed", reason)`, and returns. It does not call the customer milestone notification helper in that branch.
- The endpoint has customer milestone notification helpers for other lifecycle events, including driver acceptance and in-transit. Those direct provider calls (notification dispatch, push, and email) are not a durable outbox and must not be copied into automated tests.
- The completion path requires drop-off arrival, proof of delivery, and a four-digit recipient PIN; it records PIN verification on the proof record before the booking is completed. Preserve this ordering and its retry safety when implementing exceptions.
- The deployed function is active at version 84. This confirms the review is not merely a stale source-tree observation, but it is not evidence of end-to-end delivery or device acceptance.

### Additional test requirements

11. A failure action from each allowed status writes the correct audit/status record but does not pretend a customer notification was delivered.
12. A failure after pickup preserves a custody-required state and cannot be converted into a pre-pickup cancellation.
13. The completion/POD path remains idempotent when proof PIN verification succeeds but a later completion write must be retried.
14. Notification-outbox failure is simulated independently of status persistence; no real notification provider is called.

This is a live-source evidence update only. No dispatch action was called, no customer/driver message was sent, and no booking or delivery record was changed.
