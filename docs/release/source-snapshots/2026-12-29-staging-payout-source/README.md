# Staging deployed payout source snapshots

Read-only source recovery record captured 2026-12-29 from Supabase staging project `tagkbropgzthsbjlhyvz`.

These files are archival snapshots of the active deployed Edge Function entrypoints, not proposed runtime code. Do not deploy from this directory. They are retained to support exact source comparison and review.

| Function | Active version | SHA-256 reported by Supabase | JWT verification | Entrypoint |
|---|---:|---|---|---|
| `driver-delivery-payout-worker` | 9 | `b5c1df9fe268c88ab673e69221ab53112586ba70b811927a3cc0a4e122bedfb4` | false | `/tmp/user_fn_tagkbropgzthsbjlhyvz_0c0eee93-fe3c-406b-a4cc-79505f9cabfa_4/source/index.ts` |
| `paystack-driver-payout` | 27 | `feb9b8fc7ea6d21a3d9a09fe7f2b5dea4171c4aa498d29be92cc39ce627d3638` | true | `/tmp/user_fn_tagkbropgzthsbjlhyvz_eac24eb7-336e-4c1b-8a5d-71b75bf39306_18/source/index.ts` |

Capture source: Supabase Edge Function source retrieval; no function invocation occurred. Snapshot content is preserved as returned. The source includes environment-variable lookups, not secret values.

**Safety:** no database writes, migrations, Edge Function deployment/invocation, Paystack request, payout, notification, or APK build was performed. These snapshots establish a recoverable source baseline only; they do not establish Git history provenance or authorize a runtime change.
