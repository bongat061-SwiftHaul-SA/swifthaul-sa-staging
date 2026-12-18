# SwiftHaul server-side Google Routes dispatch verification

## Current state

SwiftHaul already uses Google Maps JavaScript API in browser surfaces. The existing browser key is HTTP-referrer restricted and API-restricted to Maps JavaScript API. It is public by design and MUST NOT be reused by Supabase Edge Functions.

The Driver map's OSRM display fallback and browser-rendered DirectionsService route are not authoritative dispatch evidence. Browser-supplied route geometry, distance, duration, or detour values must never authorize a stacked delivery.

The dispatch feature branch currently fails closed for stacked deliveries. Keep that behaviour until server-side road-route verification is configured and tested.

## Provider choice

Use Google Routes API (Compute Routes) as the first server-side provider so SwiftHaul can keep one mapping ecosystem. Do not add Mapbox or another provider unless Google Routes API proves unsuitable on cost, coverage, or operational reliability.

Create a separate Google Cloud API key for server-side use:
- Enable Routes API (Compute Routes) on the SwiftHaul Google Cloud project.
- Restrict the key to Routes API only.
- Keep it out of all browser assets, source control, logs, and client responses.
- Store it as the Supabase Edge Function secret `GOOGLE_ROUTES_API_KEY`.
- Configure billing, quotas, and budget alerts. Set quota limits where available.
- Do not weaken or repurpose the existing Maps JavaScript browser key.

If the Supabase deployment environment cannot support a reliable source-IP restriction, retain API restriction, secret storage, quota controls, and key rotation; do not pretend a browser referrer restriction protects a server key.

## Adapter now present on the feature branch

The server-only adapter is `source/supabase/functions/_shared/google-routes-dispatch.ts`. It:
- Calls Google Routes API Compute Routes from server-side code only.
- Requests distance, duration, and encoded route geometry using a field mask.
- Applies an eight-second request timeout and does not expose provider response bodies.
- Rejects malformed coordinates, missing route fields, provider errors, and absent API credentials.
- Compares baseline and candidate road distance/time against two independently configured limits.
- Reads limits from `DISPATCH_MAX_EXTRA_ROUTE_METERS` and `DISPATCH_MAX_EXTRA_ROUTE_SECONDS`.
- Reads the server credential from `GOOGLE_ROUTES_API_KEY`.
- Fails closed if either limit or the server credential is missing.

Deno tests are in `source/supabase/functions/tests/google-routes-dispatch.test.ts`. They cover thresholds, route metrics, detour rejection, missing configuration, malformed coordinates, provider errors, and incomplete responses. They have been committed but have not yet been executed in CI or a local Deno runtime.

**Important:** the adapter is not yet wired into `dispatch-offers`. It does not activate stacked dispatch. The existing feature-branch guard remains in place and must remain until trusted route-stop reconstruction, pickup/drop-off insertion, Admin-configured limits, Driver UI confirmation, and end-to-end tests are complete.

## Required integration contract

Before offering an add-on, dispatch must build both route sequences from trusted database rows:
- Baseline: fresh verified Driver location followed by every remaining route stop in stored sequence.
- Candidate: same sequence with the new pickup inserted before the new drop-off, preserving all existing stop order.
- Never accept browser-supplied route geometry, distances, durations, or detour values.
- Reject stale/missing Driver location, missing route stops, incomplete coordinates, and route sequences exceeding provider limits.
- Recheck route, capacity, Driver eligibility, and booking state at acceptance. A route verified at offer time can become stale.

The route provider result must not expose the Driver's live location or other customers' stop details to a Customer.

## Detour policy

Do not hard-code a commercial detour allowance based on straight-line kilometres. Store explicit, Admin-configurable limits for both additional road distance and additional driving time. Require both limits to be configured and enabled before stacked dispatch can be activated. Record baseline/candidate values, provider, calculation timestamp, and decision reason for audit.

A candidate is eligible only when all configured limits pass. Fail closed when no route, no fresh Driver location, provider timeout, quota/billing error, or incomplete stop sequence occurs. Do not silently fall back to OSRM or straight-line geometry for acceptance.

## Remaining rollout

1. Create and restrict the separate server-side Google Routes API key; store it as the Supabase Edge Function secret.
2. Confirm the authoritative route-stop schema and live Driver location source, then implement trusted stop-sequence reconstruction and pickup/drop-off insertion.
3. Add Admin-configurable distance/time thresholds and a separate disabled-by-default feature gate.
4. Run the Deno tests and add dispatch integration tests for stale locations, stop ordering, capacity, and acceptance-time revalidation.
5. Test against representative Johannesburg routes; inspect geometry, road distances, and durations.
6. Keep stacked offers disabled until Driver/Admin UI and end-to-end tests pass.

## Explicit non-goals

This work does not authorise a new provider subscription, billing change, production secret change, Supabase deployment, live dispatch activation, or GitHub Pages deployment. It does not change the existing single-delivery dispatch flow.
