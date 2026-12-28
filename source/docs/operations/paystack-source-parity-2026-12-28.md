# Paystack Edge Function source parity — 2026-12-28

This branch synchronizes two Paystack Edge Function sources from the connected Supabase staging project into the repository's existing `source/supabase/functions` tree. It does not deploy functions or change the live project.

## Snapshot and comparison

| Function | Live staging version | Source-control action |
|---|---:|---|
| `paystack-webhook` | 42 | Updated repository file to the deployed source snapshot |
| `driver-delivery-payout-worker` | 9 | Added the missing deployed worker source |
| `paystack-driver-payout` | 27 | Existing repository source matched the live source byte-for-byte |
| `driver-payouts` | 41 | Existing repository source matched the live source byte-for-byte |
| `paystack-page-checkout` | 24 | Existing repository source matched the live source byte-for-byte |
| `driver-membership-checkout` | 24 | Existing repository source matched the live source byte-for-byte |

Deployed source SHA-256 values from the Supabase function inventory:
- `paystack-webhook`: `e3a86fbe70abc3e00115ddc2991f6bbdbba11d75b1c261b4539faea873da3ba3`
- `driver-delivery-payout-worker`: `b5c1df9fe268c88ab673e69221ab53112586ba70b811927a3cc0a4e122bedfb4`

The webhook drift was substantive: the deployed v42 source updates the automatic delivery payout queue to `paid`, `failed`, or `reversed` alongside the transfer record. The repository snapshot did not contain those queue-state updates. This branch restores the deployed behavior in source control; it does not introduce new runtime behavior to the live service.

## Database migration lineage warning

The staging Supabase migration ledger reported 200 applied migrations. The repository tree on the integration base contained 121 SQL files under `source/supabase/migrations`. Their migration identifiers and names are not a one-to-one match: many applied entries have timestamp/name variations, and numerous ledger entries do not have a direct filename match.

Do not infer that the missing filename is safe to replay, and do not apply or recreate migrations based only on this count. A separate migration-lineage reconciliation must compare SQL definitions, database catalog state, migration history and deployment records before adding any DDL.

## Security findings remain open

This source sync does not fix the Paystack issues documented in the separate security remediation plan:
- The delivery payout worker uses `/bank/resolve` for ZA/ZAR, which must be replaced with the supported ZA validation flow and fail-closed manual review for unsupported banks.
- The manual payout path creates a transfer recipient without the same bank-account verification gate.
- The webhook currently verifies the legacy `x-paystack-signature` only and has no timestamp freshness or durable event-level replay/deduplication protection.
- The staging webhook needs an explicit test-key/mode guard.
- The worker calls `verify_swifthaul_delivery_payout_signature` through an anon-key client although the RPC is a SECURITY DEFINER function with unnecessary anon execute permission.

## Safety boundary

- Snapshot only; no secrets or credentials copied.
- No SQL migration or DDL was created or applied.
- No Edge Function deployment, secret read/rotation, webhook replay, payment, refund, recipient creation, transfer or payout was performed.
- This branch is not an instruction to deploy. Runtime remediation must be reviewed and tested separately before any approved staging deployment.
