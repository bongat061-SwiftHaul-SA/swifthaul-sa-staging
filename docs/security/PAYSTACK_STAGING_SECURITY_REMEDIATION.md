# Paystack staging security remediation plan

**Status:** design and test plan only. This document does not change deployed Supabase functions, database permissions, Paystack dashboard settings, or payment credentials.

## Scope and release boundary

The 2026-12-28 read-only review of the active `swift-haul-sa-staging` Supabase project identified safeguards already present and several changes required before live money movement. The active Edge Function source was inspected through Supabase and compared with the repository's existing `source/supabase/functions` tree. The repository already contained matching source for `paystack-driver-payout`, `driver-payouts`, `paystack-page-checkout`, and `driver-membership-checkout`; however, the deployed `paystack-webhook` v42 had drifted from the checked-in version, and the deployed `driver-delivery-payout-worker` v9 was missing from the repository. PR #151 separately synchronizes those two sources. This PR records the remediation contract and test gates; it does not claim the deployed functions have been fixed.

Keep this work separate from the Customer/Driver/Admin Firebase and FCM integration PR. No payment, refund, recipient creation, transfer, payout, webhook replay, secret read/rotation, SQL write, migration application, or deployment is authorized by this document.

## Priority 0 — South African bank-account validation before payout

The current automated delivery payout worker attempts Paystack account resolution for South African bank accounts. Paystack's South African flow does not support the generic account-resolution endpoint; use the South Africa bank-validation flow only for banks Paystack currently reports as supported.

Required implementation:
1. Determine the country and currency from server-controlled payout context; do not trust client-supplied country/currency.
2. For ZA/ZAR, check Paystack's supported-bank list and call the ZA bank-validation endpoint with the required account/bank fields only when supported.
3. Treat validation as a verification result, not proof that the driver is entitled to the funds. Require account-holder matching against the verified driver payout profile.
4. If a bank is unsupported or validation is unavailable, place the payout into a blocked/manual-review state. A documented, authorized manual exception must be recorded before any recipient creation or transfer.
5. Apply the same gate to both automated and manual payout paths. No code path may create a recipient or transfer funds from unverified bank details.
6. Never log full account numbers, identity numbers, validation payloads, or bank credentials. Store only the minimum verification outcome, provider reference, timestamp, and reviewer/audit metadata required for control evidence.
7. Account for Paystack's published fee for successful ZA validation and avoid repeated validation without a reason.

Required tests:
- Supported bank + matching account holder -> eligible for the next payout control.
- Supported bank + mismatched account holder -> blocked.
- Unsupported bank -> manual review; no recipient or transfer call.
- Validation API timeout/error -> retryable blocked state; no recipient or transfer call.
- Manual payout and worker payout both enforce the same gate.
- Client attempts to override country, currency, amount, verification status, or recipient -> rejected.

## Priority 0 — webhook authentication, replay protection and event ordering

The staging webhook currently verifies the legacy `x-paystack-signature` HMAC-SHA512 header, but does not apply timestamp freshness/replay protection or event-level deduplication. Paystack's newer webhook-signing format uses `Paystack-Signature` with a dedicated webhook signing secret and timestamped signature data.

Required implementation:
1. Read the request body as raw bytes exactly once before JSON parsing.
2. Prefer the new `Paystack-Signature` verification format when configured: parse timestamp and all supplied v1 signatures, enforce a 300-second freshness window, compute HMAC-SHA512 over the exact timestamp-plus-raw-body signing input specified by Paystack, and compare signatures in constant time.
3. Retain legacy `x-paystack-signature` verification during the migration period. Do not silently accept an unsigned event.
4. Add durable event idempotency using the provider event identifier where available; otherwise use a documented stable digest of the authenticated raw event. Enforce uniqueness in the database transaction.
5. Make state transitions monotonic. A delayed `refund.pending` must not regress a refund already marked processed or failed. Apply equivalent ordering/terminal-state rules to transfer events.
6. Keep the existing transaction verification and server-side amount/reference/currency/metadata checks. Webhook authentication alone is not proof that a payment should be applied.
7. Return a successful response for already-processed authenticated duplicates without applying the event again.

Required tests:
- Valid new signature within the freshness window -> accepted.
- Wrong signature, malformed timestamp, missing signature, and expired timestamp -> rejected.
- Valid legacy signature during migration -> accepted; unsigned legacy event -> rejected.
- Duplicate event -> no duplicate payment, refund, ledger, or transfer mutation.
- Older refund/transfer status arriving after a terminal status -> cannot regress state.
- Raw-body whitespace/encoding changes invalidate a signature as expected.

## Priority 0 — staging-only sandbox guard

All payment and payout functions reviewed in staging had explicit test-key checks except the webhook. Add a staging-specific guard to the staging webhook and verify event environment/domain metadata where Paystack supplies it.

Required implementation:
- Staging webhook must refuse to process events unless `PAYSTACK_SECRET_KEY` begins with `sk_test_`.
- If `PAYSTACK_MODE` is configured, it must equal `sandbox`.
- Reject a live-domain event in staging when the authenticated event identifies itself as live.
- Keep production configuration and behavior separate; do not hard-code a test-key restriction into the eventual production deployment.
- Fail closed when the expected staging configuration is absent or contradictory.

Required tests:
- Missing key, `sk_live_`, and conflicting mode -> rejected without database mutation.
- `sk_test_` plus sandbox mode -> eligible for normal signature and event verification.
- Staging rejects authenticated live-domain events.

## Priority 1 — restrict internal payout signature verifier

The read-only database ACL review found `verify_swifthaul_delivery_payout_signature(uuid,uuid,text)` is a SECURITY DEFINER function executable by `anon`. Anonymous access is unnecessary.

Required migration (draft only; do not apply from this PR):
```sql
REVOKE EXECUTE ON FUNCTION public.verify_swifthaul_delivery_payout_signature(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_swifthaul_delivery_payout_signature(uuid, uuid, text)
  TO service_role;
```

Before committing a migration, confirm the exact deployed function schema, argument types, owner, and all legitimate callers. Update the payout worker to call the verifier with its service-role client, not the anon-key client. Verify that no browser/client path depends on this RPC. Run Supabase security advisors after applying only in an approved isolated staging environment.

Required tests:
- anon and authenticated cannot execute the verifier.
- service_role can execute it and receives correct true/false results.
- Worker continues to verify internal HMAC using service-role credentials.
- No signing secret or derived secret material is returned to callers.

## Priority 1 — key and dashboard controls

Review in the Paystack dashboard when an authorized administrator is available:
- Use restricted, least-privilege API keys where the supported Paystack operations allow it; separate collection and payout credentials if feasible.
- Enable MFA for all dashboard users; remove stale users and narrow roles.
- Confirm webhook URL, signing-secret configuration, sandbox/live separation, and transfer approval/OTP controls.
- Rotate credentials after suspected exposure and document the rotation; never paste secrets into GitHub, tickets, chat, or logs.
- Consider IP allowlisting only if the deployment has stable, documented egress IPs and Paystack supports the configuration for the account.

Dashboard settings were not visible in the code audit and remain unverified.

## Existing controls observed in the read-only review

The review found server-side authentication and role checks on checkout/payout paths; sandbox-key checks on most staging checkout and payout functions; transaction verification and HMAC checks on the legacy webhook path; row locking and idempotent payment application; ledger balance checks and reservation locking; and RLS plus restricted table grants on the reviewed payment tables.

These are positive controls, not a declaration that the payment system is production-ready. Supabase security-advisor critical findings were zero in the reviewed query, but warnings remain and require separate review.

## Acceptance gate before any live payment or payout

- [ ] Both manual and automatic ZA payouts are blocked until bank verification or an approved manual exception is recorded.
- [ ] New and legacy webhook signatures are correctly verified during migration.
- [ ] Timestamp freshness, event dedupe, and monotonic refund/transfer transitions are covered by automated tests.
- [ ] Staging webhook cannot process live-key or live-domain events.
- [ ] Anonymous execution of the internal payout verifier is revoked and service-role invocation is tested.
- [ ] Secrets, dashboard access, MFA, webhook configuration, and transfer controls are reviewed by an authorized administrator.
- [ ] Isolated staging tests pass with test credentials and no real money movement.
- [ ] Explicit approval is obtained before applying migrations, deploying functions, enabling live keys, or performing any real payment/payout.

## Source and documentation references

- Paystack South Africa bank account validation and bank support: https://paystack.com/docs/payments/validate-account-number/
- Paystack webhooks and signature verification: https://paystack.com/docs/payments/webhooks/
- Paystack API key security and restricted keys: https://paystack.com/docs/api/
- Supabase function security and SECURITY DEFINER guidance: https://supabase.com/docs/guides/database/functions

