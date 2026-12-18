# SwiftHaul SA — staging browser previews

This repository publishes the Customer, Driver and Company Admin browser apps from the `feature/reference-image-mobile-apps-staging` branch of the main SwiftHaul repository. It is isolated from the production website.

- Customer: `/customer/`
- Driver: `/driver/`
- Company Admin App: `/company/`
- Customer Website Portal: `/customer-portal/`
- Driver Website Portal: `/driver-portal/`
- Company Admin Website: `/company-portal/`


Staging rebuild trigger: force browser cache refresh for the reference design stylesheets, 2026-11-22.

Staging refresh: publish latest three-platform browser bundles and companion website footers after smoke-test corrections. 2026-11-22.

Staging refresh: mobile navigation containment and independent app workspaces.

Staging refresh: remove mixed legacy dashboard elements and keep the reference-style driver home as the single home layout.

Staging refresh: simplify Customer, Driver and Company Admin navigation; group secondary tools under More. 2026-11-22.

Staging refresh: remove redundant Navigate workspace dropdown; keep direct page navigation and More menu. 2026-11-22.

Staging refresh: rebuild Customer booking into a simple three-step pickup, parcel and review flow. 2026-11-22.

Staging refresh: match Customer booking screen to original Delivery Tracking graphite, route-map and silver-action design. 2026-11-22.


Staging rebuild requested for the approved SwiftHaul Premium Graphite three-app frontend refresh (2026-11-22). Production remains unchanged.

Staging refresh: style Customer booking to match the original Delivery Tracking reference screen. 2026-11-22.


Staging refresh: publish three focused mobile apps and three separate full-featured customer, driver and company websites. Original three-phone reference image remains unchanged; production remains untouched. 2026-11-22.

Staging refresh: enforce app-only core navigation and route customer payments and driver account tools to their separate website portals. 2026-11-22.

Staging refresh: fix driver navigation page-state reference and refresh script cache. 2026-11-22.

Staging refresh: correct Driver Map portal's shared map-context script path. 2026-11-22.

Staging routing refresh: 2026-11-22.

Staging routing guard: 2026-11-22.

Staging refresh: restore Driver Premium and cash operations endpoints; correct insurance status GET request. 2026-11-22.

Staging refresh: publish Driver onboarding submission-button fix from app commit 4591a265f826ed44ca99035030a864f1e68a7f55. Staging only; production unchanged. 2026-11-23.

Staging refresh: bump Driver onboarding script cache after direct-submit fix; app commit 6177cc9411762dbcb94199a51de43a77710412da. Production unchanged. 2026-11-23.


<!-- staging-refresh -->
Driver onboarding submit form-scope fix: 2026-11-23.

Staging refresh: driver onboarding validation diagnostics 2026-11-23 16:30 SAST.

Staging refresh: Customer Your bookings redesign with searchable status filters and graphite/silver delivery cards, 2026-11-29. Source: `feature/reference-image-mobile-apps-staging`.


## Current staging publisher

The active publisher is `.github/workflows/publish-staging-pages.yml`. Until the source-consolidation pull request is merged, the `main` branch still checks out application source from the separate `swifthaul-sa` repository. The consolidation feature branch has imported that source into `source/` and switches the publisher to the local copy; see the section below for the exact source commit and validation result.


Staging rebuild: Customer payment preference is now rendered as explicit buttons, Terms modal and consent text use enforced high-contrast styling, vehicle selection artwork has been refreshed, and referral codes are entered at new-account registration only (source updates 6c114158, 81a51db4, d262ec16, 271475d0, 739752ba, 1687da95).


Staging refresh: align Customer booking wizard panels, inputs, vehicle cards and payment/terms surfaces with the graphite-silver app theme; selected vehicle gets full-card silver-blue glow. Source commit c1a6b87b.

Staging refresh: apply verified Customer booking navy/silver-blue theme, 2x2 vehicle picker, and full-card selected glow; update stylesheet cache key. Source commits 17a4bd65 and 386c53d6. Production unchanged.


Latest staging update (7 December 2026): interactive Game Boost shop controls are being tested in the Customer app. Costs: extra life 100, continue +30 seconds 150, add 100 game-score points 100, skip one stage for the current run 300. Purchased game score and bonus play time do not count toward Dash Rewards or cash-out.


Game Boost shop implementation update: server-verified spending is enabled in the isolated staging backend. The Customer app offers 100-point extra life, 150-point +30-second continue, 100-point +100 game score (excluded from Dash Rewards), and 300-point one-stage skip for the current run only.

Staging source refreshed after the final active-run eligibility guard for the Extra Life purchase.


Staging rebuild: Customer and Driver full-screen EULA read-through overlay with fixed bottom acceptance, locked until the agreement is scrolled to the end; signup acceptance version and timestamp are recorded in the Supabase Auth account metadata. Source branch: fix/legal-register-selected-pdf-20261210. 2026-12-13.

Staging rebuild: align the legal-register terms acceptance timestamp with the exact EULA checkbox acceptance time for both Customer and Driver. 2026-12-13.


Legal read-through update (2026-12-13): Customer and Driver sign-up now use one full-screen graphite document overlay with silver accents for the EULA/Terms and POPIA Privacy Notice. Each document has its own fixed bottom acceptance panel and checkbox; acceptance remains disabled until that document is scrolled to its end. Exact acceptance timestamps are recorded separately in signup metadata. Staging source: `bongat061-SwiftHaul-SA/swifthaul-sa` branch `fix/legal-register-selected-pdf-20261210`.


Staging rebuild: retire legacy legal modal and enforce one capture-phase full-screen legal reader.

Staging build retry trigger: ensure the latest single legal-reader patch is published.


Staging rebuild: publish Company Admin EULA acceptance labels and per-record document links from the legal register.

Staging rebuild: publish Customer Terms version 2026-12-14-customer-eula-v2 with live booking prices and tax invoice wording.

Staging rebuild: Customer Terms now state approved commercial tariffs and reserve VAT/tax-invoice treatment for accountant confirmation.


Staging publication verification updated for accountant-reviewed VAT and tax-invoice wording.


## Consolidated source-of-truth architecture (feature branch)

The consolidation work is being prepared on `chore/consolidate-platform-source-into-staging`. The complete application and Supabase source snapshot is now stored in the tracked `source/` directory, including the three browser apps, build scripts, Supabase Edge Functions, and migrations.

- Imported from `bongat061-SwiftHaul-SA/swifthaul-sa`, branch `fix/mandatory-prdp-all-delivery-drivers-20261218`.
- Exact imported source commit: `839722074891f9c0b543648fb19b8fceaf25925d`.
- Import verification and the local browser build plus staging overlays passed in GitHub Actions.
- The proposed Pages publisher now builds from the tracked local `source/` directory; it no longer needs to check out the other repository.
- Existing root-level staging landing page, support/privacy files, Company Admin overrides, and build validations remain in place.

This is still a feature-branch change. It does not become active until the pull request is reviewed and merged. GitHub Pages, the custom domain, Supabase database migrations, Edge Function deployments, and Paystack payout settings are not changed by the import itself.
