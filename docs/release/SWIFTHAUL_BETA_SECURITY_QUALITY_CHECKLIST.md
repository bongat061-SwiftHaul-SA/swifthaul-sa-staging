# SwiftHaul beta release security and quality checklist

This checklist is a release-control document for the Customer, Driver and Company Admin applications. It does not authorise a production release, live database change, APK publication, payment, notification or deployment.

## Repository and CI controls

- [ ] Protect `main` and `integration/january-2027-beta-20261226` with pull-request review and required status checks.
- [ ] Require the security/dependency gate and the relevant three-app regression checks before merge.
- [ ] Keep release credentials in GitHub Actions secrets or a managed signing service; never commit keystores, passwords, service-role keys or private tokens.
- [ ] Restrict release workflow dispatch and artifact access to authorised maintainers.
- [ ] Pin third-party Actions to reviewed immutable commit SHAs before production release; review version updates deliberately.
- [ ] Retain release source commit, build run, dependency inventory (SBOM), APK checksum and signing-certificate fingerprint together.

## Android release verification (all three apps)

- [ ] Build release variants from the approved release commit, not debug variants.
- [ ] Confirm package IDs: Customer `za.co.swifthaul.customer`, Driver `za.co.swifthaul.driver`, Company Admin `za.co.swifthaul.company`.
- [ ] Verify the signing certificate and confirm upgrade builds use the same authorised signing identity as the previous release.
- [ ] Inspect merged manifests for every permission; remove permissions not needed by that app.
- [ ] Confirm location is requested only for the documented feature and that Driver location sharing is opt-in for active delivery, never always-on.
- [ ] Confirm staging builds use staging endpoints and production builds use production endpoints; fail closed if required configuration is missing.
- [ ] Confirm no service-role keys, signing material, debug endpoints, test credentials or test-only switches are packaged.
- [ ] Generate SHA-256 checksums and verify APK signatures after artifact upload.
- [ ] Install, launch, sign in, upgrade over the previous beta, uninstall/reinstall and test on physical Android devices.

## Identity, access and delivery integrity

- [ ] Enforce authentication, active-account status, role, record ownership and current workflow state on the server for every sensitive operation.
- [ ] Keep `can_go_online` server-authoritative and require approved, current driver documents including PrDP.
- [ ] Test PIN retry limits, lockout/backoff, session expiry and session revocation.
- [ ] Make payment, refund, cash receipt and payout processing idempotent; verify provider webhook signatures.
- [ ] Reconcile payment-provider events with internal booking and payout ledgers; never trust a client-side success screen.
- [ ] Record auditable actor, timestamp, reason and before/after state for administrative changes.
- [ ] Require additional approval for high-risk manual financial adjustments.

## Upload and personal-data safeguards

- [ ] Validate actual file signatures (magic bytes), not only client MIME declarations or file extensions.
- [ ] Enforce server-side size limits, upload quotas and ownership-scoped object paths.
- [ ] Malware-scan uploaded documents before making them available for review or download.
- [ ] Verify uploaded object size and content at confirmation; reject mismatches and incomplete uploads.
- [ ] Keep identity documents and delivery evidence in private buckets with least-privilege access.
- [ ] Define retention/deletion periods and audit access to identity, location and delivery evidence.
- [ ] Keep location collection minimised, visible and consent-based; clear location when sharing ends.

## Operational readiness

- [ ] Test weak connectivity, offline/online transitions, app background/resume and interrupted uploads.
- [ ] Test duplicate/late webhooks, notification retries, booking cancellation and delivery exceptions.
- [ ] Verify database backup restoration and document recovery objectives.
- [ ] Configure crash/error monitoring and alerts without logging passwords, tokens, full identity documents or precise location unnecessarily.
- [ ] Complete accessibility checks for text scaling, contrast, touch targets and screen-reader labels.
- [ ] Obtain physical-device sign-off for Customer, Driver and Company Admin separately.

## Release decision

A green CI run is necessary but not sufficient. Do not mark an APK publicly upload-ready until the signed release build, signature verification, manifest review, backend environment verification, physical-device tests, operational checks and authorised human approval are all recorded.
