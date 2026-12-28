# Paystack runtime remediation implementation notes

This branch contains source-only staging hardening based on the connected staging function snapshots. It is a draft and is not deployed.

## Changes prepared

- Manual payout and automatic delivery payout worker now use Paystack's ZA bank-validation flow, query only banks enabled for verification, check the supported personal-account type, and require successful verification, account-holder match, open account, and credit acceptance before creating a recipient or transfer.
- Identity documents are decrypted only in memory from existing encrypted driver profile fields. Raw ID/passport/account numbers are not logged or returned. If required identity data is unavailable or a bank does not support validation, the payout path fails closed for review.
- The automatic payout worker now calls the internal HMAC verifier through its service-role client rather than the anon client.
- Manual payout, automatic payout and webhook enforce the staging test key and sandbox mode.
- Webhook verifies the exact raw body for the timestamped `Paystack-Signature` header, accepts multiple `v1` signatures against current/previous signing secrets during rotation, rejects timestamps outside ±300 seconds, and retains legacy `x-paystack-signature` only when the new header is absent.
- Staging webhook rejects a live-domain event.

## Configuration required before enabling the new webhook header

The Supabase staging function must be given `PAYSTACK_WEBHOOK_SECRET` (the full `whsec_` secret) before Paystack begins sending `Paystack-Signature`. During an approved rotation overlap, `PAYSTACK_WEBHOOK_SECRET_PREVIOUS` can hold the previous secret. No secrets were read, created or changed by this branch. If Paystack sends the new header before the new secret is configured, the webhook fails closed with HTTP 503; it does not fall back to the legacy header.

## Deliberately not included yet

- Durable webhook event-id/digest deduplication and atomic monotonic refund transitions need a database design and migration. The current staging migration ledger (200 applied entries) and checked-in migration tree (121 SQL files) do not have one-to-one identifiers; no new migration is safe to apply until the lineage is reconciled.
- Revoke anon/public execute on `verify_swifthaul_delivery_payout_signature` through a reviewed migration. The worker no longer calls it with anon credentials, but the current database ACL remains unchanged.
- Paystack's ZA validation endpoint costs ZAR 3 per successful validation request. This implementation revalidates before each manual payout attempt, including retries, to avoid reusing an unverified legacy recipient. Cost optimization requires a durable verification record after migration lineage is reconciled.
- The static test workflow does not contact Paystack or Supabase and does not make any real payment or payout.

## Safety

No database writes, SQL migrations, secrets, Paystack dashboard settings, webhook replays, payments, refunds, recipient creation, transfers, payouts, or deployments were performed.
