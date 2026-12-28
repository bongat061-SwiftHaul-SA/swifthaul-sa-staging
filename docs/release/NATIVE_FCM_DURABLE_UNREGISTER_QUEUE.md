# Native FCM unregister cleanup: durable queue design

## Status

Design note only. This document does not change the native FCM runtime, Supabase Edge Functions, database schema, Firebase configuration, or notification delivery.

## Problem

The current native bridge keeps a failed unregister operation in the in-memory `pendingUnregister` variable. A process restart loses that pending operation. The FCM token itself is stored locally, but the original account context is not durably associated with the pending cleanup.

## Required design

Persist one app-scoped pending cleanup record in local device storage. The record must contain only:
- the exact SwiftHaul Android app ID;
- the original authenticated Supabase user ID;
- the FCM token awaiting unregister.

Do not persist access tokens, refresh tokens, or session objects.

## Safety rules

1. Write the pending record before attempting network cleanup.
2. Retry only after obtaining a fresh authenticated session whose user ID exactly matches the record's original user ID.
3. Never use a newly signed-in different user's credentials to unregister the old user's token.
4. Keep the pending record if offline, unauthenticated, account-mismatched, or the server does not confirm success.
5. Clear the pending record only after the deployed `push-notifications` Edge Function confirms successful unregister.
6. Keep notification consent disabled immediately when the user withdraws it; cleanup failure must never restore consent.
7. Keep registration blocked while a pending cleanup for this app installation remains unresolved.
8. Scope storage keys independently to Customer, Driver, and Company Admin.
9. Validate record shape, app ID, user ID and token length when reading local storage. Treat malformed data as unusable; never send it to the server.
10. Do not log FCM tokens or authentication credentials.

## Retry points

- app startup after authentication is restored;
- the app's `account-ready` event;
- the browser/native `online` event;
- an explicit notification setup retry after the original account signs in again.

## Regression tests required

- cleanup survives a simulated process restart;
- offline withdrawal persists the cleanup record;
- the original account can complete cleanup after signing in again;
- a different account cannot submit the old token for unregister;
- a failed server response leaves the record intact;
- a confirmed unregister removes the record;
- cleanup for one app ID cannot affect another app ID;
- malformed local records never trigger a network call;
- pending cleanup blocks new token registration;
- existing explicit-consent and account-switch protections remain intact.

## Acceptance boundary

Static tests are necessary but not sufficient. Before release, verify on physical Android devices with test accounts and non-production notification traffic. No live push, payment, production migration, or deployment is authorized by this design note.
