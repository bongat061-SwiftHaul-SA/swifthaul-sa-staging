# SwiftHaul server-side Google Routes dispatch verification

## Current state

SwiftHaul already uses Google Maps JavaScript API in browser surfaces. The existing browser key is HTTP-referrer restricted and API-restricted to Maps JavaScript API. It is public by design and MUST NOT be reused by Supabase Edge Functions.

The Driver map's OSRM display fallback and browser-rendered DirectionsService route are not authoritative dispatch evidence. Browser-supplied route geometry, distance, duration, or detour values must never authorize a stacked delivery.

Stacked deliveries remain disabled in the feature branch. This is enforced both in the Edge Function and in the database acceptance RPC, so a race between the Edge Function precheck and the atomic acceptance transaction cannot bypass the temporary restriction. Single-delivery acceptance remains available.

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

Deno tests are in `source/supabase/functions/tests/google-routes-dispatch.test.ts`. The GitHub Actions run for commit `1a15c37b1d6ec5961dabcf3f9aee76b475ad12ec` passed the three-app build, browser checks, and Deno adapter tests.

**Important:** the adapter is not yet wired into `dispatch-offers`. It does not activate stacked dispatch.

## Confirmed database route data

The feature-branch migration `20261112002000_stacked_driver_delivery_capacity.sql` defines `driver_route_stops` with:
- `driver_id`, `order_id`, `stop_type` (`pickup` or `dropoff`), `sequence_order`
- `address`, `lat`, `lng`, `status` (`pending`, `arrived`, `completed`)

Rows are private to service role. Existing stop sequence is therefore available to the server and must be preserved when evaluating a new booking.

The migration `20261125000100_add_driver_online_gps_presence.sql` defines private `driver_online_locations` fields `driver_user_id`, `latitude`, `longitude`, `accuracy_m`, and `updated_at`. This is the potential route origin, but integration must enforce freshness and acceptable accuracy.

## Required integration contract

Before offering an add-on, dispatch must build both route sequences from trusted database rows:
- Baseline: fresh verified Driver location followed by every remaining route stop in stored sequence.
- Candidate: same sequence with the new pickup inserted before the new drop-off, preserving all existing stop order.
- Never accept browser-supplied route geometry, distances, durations, or detour values.
- Reject stale/missing Driver location, missing route stops, incomplete coordinates, and route sequences exceeding provider limits.
- Recheck route, capacity, Driver eligibility, and booking state at acceptance. A route verified at offer time can become stale.

The database acceptance RPC currently rejects every second active delivery until the complete verification contract is implemented. This atomic guard must not be removed merely because the Edge Function has checked a route.

The route provider result must not expose the Driver's live location or other customers' stop details to a Customer.

## Detour policy

Do not hard-code a commercial detour allowance based on straight-line kilometres. Store explicit, Admin-configurable limits for both additional road distance and additional driving time. Require both limits to be configured and enabled before stacked dispatch can be activated. Record baseline/candidate values, provider, calculation timestamp, and decision reason for audit.

A candidate is eligible only when all configured limits pass. Fail closed when no route, no fresh Driver location, provider timeout, quota/billing error, or incomplete stop sequence occurs. Do not silently fall back to OSRM or straight-line geometry for acceptance.

## Route-plan builder now present

`source/supabase/functions/_shared/dispatch-route-plan.ts` builds a deterministic plan from service-role database rows. It requires a GPS fix no older than 90 seconds, a reported accuracy of 50 metres or better, complete coordinates for every remaining stop, and unambiguous stored stop ordering. It preserves every existing stop in sequence and uses a conservative append-only policy: the new pickup then drop-off are added after all existing remaining stops. It rejects plans that exceed the adapter's 26-point bound. This avoids combinatorial route permutations and caps each verification at two Google Routes API calls (baseline and candidate).

The append-only policy is deliberately conservative and may not be commercially optimal; it must be reviewed against customer ETAs and Driver workflow before activation. The helper is currently unit-tested but is not yet wired into `dispatch-offers` or the acceptance RPC. The acceptance RPC continues to reject stacked deliveries.

## Remaining rollout

1. Create and restrict the separate server-side Google Routes API key; store it as the Supabase Edge Function secret.
2. Wire service-role reads of GPS presence and ordered route stops into the route-plan builder; reject any active booking whose remaining stops are missing or incomplete.
3. Add Admin-configurable distance/time thresholds and a separate disabled-by-default feature gate.
4. Persist a short-lived server-created verification snapshot tied to Driver, offer, route-stop IDs/order, GPS timestamp, and the candidate booking; acceptance must validate that snapshot atomically against current database state.
5. Implement offer-time and acceptance-time verification without weakening the atomic database acceptance boundary.
6. Add dispatch integration tests for stale GPS, GPS accuracy, missing stops, stop ordering, API quota/timeouts, capacity, and concurrent acceptance.
7. Test against representative Johannesburg routes; inspect geometry, road distances, and durations.
8. Keep stacked offers disabled until Driver/Admin UI and end-to-end tests pass.

## Explicit non-goals

This work does not authorise a new provider subscription, billing change, production secret change, Supabase deployment, live dispatch activation, or GitHub Pages deployment. It does not change the existing single-delivery dispatch flow.
