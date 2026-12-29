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

## Additional source verification (2026-12-29)

A fresh read of `supabase/functions/swift-support-inbox/index.ts` on `main` confirms the findings and identifies two further details:

- `agent_claim` PATCHes by conversation ID alone and sets both `status=human` and `assigned_agent`; there is no conditional predicate protecting an existing assignee or closed status.
- `agent_send` selects only `id,status`, inserts the message, then unconditionally PATCHes the conversation to `status=human` and assigns it to the sending agent. Thus a reply can overwrite a different agent's assignment as well as create a message/state partial-failure window.
- `agent_close` PATCHes the conversation by ID alone to `status=closed`; it does not check current assignment or status before closing. Confirm whether any active agent is permitted to close any conversation, or whether close must follow the same ownership/supervisor policy.
- Customer-side `request_human` and `send` also update conversation state and insert messages in separate requests. These are separate consistency/idempotency concerns, not proof of a malicious action.

### Expanded mock-only acceptance cases

1. Two agents claim one unassigned conversation concurrently: exactly one wins; the other receives a stable conflict.
2. Agent A owns a conversation; Agent B attempts claim, send, and close: each result follows the explicitly chosen pooled-team or owner-only policy without silent reassignment.
3. A stale claim or close races with a conversation already closed: closed state remains terminal.
4. Message insert succeeds but conversation update fails: retry does not duplicate the message and the queue remains recoverable.
5. Conversation update succeeds but message insert fails: transactional behavior or a durable recovery path prevents a silent state/message mismatch.
6. Repeated request-human/send submissions with the same idempotency key produce one durable message/event.
7. Supervisor reassignment is separately authorized, reasoned, and audited.

These additions are source-review findings and test requirements only. No live support endpoint was invoked and no runtime or database change was made.

## Live staging verification (read-only, 2026-12-29)

Retrieved the deployed staging Edge Function source directly:

- `swift-support-inbox` is active at version 14. Its deployed `agent_claim` handler still PATCHes by conversation ID alone and overwrites `assigned_agent`; `agent_send` reads only ID/status, inserts a message, then assigns the conversation to the sender; `agent_close` PATCHes by ID alone to closed. The race, ownership, partial-failure, and stale-close concerns therefore apply to the deployed staging handler, not only to a repository snapshot.
- A separate `support-workspace` Edge Function is active at version 6. Its inspected actions include admin presence, internal messages, and access-request handling; it does not contain the `agent_claim` or `agent_send` chat actions. It is not evidence that the deployed chat claim/reply path has been replaced or made atomic.
- No support endpoint was invoked. These findings come from retrieved function source only.

### Release interpretation

The deployed human-chat claim/reply/close path remains a release gate. Keep the support concurrency remediation in a draft PR until an atomic claim/close policy, explicit pooled-reply versus owner-only rule, transactional message/audit behavior, and deterministic two-agent mock tests are available. Do not infer that the newer support workspace endpoint resolves the legacy chat race.
