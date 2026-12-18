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

## Required server-side contract

Before offering an add-on, the dispatch function must obtain a fresh server-side route for the Driver's remaining ordered stops, then calculate a candidate route that inserts the proposed pickup and drop-off in valid order.

For both baseline and candidate routes:
- Use the Driver's current verified location as the origin, when fresh location consent/presence is available.
- Use the remaining route stops in their stored sequence as intermediates and the final remaining stop as destination.
- Preserve pickup-before-drop-off ordering for the candidate booking.
- Request driving routes and the distance, duration, and encoded route geometry needed for verification.
- Reject missing, stale, malformed, or incomplete coordinates and provider errors.
- Calculate added road distance and added driving time from candidate minus baseline. Do not use straight-line distance as a substitute.
- Check vehicle suitability, legal payload, cargo dimensions, Driver-confirmed usable space, and maximum active jobs independently of route fit.
- Recheck route, capacity, Driver eligibility, and booking state at acceptance. A route verified at offer time can become stale.

The route provider result is evidence for dispatch only; it must not expose the Driver's live location or other customers' stop details to a Customer.

## Detour policy

Do not hard-code a commercial detour allowance based on straight-line kilometres. Store explicit, Admin-configurable limits for both additional road distance and additional driving time. Require both limits to be configured and enabled before stacked dispatch can be activated. Record baseline/candidate values, provider, calculation timestamp, and decision reason for audit.

A candidate is eligible only when all configured limits pass. Fail closed when no route, no fresh Driver location, provider timeout, quota/billing error, or incomplete stop sequence occurs. Do not silently fall back to OSRM or straight-line geometry for acceptance.

## Rollout and tests

1. Add the server key to Supabase secrets without changing the browser key.
2. Implement a small server-only Routes API adapter with timeout, bounded retries, strict response validation, and no key-bearing logs.
3. Unit-test stop insertion, pickup-before-drop-off, distance/time deltas, malformed coordinates, zero-length legs, missing geometry, stale location, timeout, quota errors, and threshold boundaries.
4. Integration-test against known Johannesburg routes and inspect returned road geometry and durations; do not use test output as a promise of live traffic accuracy.
5. Keep stacked offers disabled in staging until route verification and the Driver/Admin UI have passed end-to-end tests.
6. Do not deploy the new dispatch function or enable stacked offers as part of this documentation change.

## Explicit non-goals

This document does not authorise a new provider subscription, billing change, production secret change, Supabase deployment, live dispatch activation, or GitHub Pages deployment. It does not change the existing single-delivery dispatch flow.
