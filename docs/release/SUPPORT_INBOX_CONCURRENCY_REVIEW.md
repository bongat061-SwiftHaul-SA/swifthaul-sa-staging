# Human support inbox concurrency and ownership review

**Status:** Draft safety review — no runtime, database, or customer-facing changes.

## Source reviewed

Checked `supabase/functions/swift-support-inbox/index.ts` on the main branch on 2026-12-29.

## Findings

1. The `agent_claim` action reads the conversation ID, then PATCHes the row by ID alone, setting `status=human` and `assigned_agent=agent.id`. It does not condition the update on the prior status or assignment. Two agents can therefore race and the later PATCH can overwrite the earlier assignment.
2. The claim handler does not distinguish an unassigned waiting conversation from a conversation already assigned to another agent.
3. The `agent_send` action reads only `id,status`, rejects missing/closed conversations, inserts an agent message, then PATCHes status and assignment. It does not verify that the sender owns the assignment. This may be intentional pooled-team support, but the product policy must be explicit.
4. The message insert and conversation update are separate REST requests. A partial failure can leave a message without the matching conversation state update, or vice versa.
5. The reviewed handler does not establish an atomic audit event for claim conflicts or assignment changes.

## Required safe behavior

- Claim must be an atomic compare-and-set operation: succeed only when the conversation is claimable under the agreed policy, and return a conflict if another agent has already claimed it.
- Preserve the existing assignee when a competing claim loses. Do not allow silent last-writer-wins reassignment.
- Define whether agents may reply to pooled conversations or only their own assigned conversations. Enforce the chosen rule server-side, not only in the UI.
- If supervisors may reassign, provide a distinct privileged action with a reason and an immutable audit record.
- Store message creation, assignment/status update, and audit event transactionally where feasible. Use an idempotency key for retryable message submissions to prevent duplicates.
- Ensure closed conversations cannot be reopened by a stale agent action.
- Return stable conflict codes so the UI can refresh the queue and show the current assignee without sending duplicate replies.

## Implementation prerequisites

1. Inspect the live staging table constraints, RLS policies, RPCs, triggers, and migration ledger read-only.
2. Confirm whether a suitable atomic claim RPC already exists. Do not assume a new migration is safe until migration lineage is reconciled.
3. Decide pooled-reply versus assignment-owner-only policy with the support workflow owner.
4. Add concurrency tests with two distinct agent identities and a deterministic race barrier.
5. Add tests for already-assigned, closed, supervisor reassignment, message retry, and message/state partial-failure scenarios.
6. Use a test sink only. Tests must not send real email, WhatsApp, SMS, or customer notifications.

## Release gate

Do not deploy this handler or apply a database migration as part of the review. Keep human support operational changes behind a draft PR until atomic claim, assignment policy, auditability, and concurrency tests are demonstrated.
