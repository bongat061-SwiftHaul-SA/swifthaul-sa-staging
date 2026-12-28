# SwiftHaul SA — January 2027 Android Beta Validation Plan

**Status:** Proposed test plan; not execution approval  
**Repository:** `Bongat061-SwiftHaul-SA/swifthaul-sa-staging`  
**Integration branch:** `integration/january-2027-beta-20261226`  
**Prepared:** 2026-12-28

## 1. Purpose and boundaries

This plan defines the controlled validation required before the January 2027 beta can be considered ready for Android device testing. It covers the Customer, Driver, and Company Admin Android apps and the Capacitor 8, first-use permission, Firebase configuration, and native FCM work proposed in PRs #131, #138, #139, #140, and #142.

This document does **not** authorize an APK build, workflow dispatch, merge, deployment, live backend change, production notification, payment, payout, email, or release. Obtain explicit approval before any of those actions.

Keep all work in the main staging repository and its GitHub Actions workflow. Do not use the superseded preview repository or introduce unrelated hosting changes.

## 2. Release prerequisites

Before a device test session:

- Confirm the intended PR chain and branch heads are current, reviewable, and have required checks passing. The intended dependency order is #131 → #138 → #139 → #140. PRs #141 and #142 are separate follow-on work based on #139; review their relationship and decide whether #142 is required before testing durable unregister behavior.
- Confirm no superseded PR (#132, #134, #135, #136, or #137) is selected for merge.
- Obtain explicit approval to merge the required code and separately obtain explicit approval to dispatch the staging Android APK workflow.
- Use only staging/test accounts and test backend configuration. Confirm that no test action can trigger real customer communications, payments, payouts, or production dispatch.
- The repository secret `FIREBASE_GOOGLE_SERVICES_JSON` is expected to contain the raw combined Firebase Android configuration JSON. Do not print, commit, download, or expose its value. Let the approved workflow validate the project ID/number and exactly one matching package registration.
- Record device manufacturer/model, Android version, app version/build identifier, installation source, test account role, date/time, and test case result. Redact email addresses, phone numbers, FCM tokens, access tokens, and other credentials from evidence.

## 3. App and Firebase identity matrix

| App | Android application ID | Firebase project |
|---|---|---|
| Customer | `za.co.swifthaul.customer` | `swifthaul-sa` |
| Driver | `za.co.swifthaul.driver` | `swifthaul-sa` |
| Company Admin | `za.co.swifthaul.company` | `swifthaul-sa` |

Expected Firebase project number: `215054333250`.

The combined `google-services.json` must contain one matching client for each package ID. The build must fail closed for missing, malformed, duplicate, or mismatched client configuration. Do not place Firebase configuration secrets or service-account private keys in the repository.

## 4. Device coverage

Minimum recommended coverage:

1. One supported Android device for each app, preferably on the same Android version for an initial comparison.
2. A second Android version/device for permission and notification behavior, if available.
3. Fresh install and upgrade/reinstall scenarios where practical.
4. Stable Wi-Fi, mobile data, offline mode, and network restoration.

Record actual devices and OS versions; do not claim broad Android compatibility from a single device.

## 5. Test sequence and cases

### A. Build and installation gate — all three apps

- Confirm each APK installs without package conflict and launches without a crash.
- Confirm the displayed app identity is correct: Customer, Driver, or Company Admin.
- Confirm Firebase initialization does not report a missing or mismatched configuration.
- Confirm the app opens its intended app experience and existing desktop web interfaces remain untouched.
- Confirm the app can sign in using a designated staging account.
- Capture build identifiers and sanitized logs for failures.

**Pass:** all three intended packages install and launch; no wrong-app identity, configuration error, or startup crash.  
**Fail/block:** package mismatch, missing Firebase client, startup crash, or staging account cannot authenticate.

### B. First-use notification and location setup — each app independently

For Customer, Driver, and Company Admin, test notification and location choices independently:

1. Fresh install: verify the first-use setup is presented at the intended point in onboarding.
2. Choose Allow for notifications; verify the choice is persisted and the app does not repeat the welcome prompt on the next launch.
3. Choose Not now/defer for notifications; verify the choice is persisted and the prompt does not recur on every launch.
4. Repeat separately for location.
5. Verify notification and location choices do not overwrite each other.
6. Verify the Customer choice does not affect Driver or Company Admin, and vice versa.
7. Reopen the deliberate **Device permissions & setup** control from the account area and verify deferred setup can be revisited.
8. Temporarily deny or disable a permission in Android settings; verify the app explains the state and offers a relevant route to settings or a feature-specific retry rather than repeatedly showing the first-use welcome prompt.
9. Simulate a temporary location acquisition failure; verify it remains retryable and is not incorrectly stored as a permanent denial.
10. Force-close and relaunch the app after each saved choice; verify persistence.

**Pass:** independent app-scoped choices persist; first-use prompts do not repeat; deliberate reopen works; temporary location errors remain retryable.  
**Fail/block:** repeated prompts on every launch, cross-app state leakage, notification/location coupling, or a temporary location error becoming permanently blocked.

### C. Native notification consent and FCM lifecycle — each app independently

Run only with designated staging test accounts. Do not send real customer or driver notifications during this plan unless a separate test session is explicitly approved.

- Verify the app requests/registers for native notifications only after explicit notification consent.
- Verify a deferred or disabled choice prevents token registration and retry upload.
- Verify withdrawing consent persists the disabled state before cleanup is attempted.
- Verify a failed or offline unregister does not silently restore consent.
- Verify a pending cleanup prevents a replacement token from being registered prematurely.
- Verify a pending unregister record is scoped to the correct app and original user.
- Verify retry uses a fresh authenticated session for the original user only.
- Verify a different signed-in account cannot be used to unregister the previous account's token.
- Verify malformed or unowned legacy cleanup records fail closed and are not sent to the server using another account's credentials.
- Verify account switching, sign-out, re-login, offline-to-online transition, and app restart do not cause token ownership to cross accounts.
- Verify Customer, Driver, and Company Admin token state remains isolated.

**Pass:** consent gates registration; cleanup remains tied to the original app/user/token; retries do not cross accounts; failures remain safely pending.  
**Fail/block:** registration before consent, cleanup under the wrong account, pending cleanup overwritten, or consent re-enabled by a cleanup failure.

**Important limitation:** local durable cleanup depends on device storage availability. If local storage is unavailable, registration should fail closed. Legacy tokens without provable ownership remain quarantined; do not claim they can be safely unregistered automatically.

### D. Location privacy and active-delivery behavior

- Confirm there is no always-on background location tracking introduced by these changes.
- Confirm Driver location sharing is initiated only when the Driver chooses to share location for an active delivery, in line with the existing product flow.
- Confirm stopping/ending the active delivery stops the relevant sharing flow.
- Confirm Customer and Company Admin do not gain unintended driver-location collection behavior.
- Verify denied/deferred location permission does not prevent unrelated app areas from opening.

**Pass:** location behavior remains purpose-bound and user-controlled.  
**Fail/block:** background/always-on tracking, unexpected permission prompts, or location collection outside the intended active-delivery flow.

### E. Network and recovery

For each app:

- Launch online, then repeat a safe navigation flow offline.
- Restore connectivity and verify the app recovers without duplicate first-use prompts or duplicate token registration.
- Restart while offline, then reconnect.
- Confirm transient server errors are visible and recoverable; do not treat them as successful registration or unregister operations.
- Confirm account and app boundaries remain intact after recovery.

### F. App-specific smoke tests

**Customer**
- Sign in and reach the customer booking experience.
- Verify the existing vehicle selector and booking flow remain intact.
- Verify no unrelated tariff, vehicle ID, dispatch, or Driver Dash behavior was changed by the Android infrastructure work.
- Verify notification and location setup behavior is independent and consistent with the Customer app's actual feature needs.

**Driver**
- Sign in and reach the Driver dashboard.
- Verify dispatch access remains intact.
- Verify PrDP remains mandatory under the existing driver rules.
- Verify active-delivery location sharing remains user-controlled.
- Verify notification setup and account-switch cleanup behavior.

**Company Admin**
- Sign in and reach the Company Admin dashboard.
- Verify existing admin navigation and map access remain intact.
- Verify admin notification setup and token lifecycle are isolated from Customer and Driver.
- Verify no test action sends a broadcast or operational notification.

These are smoke checks, not a full regression of booking, dispatch, payments, payouts, or the entire admin console.

## 6. Evidence and defect reporting

For every case, record:

- Case ID and app name.
- Device model and Android version.
- APK version/build identifier and install type.
- Staging test account role (never its password or token).
- Preconditions and exact steps.
- Expected and observed result.
- Pass, fail, blocked, or not run.
- Sanitized screenshot/log excerpt and timestamp where useful.
- Defect link and severity for failures.

Do not attach raw Firebase secrets, FCM tokens, session tokens, private customer data, or unredacted device logs.

## 7. Exit criteria

The Android beta validation gate is met only when:

- All three APKs install and launch on the recorded device matrix.
- Firebase configuration resolves to the correct package registration in each app.
- First-use permission choices persist independently across all three apps.
- Deferred setup can be deliberately reopened; temporary location failures remain retryable.
- FCM consent, account ownership, unregister retry, and app isolation tests pass in an explicitly approved staging test session.
- No always-on location behavior or cross-account token cleanup is observed.
- No critical or high-severity defects remain open.
- Test evidence is recorded and reviewed.

A passing static workflow is not equivalent to a successful Android device test. A passing device test on one device is not proof of compatibility across all Android versions.

## 8. Explicit approvals required

Separate approval is required before each of the following:

1. Merging the reviewed PR chain.
2. Dispatching `.github/workflows/build-staging-android-apks.yml` to create staging APKs.
3. Running a staging test that sends FCM notifications to designated test devices.
4. Any live Supabase/Edge Function, database, Firebase, production, payment, payout, email, or customer-facing operation.
5. Releasing or distributing beta APKs beyond the approved test group.

Until those approvals are given, this plan remains documentation only.
