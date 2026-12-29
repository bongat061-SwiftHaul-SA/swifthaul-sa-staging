# SwiftHaul vehicle taxonomy parity review

**Status:** Draft implementation gate — no runtime or database changes in this document.

## Why this review exists

The Customer booking selector, booking API contract, driver profile, dispatch matcher, vehicle capacity table, and reporting need one stable vehicle taxonomy. The current source contains incompatible labels and broad normalization that can route unlike vehicles together.

## Current checked-in source evidence

Reviewed on 2026-12-29 from the main repository branch:

- `source/public/customer.html` currently submits `motorbike`, `light_commercial`, `closed_truck`, and `freight_truck`.
- The customer selector labels `light_commercial` as “Mini-Van / Light Commercial”, even though the approved product direction is a separate Bakkie category and Van category.
- The customer selector labels `closed_truck` as “H1 / Closed Truck” and describes it as 4-Ton; `freight_truck` is an unavailable 8-Ton category.
- The customer tariff table lists Motorbike, Van, 4-Ton Truck, and unavailable 8-Ton Truck. It does not define a Bakkie fare.
- `source/supabase/functions/dispatch-offers/index.ts` currently normalizes any value containing “bakkie”, “van”, or “panel” to `bakkie/panel van`, and any value containing “truck” or “ton” to `truck`. This collapses Bakkie and Van, and also collapses 4-ton and 8-ton.
- The same dispatch function uses the normalized string to compare booking and driver vehicles and to look up `vehicle_classes.max_concurrent_orders`. A fallback capacity of 1 is used if no exact capacity row is found.
- `source/supabase/migrations/20261103212154_add_auth_driver_dispatch_and_delivery_proof.sql` constrains the driver profile `vehicle_type` to `bike`, `bakkie`, `van`, or `truck`. That schema does not independently distinguish 4-ton from 8-ton truck.
- `.github/workflows/validate-customer-vehicle-classes.yml` references `source/tests/customer-vehicle-class-static-check.cjs`, but that test file was not present in the checked-in main-branch tree during this review. The workflow therefore needs repair or the missing test needs to be restored before it can provide the expected contract validation.

## Proposed canonical taxonomy

Use explicit, stable categories for new bookings and matching:

| Canonical category | Meaning | Existing source aliases to migrate at the application boundary |
|---|---|---|
| `motorbike` | Motorbike delivery | `bike`, `motorbike` |
| `bakkie` | Single-cab or super/extended-cab bakkie | Explicit Bakkie selection only |
| `van` | Enclosed panel van / light commercial van | Existing van or panel-van values only after product confirmation |
| `truck_4t` | 4-ton truck | Existing 4-ton / H1 / closed-truck values only after vehicle-class verification |
| `truck_8t` | 8-ton freight truck | Existing 8-ton / freight-truck values only after vehicle-class verification |

Do not infer a vehicle category from a broad substring such as “truck”, “van”, or “panel”. Resolve known legacy aliases explicitly and reject unknown values rather than silently routing them.

## Compatibility and data rules

1. Preserve existing booking identifiers, waybills, driver IDs, vehicle IDs, and historical booking values. Do not bulk-rewrite historical rows as part of the selector change.
2. Introduce canonicalization at explicit API boundaries. Keep a separately tested legacy alias map for reading existing records.
3. New booking creation must persist the canonical category after the pricing contract has been agreed.
4. Driver eligibility must compare canonical categories. Do not allow a 4-ton driver to match an 8-ton booking, or a Bakkie to match a Van, unless a future documented compatibility matrix explicitly permits it.
5. Capacity must be keyed by the same canonical category. Missing capacity configuration must fail closed; do not silently fall back to a different category's capacity.
6. Reporting and category economics must group the five canonical categories separately. Historical values may be mapped for read-only reporting only when their meaning is unambiguous.
7. Keep vehicle suitability and load fit separate from the fare calculator. A load description is not proof of GVM, payload, towing rating, or safe fit.
8. Towing capacity must only be displayed for a compatible, verified vehicle model. “Up to 3,500 kg” is not a universal Bakkie claim.

## Decisions required before runtime implementation

- Confirm the Bakkie customer tariff and whether its price follows an existing approved commercial tariff or requires a new approved tariff. Do not invent or copy the Van tariff.
- Confirm the exact legacy meaning of `light_commercial` records before mapping them to Bakkie or Van.
- Confirm whether the existing `closed_truck` records are all 4-ton and whether `freight_truck` is always 8-ton.
- Confirm how driver records represent vehicle size today and which verified registration/GVM evidence supports 4-ton and 8-ton eligibility.
- Confirm the canonical database schema and migration lineage against the live staging migration ledger before proposing any schema migration.

## Required automated checks before merge

- Customer selector exposes the approved five distinct categories, with 8-ton disabled until dispatch availability is explicitly enabled.
- Booking payload and quote response preserve the selected canonical category without changing tariff amounts.
- Legacy aliases are mapped only through an explicit allowlist; unknown aliases are rejected.
- Dispatch matching tests prove Bakkie ≠ Van, 4-ton ≠ 8-ton, and motorbike remains distinct.
- Capacity lookup is exact and fails closed when a canonical class is missing.
- Historical booking values and waybills remain unchanged.
- Category reporting separates Bakkie, Van, 4-ton, and 8-ton.
- No payment, notification, payout, location tracking, or dispatch side effect occurs in tests.

## Release gate

This is a source-parity and decision document only. Keep dispatch volume on HOLD until the canonical taxonomy, verified vehicle eligibility, category-specific tariff contract, and device acceptance evidence are complete. Do not merge, migrate, deploy, or build/release APKs as part of this review.
