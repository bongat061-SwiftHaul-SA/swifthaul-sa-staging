# SwiftHaul SA — Native Firebase Cloud Messaging Integration Specification

**Status:** Design specification only — not implementation or release approval  
**Scope:** Customer, Driver, and Company Admin Android apps  
**Repository base:** `integration/january-2027-beta-20261226`

## 1. Purpose

Define a secure, testable path for native Android push notifications using Firebase Cloud Messaging (FCM) and Capacitor Push Notifications. Keep browser Web Push as a separate supported channel. Do not treat a browser subscription as an FCM device token.

This document does not authorize Firebase project changes, secret creation, Supabase migrations, Edge Function deployment, APK builds, live notification delivery, or production rollout.

## 2. Findings from the current repository review

- **Branch-state correction:** on this specification branch (based on `integration/january-2027-beta-20261226`), all three app manifests still pin Capacitor Core/Android/CLI to 7.6.10. None of the three manifests currently declares `@capacitor/push-notifications`. The Capacitor 8.7.1 migration and Push Notifications 8.1.4 dependency are proposed on separate draft PR #131 (`chore/capacitor-8-dependency-migration-20261228`), which is not included in this branch. FCM implementation must be sequenced against the reviewed/approved Capacitor 8 migration rather than assuming it is already present.
- The current staging APK workflow generates Android projects with `npx cap add android` and `npx cap sync android`.
- The workflow currently does not place a Firebase `google-services.json` file in each generated Android app, apply the Google Services Gradle plugin, or bundle/load `native-fcm-entry.js`.
- In the checked-in base-branch source, `push-notifications` is documented/implemented as browser Web Push and the reviewed repository branch does not contain the deployed native FCM registration path. A later read-only check of the connected staging project found a newer deployed `push-notifications` version 26 that also registers/sends native FCM via `fcm_device_tokens`; see section 13. Do not assume the checked-in source and deployed function are in parity.
- The current repository has three distinct notification paths that must remain separate: `push-notifications` sends browser Web Push via `web_push_subscriptions`; `notification-dispatch` queues WhatsApp messages with SMS fallback via `notification_logs`; and `user_notifications` plus database triggers provide the persistent in-app inbox for Customer and Driver. The notification-dispatch sender currently has no FCM transport. Do not retrofit FCM by treating WhatsApp/SMS logs or browser subscription records as native device registrations.
- The checked-in `20261225213000_user_notifications.sql` migration creates the in-app inbox table with per-user RLS and authenticated read/update permissions. The subsequent delivery-event producer migration inserts Customer and Driver inbox records for booking/payment, delivery milestones, driver verification, and payout events. These are in-app records; they do not themselves deliver an Android system notification.
- The inspected in-app inbox producer migration and admin broadcast handler target Customer and Driver app IDs. The Company Admin app is within the intended native FCM scope, but an equivalent Company Admin inbox/notification category and event policy is not demonstrated by these repository files. Define the Company Admin event matrix separately rather than assuming Customer/Driver producers cover it.
- The checked-in repository branch did not contain a `native-push-tokens` Edge Function or `fcm_device_tokens` migration. Read-only inspection of the connected staging project later confirmed that the deployed database has `fcm_device_tokens` and deployed `push-notifications` handles registration/unregister; no standalone `native-push-tokens` function is deployed. See section 13.
- `source/public/native-fcm-entry.js` references a `native-push-tokens` endpoint, but its packaging, script loading, and backend contract are not established by the current build workflow.
- The three Capacitor configuration files declare the expected app IDs, but none contains Firebase-specific configuration. The APK workflow does not currently create per-app Firebase configuration files or apply a Google Services plugin.
- The native bridge currently expects a compile-time `__SWIFTHAUL_APP_ID__` value. The APK workflow does not bundle the bridge or provide that define, so the app identifier injection mechanism still needs to be designed.
- The bridge's current registration payload contains only `action`, `app_id`, and `token`; it does not provide a stable installation identifier. Its `account-cleared` handler stops future registration but does not call an unregister operation. Pending tokens are held only in memory. These are gaps to resolve before relying on the bridge for account switching, uninstall/reinstall, token rotation, or reliable retry.
- **Consent gate gap:** the bridge's `account-ready` handler calls `registerIfAllowed()`, which checks Android's OS notification permission but does not read the app-specific persisted notification choice introduced by PR #132. If OS permission is already granted while the user has deferred or opted out in the app, this path can still attempt token registration. Registration must be gated by the app's explicit persisted consent for that specific app/account, not OS permission alone; the choice must be revocable and respected on account changes.
- **Consent withdrawal gap in PR #132:** the reviewed first-use setup implementation stores choices under `swifthaul-device-setup-v2-<app>` in local storage, with notification states such as `granted`, `denied`, `deferred`, and `unavailable`. It offers an enable/review action and a continue action, but no explicit in-app action to withdraw a previously granted notification choice. Android/browser settings can revoke the OS permission, but that is not equivalent to clearing the app's own consent state or requesting backend token unregister. Add a clearly labelled disable/withdraw control that persists a non-granted state and triggers native unregister; ensure the bridge treats every state except `granted` as a hard registration block. The exact storage key and state contract should be shared deliberately between setup UI and bridge, not independently reimplemented with guessed names.
- **Navigation allowlist gap:** the bridge currently accepts any same-origin `deep_link`, `url`, or `link` and navigates to it. Same-origin validation prevents external navigation but does not enforce the required approved in-app destination allowlist. Replace URL-driven navigation with a fixed route-key map and reject unknown keys and parameters.
- Draft PR #132 (`fix/device-permission-setup-persistence-20261228`) separately introduces first-use notification setup and calls `window.swiftHaulNativePush.enableFromUserGesture()` when a native bridge exists. That branch is not included in this specification branch. The intended user-gesture integration therefore depends on coordinating PR #132 with the FCM work; it cannot activate native FCM until the APK build bundles and loads the bridge.
- The APK workflow's current `push.paths` filters include `source/public/**`, `source/package.json`, `source/apps/driver/**`, `source/apps/company/**`, and the workflow files. They do **not** include `source/capacitor.config.json` or `source/package-lock.json`. The Customer `source/package.json` is included explicitly; Driver and Company config/manifest/lockfile changes are covered by their app-directory wildcards. A change limited to either omitted Customer file may not start the APK workflow on push. The workflow can still be started manually with `workflow_dispatch`.

## 3. Firebase Android application configuration

One Firebase project may contain separate Android app registrations. The project owner has confirmed in this conversation that all three Android app registrations already exist for the package IDs listed below. This is user-confirmed information; the repository review has not independently inspected Firebase Console or downloaded the matching configuration files.

Required Android application IDs:

| App | Android application ID |
|---|---|
| Customer | `za.co.swifthaul.customer` |
| Driver | `za.co.swifthaul.driver` |
| Company Admin | `za.co.swifthaul.company` |

For each app, confirm that the Firebase Android app registration package name exactly matches the application ID used by the generated Capacitor Android project. Obtain a matching `google-services.json` for each app registration.

Credential handling requirements:

- Do not commit `google-services.json`, service-account JSON, private keys, or FCM server credentials.
- Use separate GitHub Actions secrets for the three public-client configuration files, preferably base64-encoded if the workflow needs to reconstruct files. Proposed names only: `FIREBASE_CUSTOMER_GOOGLE_SERVICES_JSON_B64`, `FIREBASE_DRIVER_GOOGLE_SERVICES_JSON_B64`, and `FIREBASE_COMPANY_GOOGLE_SERVICES_JSON_B64`.
- These names are recommendations, not claims that the secrets currently exist.
- Validate that each secret decodes to valid JSON and contains the expected package name before Gradle runs. Never print the decoded file or secret in logs.
- Keep FCM server-side credentials out of GitHub build secrets where possible. Store the narrowly scoped sender credential in Supabase Edge Function secrets, with rotation and access limited to authorized maintainers.
- Firebase client configuration is not a substitute for server-side authorization.

## 4. Android build integration requirements

Before implementation, first resolve the separate Capacitor 8 migration PR #131 and verify the exact Capacitor 8 and Android Gradle plugin setup generated by the resulting pinned toolchain. The current base branch is still on Capacitor 7.6.10 and does not declare the Push Notifications plugin. Then:

1. Reconstruct the matching `google-services.json` in each app's generated `android/app/` directory during CI.
2. Apply the compatible Google Services Gradle plugin in the generated Android project using a pinned, reviewed version.
3. Confirm the Capacitor Push Notifications plugin is synced into all three generated projects.
4. Bundle and load the native FCM bridge in each app's actual Android entry page. Avoid loading it on ordinary web pages unless it has a deliberate browser-safe no-op.
5. Confirm Android 13+ notification permission declaration and runtime request behaviour. Permission prompts must follow the independently persisted first-use choice and only occur after a clear user gesture.
6. Ensure token registration happens only after authentication and notification permission are granted.
7. Build and inspect each debug APK only after explicit approval; then install on physical Android devices and test fresh install, upgrade, denied permission, deferred permission, token refresh, sign-out, and account switch.

### 4.1 Required workflow placement and per-app mapping

The existing workflow is a three-entry matrix:

| Matrix app | Working directory | Capacitor config | Android application ID | Expected Firebase secret |
|---|---|---|---|---|
| Customer | `source` | `source/capacitor.config.json` | `za.co.swifthaul.customer` | `FIREBASE_CUSTOMER_GOOGLE_SERVICES_JSON_B64` |
| Driver | `source/apps/driver` | `source/apps/driver/capacitor.config.json` | `za.co.swifthaul.driver` | `FIREBASE_DRIVER_GOOGLE_SERVICES_JSON_B64` |
| Company Admin | `source/apps/company` | `source/apps/company/capacitor.config.json` | `za.co.swifthaul.company` | `FIREBASE_COMPANY_GOOGLE_SERVICES_JSON_B64` |

The proposed implementation sequence, to be reviewed before any runtime change, is:

1. Install the app's pinned dependencies and prepare its web assets.
2. For Customer, first copy `customer.html` to the Android `public/index.html` entry point. For Driver and Company Admin, preserve the existing shared-shell asset-copy step and confirm the resulting standalone app entry page.
3. Bundle the FCM bridge with esbuild using a safely injected, app-specific compile-time ID. Do not derive this ID from an untrusted runtime value.
4. Insert the bridge script tag into the actual Android `public/index.html` for that matrix app. Keep the bridge out of normal browser pages unless its browser-safe behaviour is explicitly tested.
5. Run `npx cap add android` and `npx cap sync android`.
6. Reconstruct only that app's Firebase configuration at `android/app/google-services.json`; validate JSON and exact package match without echoing file contents.
7. Apply the pinned, compatible Google Services Gradle plugin once in the generated Android Gradle project, then verify plugin resolution before Gradle assembly.
8. Run static checks for app ID, configuration package name, script inclusion, plugin application, and absence of credential files in the repository. Only build after explicit approval.

The existing workflow currently bundles and injects the location bridge into the main Android entry page for each app. It also creates the Customer entry page from `customer.html` before later entry-page injection. Driver and Company Admin copy shared shell assets into their app public directories before the location bridge is injected. Any FCM integration must preserve that order and must not accidentally place the script only in a secondary browser page.

### 4.2 Workflow trigger coverage

Before implementation, extend and review the APK workflow's path filters to include at least:

- `source/capacitor.config.json`
- `source/package-lock.json`
- Any shared native bridge source, build helper, or relevant workflow file that affects the three APKs.

The current `source/apps/driver/**` and `source/apps/company/**` wildcard filters already cover their respective Capacitor configs and lockfiles; they do not need separate path entries unless those wildcards are later narrowed. The current Customer root `source/package.json` is explicitly covered, but `source/capacitor.config.json` and `source/package-lock.json` are not.

Retain `workflow_dispatch` for deliberate manual validation. Do not start a build merely by editing this design specification; documentation-only changes are not APK-build approval.

The existing workflow's debug APK outputs are staging artifacts, not signed production releases.

## 5. Native token backend contract

Implement a dedicated authenticated endpoint (the existing bridge name `native-push-tokens` may be retained after contract review). It must not overload the browser `push-notifications` Web Push subscription schema.

### Registration

- Require an explicit, persisted, app-specific notification consent state of `granted` in addition to Android OS permission. A missing, deferred, denied, unsupported, or revoked app choice must never register or retain an active delivery token. Check the choice before initial registration, automatic account-ready refresh, retry, and token rotation. The current PR #132 storage contract is `localStorage` key `swifthaul-device-setup-v2-<app>`; the implementation must consume a shared helper or a single documented contract and fail closed if the value cannot be read.
- Require a valid Supabase user access token; derive the user ID from verified authentication, never from a caller-supplied user ID.
- Accept only an FCM registration token, a fixed app identifier from the three-app allowlist, platform `android`, and an installation identifier generated locally.
- Validate payload types and impose strict length limits. Never accept arbitrary target URLs or arbitrary role claims.
- Upsert by a stable uniqueness key such as `(app_id, installation_id)`; handle token rotation by replacing the token for that installation.
- Store only the fields needed for delivery and lifecycle management, such as user ID, app ID, platform, installation ID, token, created/updated timestamps, and last-seen timestamp.
- Protect the table with RLS and deny direct anonymous/client table access. All writes should pass through the authenticated endpoint or a narrowly scoped trusted server operation.
- Do not log raw FCM tokens.

### Removal and account lifecycle

- Provide an authenticated unregister operation for sign-out, token invalidation, and explicit notification opt-out. The current bridge only flips an in-memory `accountReady` flag on `account-cleared`; it does not invoke backend unregister, clear its pending token, or explicitly detach the installation from the previous account. Treat this as a blocking lifecycle gap, not a completed behaviour.
- Scope deletion to the authenticated user and installation. Do not allow one user to delete another user's token.
- On account switch, detach the installation from the previous account before registering it to the next account.
- Remove tokens reported by FCM as permanently invalid (for example, unregistered tokens) during server-side send processing.
- Preserve a user's notification preference independently from token presence. A missing token is not consent.

### Sending

- Send only from a trusted server-side process using a supported Firebase Admin SDK / FCM HTTP v1 flow and a service credential stored in Supabase secrets.
- Authorize the sender against app, user role, notification category, and business event. Never accept arbitrary client requests to send notifications.
- Keep notification content minimal; do not include sensitive delivery details, personal data, access tokens, or precise location.
- Use allowlisted in-app destination identifiers or route keys. The app maps those identifiers to known internal pages; never navigate directly to an untrusted URL from a push payload.
- Record delivery attempts and safe error metadata without recording credentials or raw tokens.

## 6. Permission, privacy, and product behaviour

- Customer, Driver, and Company Admin each maintain independent notification and location choices.
- Notification and location choices remain independent. Deferring one must not imply a choice for the other.
- A denied or deferred notification choice must not trigger repeated first-use prompts. Provide a deliberate account setting to revisit setup.
- A user who previously granted notification consent must have a clear in-app way to withdraw it. Withdrawal must persist the app-specific non-granted choice, unregister the installation token from the authenticated account, and stop retries/rotation registration until the user explicitly enables notifications again.
- Request the Android notification permission only after an explanatory screen and explicit user action.
- If permission is denied or notifications are disabled in Android settings, explain how to change it in device settings; do not loop prompts.
- Native push registration must not enable location tracking. Driver location sharing remains opt-in and limited to an active delivery.
- Keep browser Web Push subscription management separate and functional for supported browsers.
- Preserve the three-channel separation in implementation and testing: inbox persistence is not push delivery; browser Web Push is not native FCM; WhatsApp/SMS dispatch is not either push channel. A trusted business event may fan out to approved channels only through explicit server-side policy and per-channel consent.

## 7. Required tests and acceptance criteria

### Static / CI checks

- All three app IDs match the expected Firebase client registration and generated Android application ID.
- Each Android build receives only its matching Firebase configuration; no JSON credential file is committed.
- Google Services Gradle plugin and Capacitor Push Notifications plugin are applied exactly once and resolve in all three generated projects.
- Native bridge is bundled and loaded in all three Android entry pages.
- No raw token or credential is written to application logs.
- Endpoint rejects missing/invalid authentication, unsupported app IDs, malformed tokens, caller-supplied user IDs, and cross-user deletion attempts.
- Browser Web Push tests continue to pass and remain independent of FCM token storage.
- Workflow path filters trigger when any of the three app configs, package manifests/lockfiles, native bridge inputs, or the APK workflow itself changes.

### Device tests (staging only)

- Fresh install, existing install upgrade, Android 13+ permission grant, denial, deferred choice, and later manual enable.
- Registration after login and permission grant; token refresh; app restart; offline-to-online recovery.
- Sign-out, account switch, app reinstall, and token unregister.
- A test notification opens the correct allowlisted screen without exposing sensitive data.
- Customer, Driver, and Company Admin receive only notifications authorized for their account and app.
- Verify no notification is sent to real users during test runs; use designated test accounts and a controlled test sender.

## 8. Rollout gates

Do not mark native FCM ready until all of the following are true:

- Firebase project ownership and the three Android app registrations are confirmed.
- Required GitHub Actions secrets and Supabase sender secrets are configured by an authorized maintainer.
- Backend schema, RLS, endpoint, sender authorization, token cleanup, and route allowlist are reviewed and deployed through an explicitly approved migration/release.
- CI checks and all three Android builds pass.
- Physical-device tests pass for all three apps and relevant permission/account lifecycle cases.
- A separate explicit release approval is given.

## 9. Unresolved facts to confirm

- Confirm the exact Firebase project ID and obtain each app's matching `google-services.json` through the authorized project maintainer. The existence of all three registrations has been confirmed by the project owner, but the actual files and package-name values still need validation in CI.
- Whether the deployed Supabase project already contains any native token table or endpoint not present in this repository.
- Whether the proposed GitHub secret names should be adopted or the repository already uses another naming convention.
- Define how `__SWIFTHAUL_APP_ID__` is injected safely at bundle time for each matrix app.
- Define and implement the installation identifier lifecycle, authenticated unregister on sign-out/account switch, and durable/retryable token registration.
- Which notification categories and deep-link destinations are approved for each app.
- Who is authorized to manage Firebase configuration and Supabase sender credentials.

**No implementation, secret access, database change, function deployment, APK build, merge, or live notification is performed by this specification.**


## 10. Additional consent-scope and registration-race review

The PR #132 first-use setup currently uses one local-storage key per app and device:
`swifthaul-device-setup-v2-<app>`. It does not partition the notification choice by authenticated user. Consequently, on a shared device, a notification choice made by one account is visible to another account using the same app installation. This may be intentional if consent is strictly device-level, but it is not equivalent to independently recorded user consent.

Before native FCM implementation, the product owner must explicitly choose and document the consent scope:

- **Device/app consent:** one choice applies to the app installation regardless of which account signs in. The UI must say so, and account switching must still detach the previous account's token before attaching it to the next account.
- **User/app consent:** each authenticated user has a separate choice for each app. The design must persist and retrieve the choice by verified account identity, handle signed-out first use, and fail closed during account changes until the new account's choice is known.

Do not silently change the current app/device setup requirement into account-scoped consent. Whichever scope is selected, token registration must be blocked while the account/consent context is unresolved.

### Registration timing race

The current setup flow calls `enableFromUserGesture()`, which invokes `PushNotifications.register()`, and only afterwards records `notifications: "granted"` in local storage. The bridge's registration listener can receive a token asynchronously while `accountReady` is already true. Because the current bridge does not check the persisted app choice inside `saveToken()`, a token can be submitted before the setup flow has saved the granted choice. This reinforces the consent-gate blocker: enforce consent in the token-save path itself, not only in the account-ready registration path.

Required safeguards:

1. Persist the approved consent choice before starting token registration, while retaining rollback to a non-granted state if permission is not granted or registration setup fails.
2. Re-check the current consent state immediately before every backend registration/upsert, including token callbacks and retries.
3. Bind each asynchronous registration attempt to the current authenticated user and app/installation context; discard stale callbacks after sign-out or account switch.
4. On withdrawal, persist the non-granted state first, cancel further local retries, clear pending in-memory tokens, and invoke authenticated unregister for that installation.
5. Add deterministic static/unit tests for the race where the FCM token callback fires before the permission UI promise resolves, and for sign-out/account switch while registration is pending.

These are source-review findings and requirements, not claims that runtime FCM is active. No runtime code or backend behaviour is changed by this addition.


## 11. PR #132 static-test coverage and dependency sequencing

A source review of `source/tests/native-location-permissions-static-check.cjs` on PR #132 found that the test currently asserts Customer and Driver Geolocation remain pinned to Capacitor 7 (`7.1.8`). PR #131 proposes the Capacitor 8 migration, where the corresponding dependency is `@capacitor/geolocation` 8.2.7. The test assertion and dependency migration therefore need a coordinated update when the branches are integrated; do not interpret a failure caused by the old major-version assertion as a runtime permission regression.

The same static test checks that setup choices persist, notification and location deferrals are recorded independently, users can reopen setup, and temporary location failures remain retryable. It does not currently assert the native notification consent lifecycle requirements introduced in this specification, including:

- no token registration while app-specific consent is deferred, denied, unavailable, or revoked;
- an explicit notification opt-out action and persisted withdrawal;
- backend unregister and pending-token clearing on withdrawal, sign-out, and account switch;
- re-checking consent immediately before token upsert and on token callbacks/retries;
- safe handling of a registration callback racing the permission request;
- fixed route-key allowlisting for notification taps.

These should become dedicated FCM static/unit tests alongside the native bridge implementation, rather than being treated as covered by the existing location-permission static check. The current PR #132 test is a source-level contract check and does not prove Android permission dialogs, FCM delivery, or physical-device behaviour.


## 12. Three-app notification event matrix — repository-backed baseline and proposed policy

This matrix separates what the checked-in source currently demonstrates from the proposed native FCM policy. It is not evidence that deployed Supabase functions or push delivery are active.

### 12.1 Existing repository behaviour

| Business event | Customer | Driver | Company Admin |
|---|---|---|---|
| Booking created | Persistent in-app inbox record from the booking trigger. | No matching inbox producer found in the reviewed migration. | No matching inbox producer found in the reviewed migration. |
| Payment recorded | Persistent in-app inbox record; payment-specific wording. | No matching inbox producer found in the reviewed migration. | No matching inbox producer found in the reviewed migration. |
| Driver assigned | Customer inbox record; dispatch code also attempts browser Web Push. | Driver inbox record; dispatch code also attempts browser Web Push. | No equivalent per-admin inbox producer demonstrated. |
| Driver accepts / pickup / in transit | Customer inbox record; dispatch code attempts browser Web Push for selected milestones. | No general status inbox record demonstrated for each transition. | No equivalent per-admin inbox producer demonstrated. |
| Arrival at pickup / drop-off | Customer inbox record; dispatch code also attempts browser Web Push. | No matching arrival inbox record demonstrated. | No equivalent per-admin inbox producer demonstrated. |
| Delivery completed / failed / cancelled | Customer inbox record; dispatch code attempts browser Web Push on completion. | Driver inbox record for completed, failed, and cancelled statuses where the producer supplies a driver message. | No equivalent per-admin inbox producer demonstrated. |
| Driver verification status | No matching customer inbox producer. | Driver account inbox record for approved, rejected, suspended. | No equivalent per-admin inbox producer demonstrated. |
| Driver payout success | No matching customer inbox producer. | Driver payment-category inbox record. | No equivalent per-admin inbox producer demonstrated. |
| Company Admin operational alert | Not applicable by default. | Not applicable by default. | A separate `admin_operations_events` trigger calls the deployed `operations-centre` Edge Function for background push. Its active staging implementation and current recipient policy are now verified in section 13. |
| Company Admin broadcast | Broadcast action in `notification-dispatch` writes in-app records to Customer and/or Driver audiences only. | Same. | Admin is not a supported broadcast audience in this action. |

The persistent inbox table currently has per-user read/update RLS and app IDs, but its migration comment and producers are explicitly Customer/Driver oriented. The Admin operations push trigger is a separate mechanism. Deployed staging does have a shared native FCM sender and token table (section 13), but that does not prove APK bridge packaging, consent enforcement, or device registration is complete.

### 12.2 Proposed native FCM policy

Use FCM only for actionable, time-sensitive events where a system notification adds value. Keep the persistent inbox as the durable record. The same event may create an inbox record and send a push, but each channel must be independently authorized and consent-checked.

| App | Recommended push-worthy events | Keep inbox-only / avoid push by default |
|---|---|---|
| Customer | Driver assigned; driver accepted; driver arrived at pickup; parcel collected / in transit; driver arrived at drop-off; delivery completed; material cancellation/failure; payment confirmation only when it changes the next required customer action. | Booking received confirmation if already shown immediately in-app; routine status refreshes; duplicate milestone messages; promotional/marketing content. |
| Driver | New delivery assignment requiring acceptance; dispatch cancellation or reassignment of an active job; urgent operational instruction tied to an active delivery; payout success if the driver has enabled earnings alerts. | Routine route/status updates while the app is open; document reminders that are not urgent; general account/profile changes; performance summaries. |
| Company Admin | High-priority SOS/escalation; active delivery failure requiring intervention; payment/payout exception requiring review; driver compliance or account suspension that blocks active work; system/dispatch outage. | Routine booking creation, every delivery milestone, normal assignment, standard customer broadcasts, informational dashboards, low-priority audit events. |

### 12.3 Company Admin targeting and safeguards

- Define recipient roles explicitly: on-duty dispatcher, designated operations lead, finance approver, compliance reviewer, or authorized administrator. Do not send every operational event to every Company Admin account.
- Add severity and acknowledgement policy. SOS and critical safety escalations need a clear acknowledgement/escalation workflow; ordinary alerts do not.
- Use role and assignment checks server-side at send time. A user who loses the relevant role or is no longer on duty must stop receiving that category.
- Do not put customer phone numbers, exact pickup/drop-off addresses, recipient PINs, payment credentials, or precise live driver coordinates in push payloads. Use a generic notification and require authenticated app navigation to retrieve details.
- Company Admin notifications should open a fixed, allowlisted operations screen, not a caller-provided URL.
- Keep customer/driver broadcast permissions separate from internal operations alerts. A Customer/Driver broadcast must never be repurposed as an Admin alert.
- Provide category-level preferences only where they do not suppress mandatory safety or account-security notices; explain which critical alerts cannot be muted.
- Record event ID, recipient ID, app ID, category, severity, dispatch result, and acknowledgement metadata. Do not store raw FCM tokens in logs.

### 12.4 Required confirmation before implementation

The product owner and operations lead must approve:
1. Which Admin roles receive each severity/category, and whether recipients are on-duty only.
2. Which events are mandatory, optional, or inbox-only.
3. Whether an Admin acknowledgement and escalation timer are required for SOS and critical incidents.
4. The checked-in/deployed source parity and trusted event producers for the active `operations-centre` function, including its global preference and broad Admin-recipient behaviour.
5. Whether Admin alerts should also create durable rows in `user_notifications` under `za.co.swifthaul.company`, or use a separate Admin operations inbox with its own RLS and retention policy.

Until recipient, consent, and app-installation safeguards are approved, Company Admin FCM should remain gated. Do not add Company Admin as a generic recipient to the existing Customer/Driver broadcast endpoint.


## 13. Read-only deployed Supabase verification — 28 December 2026

The connected Supabase project list identifies `tagkbropgzthsbjlhyvz` as `swift-haul-sa-staging`, status `ACTIVE_HEALTHY`. The following checks were read-only. No Edge Function, table, secret, setting, or row was changed.

### 13.1 Operations Centre is deployed

The live project has an active `operations-centre` Edge Function:
- Status: `ACTIVE`
- Version: `9`
- `verify_jwt`: `false`
- The function performs its own authentication. Admin UI actions validate a Supabase user session and require an active `admin` or `company_admin` profile. Internal event creation requires the service-role bearer token. The trigger-driven `dispatch_event_push` action validates an HMAC signature through `verify_swifthaul_ops_event_signature` before claiming a queued event.
- The database trigger calls this deployed function using an HMAC signature. Therefore the previous statement that the function was absent from the repository remains true, but it is present and active in the deployed staging project.

### 13.2 Existing Admin operations event and push behaviour

The deployed function implements:
- `record_event` for trusted backend calls, with event key, category, severity, source, title, message, optional related waybill and JSON payload.
- Admin event listing, acknowledgement and resolution.
- Global severity preferences: `push_critical`, `push_attention`, `push_info`.
- Current staging values observed read-only: critical = enabled; attention = enabled; info = disabled.
- On an eligible queued event, it selects every active user profile whose role is `admin` or `company_admin`. There is no on-duty, assigned-team, category-specific recipient, or per-user recipient filter in this function.
- It sends through `push-notifications` with the fixed target `./index.html?page=automation`, and marks the event sent/failed based on the returned counts.
- Admin event records themselves provide the durable operations list and acknowledgement state; the function does not create a matching `user_notifications` inbox row for each Admin event.

### 13.3 FCM transport is already present in deployed push sender

The live `push-notifications` Edge Function is active at version 26 and has `verify_jwt=true`. Its source confirms both:
- Browser Web Push via `web_push_subscriptions`.
- Android FCM via `fcm_device_tokens`, Google OAuth service-account credentials from the Edge Function secret `FIREBASE_SERVICE_ACCOUNT_JSON`, and the Firebase HTTP v1 send endpoint.

The sender mirrors outgoing push alerts into `user_notifications` when it can resolve the recipient profile role to one of the three app IDs, including Company Admin roles. It then sends to both web subscriptions and FCM tokens for the user. It removes expired web subscriptions and unregistered FCM tokens.

The live database has a `fcm_device_tokens` table with `user_id`, `token`, `app_id`, `platform`, user-agent and timestamps. RLS is enabled. The table ACL observed grants table access only to `postgres` and `service_role`; no public/authenticated policy or grant was found. This is consistent with registration and delivery being mediated by the trusted Edge Function. The separate `web_push_subscriptions` table remains the browser channel.

Important distinction: the existence of this deployed sender and token table does not prove that the current APK workflow packages the native bridge, that the current app registers tokens, or that Firebase credentials are configured and valid. Those remain separate checks. The secret value was not read or exposed.

### 13.4 Deployed Admin event schema and access

The live `admin_operations_events` table contains event identity, category, severity, status, source, title/message, optional waybill/payload, acknowledgement/resolution fields, and push status/attempt/error timestamps. RLS is enabled; the observed table ACL grants access only to `postgres` and `service_role`. `admin_automation_settings` is likewise RLS-enabled and service-role-only.

### 13.5 Implementation gaps now confirmed

1. **Recipient breadth:** current Admin push goes to all active `admin` and `company_admin` accounts. No on-duty routing or per-category role targeting exists. This should be tightened before operational rollout if not every Admin should receive every alert.
2. **Severity-only preferences:** push preferences are global by severity, not category or user. Current staging has critical and attention enabled, info disabled.
3. **No Admin notification consent gate shown in this function:** it does not consult the first-use setup choice introduced on the separate PR #132 branch. Native FCM sender delivery therefore needs a registration-side consent guarantee; do not rely on this sender to enforce it.
4. **Shared sender dispatches every token for a user:** `push-notifications` selects FCM tokens by `user_id` and sends to each token using its stored `app_id`; it does not filter by the Admin app ID for an Admin operations event. Ensure account/app association and consent are correct before any token can be active.
5. **Potential duplicate inbox records:** the sender mirrors each outgoing push into `user_notifications`, while Customer/Driver have database inbox producers. For Admin operations events this mirror may create a Company Admin inbox row, but it is a generic push mirror, not an event-linked Admin inbox workflow. Verify deduplication and event linkage before relying on it as the Admin durable inbox.
6. **Payload minimisation:** Admin event title/message are passed to the push sender. Producers must keep sensitive customer data, exact addresses, recipient PINs, credentials, and precise driver location out of those fields and payloads.
7. **Deployment parity:** the live function versions are not necessarily identical to the current GitHub integration branch. Compare source hashes and reviewed source before treating a repo commit as deployed.

### 13.6 Next implementation sequence — still approval-gated

- Keep the current deployed operations event system; do not create a duplicate Admin event pipeline.
- Review all trusted producers of `admin_operations_events` and classify each event's severity/category and sensitivity.
- Decide whether Admin recipients should be all active Admins, on-duty dispatchers, or category-specific authorised roles.
- Bind Admin FCM registration and unregister to the explicit Company Admin app consent state, stable installation identity, account lifecycle, and the same consent-before-upsert rule required for Customer/Driver.
- Decide whether the durable Admin inbox remains `admin_operations_events` or should additionally create linked `user_notifications` records. Avoid an unlinked duplicate feed.
- Validate the deployed Firebase service-account configuration through safe configuration-presence checks only; never retrieve or print the secret value.
- No code, secret, database, or Edge Function changes are included in this documentation review.


## 14. Deployed Admin operations event producers — read-only inventory

A read-only query of the live staging database found eight trigger-bound producer functions and three scheduled/utility producers that insert into `admin_operations_events`. This is the deployed event inventory discovered by searching function definitions and database triggers; it is not a claim that every possible backend event source has been exhaustively audited.

| Producer / source table | Events observed in function definition | Category | Severity behaviour |
|---|---|---|---|
| `emit_admin_cargo_validation_event` / `customer_bookings` | Booking has missing/invalid cargo weight or dimensions; event is resolved when required details become valid. | cargo | attention |
| `emit_admin_cargo_measurement_review_event` / `driver_cargo_measurements` | Driver cargo measurement submitted, approved, rejected, or needs review. | cargo | attention for review/rejection; info for approval |
| `emit_admin_combined_load_review_event` / `driver_cargo_load_verifications` | Combined cargo load verification approved, rejected, or needs review. | cargo | attention for review/rejection; info for approval |
| `emit_admin_vehicle_capacity_event` / `driver_vehicle_capacity_profiles` | Vehicle capacity verification approved, rejected, or needs review. | cargo | attention for review/rejection; info for approval |
| `emit_admin_cash_deposit_event` / `driver_cash_deposits` | Cash deposit proof submitted, rejected, expired, or reconciled. | payments | attention for submitted/rejected/expired; info for reconciled |
| `emit_admin_dispatch_offer_event` / `driver_delivery_offers` | Offer accepted, declined, expired, cancelled, or deferred. | dispatch | attention for decline/expiry/cancel; info for accepted/deferred |
| `emit_admin_driver_payout_event` / `driver_delivery_payout_queue` | Payout queued, held, failed, reversed, or paid. | payments | critical for failed/reversed; attention for queued/held; info for paid |
| `emit_admin_support_escalation_event` / `support_conversations` | Conversation escalated to human support queue. | support | attention |
| `process_driver_document_expiry` | PrDP expired or due to expire in 30/7 days. | driver | critical for expired; attention for 30/7-day reminders |
| `generate_daily_admin_operations_digest` | Daily summary of bookings, completed/failed deliveries, unresolved alerts, cash liabilities and payout exceptions. | system | info |
| `generate_weekly_admin_operations_digest` | Weekly summary of the same operational measures. | system | info |

The eight trigger bindings were confirmed against live PostgreSQL trigger metadata. The three utility/scheduled producer definitions were confirmed in the database, but this inventory does not independently verify their cron schedule or when they last ran.

### 14.1 Policy implications

- **Critical:** currently used for expired PrDP and failed/reversed Driver payouts. These are plausible immediate Admin alerts, but the exact recipient group and acknowledgement requirement still need approval.
- **Attention:** currently used for cargo review, cash deposit exceptions, dispatch offer failures, support escalations, and PrDP renewal reminders. These should not all necessarily page the same Admin role; finance, dispatch, cargo review, and support may need different recipients.
- **Info:** currently used for successful verification/reconciliation, accepted/deferred offers, and daily/weekly digests. Staging currently has informational pushes disabled, which avoids turning every routine completion into a system notification.
- **Event payloads include operational identifiers and metadata** such as driver user IDs, waybills, measurement IDs, payout IDs, and amounts. The deployed sender currently sends only the event title/message to the push channel, not the full JSON payload. Keep it that way; retrieve details only after authenticated navigation to the Admin operations screen.
- Some event messages include a waybill in plain text (for example payout status). Review message templates for privacy and lock-screen exposure before enabling broader notification delivery.
- The current severity-only global preferences cannot express separate Finance, Dispatch, Cargo, Driver Compliance, and Support recipient groups. Prefer a server-side routing matrix keyed by category/source/severity and authorised role/on-duty state, while retaining the existing event table and HMAC dispatch trigger.

This inventory supports a narrower next step: review and approve the Admin routing matrix against these actual producers before changing any live behaviour.


## 15. PR #132 consent and native FCM endpoint compatibility audit — 2026-12-28

This section records a read-only comparison of the PR #132 branch `fix/device-permission-setup-persistence-20261228`, its native bridge, and the deployed staging Edge Function interface. It does not modify runtime code or the deployed project.

### 15.1 Blocking endpoint mismatch

- The native bridge at `source/public/native-fcm-entry.js` invokes `client.functions.invoke("native-push-tokens", ...)` for token registration.
- A direct lookup of the deployed Edge Function slug `native-push-tokens` in staging project `tagkbropgzthsbjlhyvz` returned `Function not found`.
- The deployed `push-notifications` Edge Function (active version 26 at the time of the earlier inventory) contains authenticated `register` and `unregister` actions for Android FCM tokens in `fcm_device_tokens`.
- Its registration contract accepts an authenticated request with `action: "register"`, the allowlisted `app_id`, and `token`; it derives `user_id` from the validated bearer session and upserts the token. Its unregister contract accepts `action: "unregister"`, `app_id`, and `token`, and deletes only the matching authenticated user's token for that app.
- Therefore, as currently written, PR #132's bridge does not call the deployed registration interface. Token registration cannot be considered functional until the bridge is aligned with the deployed endpoint or a separately reviewed endpoint is deliberately created and deployed.
- The deployed sender's `push-notifications` function also has a distinct outbound-send path. Do not confuse the authenticated token-management actions with the privileged send path.

### 15.2 Consent ordering and token callback race

- PR #132's `first-use-setup.js` calls `enableFromUserGesture()` and only saves `notifications: "granted"` after that promise returns successfully.
- The native bridge calls `PushNotifications.register()` inside `enableFromUserGesture()`. The FCM registration callback can arrive asynchronously while the app-specific persisted choice is still missing or non-granted.
- The bridge's `saveToken()` does not read or enforce the persisted `swifthaul-device-setup-v2-<app>` notification choice before making a server upsert.
- The bridge's `registerIfAllowed()` is triggered by `account-ready` and checks Android OS permission only. It does not check the separate SwiftHaul app consent choice before registering.
- Required correction: persist an explicit granted choice before starting native registration; re-check it immediately before every server upsert and retry; bind each asynchronous registration attempt to the current authenticated user, app ID, and installation; discard stale callbacks after account changes; roll back to a non-granted state if registration setup fails.

### 15.3 Withdrawal and account lifecycle gaps

- PR #132 provides a way to reopen the setup panel, but its notification control is an enable/review action. There is no explicit in-app disable/withdraw choice.
- The native bridge's `account-cleared` handler only sets `accountReady = false`. It does not call the deployed `unregister` action, clear `pendingToken`, or invalidate in-flight registration callbacks.
- The deployed `push-notifications` endpoint supports authenticated unregister, but the bridge currently neither calls that endpoint nor supplies a deliberate withdrawal flow.
- Required correction: when the user withdraws consent, persist a non-granted state first, stop retries, clear pending token state, and invoke authenticated unregister for the current user/app/token. On sign-out or account switch, detach the old account's token and prevent stale callbacks from re-registering it. A stable installation identifier and an explicit product decision about device/app-level versus account/app-level consent remain necessary.

### 15.4 Additional safeguards before enabling native push

- The current notification deep-link handler accepts any same-origin URL. Same-origin checking alone is not an app route allowlist; use fixed route keys mapped to approved destinations and validate allowed parameters.
- The deployed token table is protected by RLS and restricted table grants from the earlier read-only audit; token mutation should remain mediated by the authenticated Edge Function. Do not grant direct client table access as a workaround.
- Keep browser Web Push separate from native FCM. Do not use browser subscription cleanup as a substitute for native token unregister.
- Do not treat successful Android OS permission as SwiftHaul consent. The two are separate gates.
- Add automated tests for consent-before-register, token callback race, account switch/sign-out, explicit withdrawal/unregister, retry cancellation, stale callback rejection, endpoint action contract, and deep-link route allowlisting.
- The current PR #132 static test does not cover these native FCM lifecycle cases. It also still pins Geolocation 7.1.8 on its branch while PR #131 proposes 8.2.7; coordinate that assertion during integration.

### 15.5 Recommended implementation sequence — approval-gated

1. Resolve the endpoint mismatch by targeting the existing deployed `push-notifications` authenticated token-management contract, after verifying its complete current source and deployment parity, or by explicitly approving a new dedicated endpoint.
2. Implement the consent gate and ordering before any token callback can reach the server.
3. Add explicit notification withdrawal and authenticated unregister, including sign-out/account-switch cleanup.
4. Add installation identity, stale-callback protection, and fixed deep-link routing.
5. Add dedicated automated tests and update the Capacitor version assertion when the dependency branches are coordinated.
6. Only after review and explicit approval, plan native sync, Firebase config injection, APK builds, and physical-device tests.

No Edge Function, database, secret, runtime code, workflow, APK, or deployed setting was changed during this audit.


## 16. Source implementation draft prepared — 2026-12-28

A separate draft implementation PR is now open: [PR #134 — Native FCM consent and token lifecycle for all three apps](https://github.com/Bongat061-SwiftHaul-SA/swifthaul-sa-staging/pull/134). It is stacked on PR #132 and remains unmerged.

The source-only draft:
- Replaces the nonexistent `native-push-tokens` function call with the deployed authenticated `push-notifications` register/unregister actions.
- Writes the app-specific consent grant before invoking Android registration and gates token uploads/retries on the persisted choice.
- Adds a native notification withdrawal action, authenticated token cleanup, account lifecycle checks, and a strict route-key allowlist.
- Aligns all three app manifests and lockfiles to Capacitor 8 and Push Notifications 8, matching the versions proposed in PR #131.
- Adds static contract assertions. GitHub Actions run #56 completed successfully on implementation commit `63459abbda1116414eb8249d1f4507b424152e01`.

### 16.1 Remaining release blockers

- The staging APK workflow was deliberately left unchanged. The new native bridge is not yet bundled or loaded into APKs; workflow wiring and APK builds require separate approval.
- The three Firebase Android registrations were user-confirmed, but matching `google-services.json` files and GitHub secret names/configuration have not been verified or added. FCM token acquisition is therefore unverified.
- The deployed token endpoint does not accept or persist an installation identifier. The draft uses a stable local identifier only to reject stale asynchronous work; server-side installation identity still requires an approved backend contract.
- Unregister retry state is in memory. A durable cleanup queue across app closure/offline periods would require a backend design and is not included.
- No native sync, APK build, physical-device test, live FCM send, secret read, Edge Function change/deploy, database change, merge, or release was performed.

The implementation remains approval-gated. Review order remains PR #131/PR #132 dependency and consent coordination, then PR #134 source review, then a separately approved Firebase configuration and APK/device validation phase.


## 17. Firebase Android configuration and APK workflow audit — 2026-12-28

A read-only source review was performed against the native FCM implementation branch and its staging APK workflow.

### 17.1 Findings

- The three Capacitor configuration files declare the expected app IDs:
  - Customer: `za.co.swifthaul.customer`
  - Driver: `za.co.swifthaul.driver`
  - Company Admin: `za.co.swifthaul.company`
- Those Capacitor config files do not declare Firebase-specific configuration.
- The current `.github/workflows/build-staging-android-apks.yml` creates a fresh Android project at build time with `npx cap add android`, then runs `npx cap sync android`.
- The workflow currently has no step to retrieve or decode a per-app `google-services.json`, no Firebase config secret references, and no step to apply the Google Services Gradle plugin.
- The workflow does not commit or preserve generated Android Gradle files between runs; the native Android project is generated during each workflow run.
- Repository code search for `google-services.json`, `com.google.gms.google-services`, and Firebase Android initialization/configuration returned no matching source files in the indexed default branch. This search is supporting evidence only, not proof about unindexed files or GitHub Actions secret storage.
- The available GitHub connection does not expose a safe repository Actions-secret-name listing operation in this session. No secret values were requested or read, and no secret name should be guessed.
- The user-confirmed Firebase registrations do not establish that the matching Android configuration files have been downloaded or securely supplied to CI.

### 17.2 Required configuration design

Before enabling APK FCM builds, prepare and verify a separate Firebase Android app configuration for each package ID. Do not place service-account credentials or other server credentials in the APK. The Android client configuration file is not a server credential, but it should still be supplied to the build through a controlled GitHub Actions secret or protected file mechanism rather than committed to the repository.

The build design should:
1. Validate each supplied Android config's `package_name` against the matrix app ID before writing it to the generated Android project.
2. Place the matching file at the generated Android app module's expected `google-services.json` path before Gradle executes.
3. Apply a compatible Google Services Gradle plugin in the generated app module and pin the plugin version.
4. Keep the three app configurations isolated so one app cannot accidentally build with another app's Firebase project/app registration.
5. Fail closed when a file is missing, malformed, or has a package-name mismatch; do not silently build an APK without FCM configuration.
6. Never print the JSON file or secret contents in workflow logs or artifacts.
7. Keep the server-side Firebase service-account secret exclusively in the deployed Edge Function secret store; do not inject it into Android builds.

Potential secret names must be agreed and verified by the repository owner before workflow changes. Names such as `FIREBASE_CUSTOMER_GOOGLE_SERVICES_JSON_B64`, `FIREBASE_DRIVER_GOOGLE_SERVICES_JSON_B64`, and `FIREBASE_COMPANY_GOOGLE_SERVICES_JSON_B64` are only naming proposals, not verified existing secrets.

### 17.3 PR coordination

PR #134 currently contains the Capacitor 8 / Push Notifications 8 manifest and lockfile changes that overlap PR #131. The branch comparison against PR #131 is diverged (PR #134 is 21 commits ahead and 5 behind that branch), so these dependency changes must be reconciled after PR #131 is reviewed/merged; do not merge both branches independently without resolving the shared dependency history.

PR #134 remains source-only. The APK workflow has deliberately not been modified, no Android project was generated, and no APK was built. Adding Firebase configuration injection, Google Services Gradle wiring, native FCM bridge bundling, and device validation remains a separate approval-gated phase.
