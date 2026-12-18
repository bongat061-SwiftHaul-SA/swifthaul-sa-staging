# SwiftHaul source-of-truth consolidation

## Target

`bongat061-SwiftHaul-SA/swifthaul-sa-staging` is the intended single source of truth for the SwiftHaul browser applications, Supabase functions and migrations, staging overrides, and the GitHub Pages publisher for `https://swifthaul-sa.co.za/`.

## Verified current state

- The default branch is `main`.
- `.github/workflows/publish-staging-pages.yml` currently checks out this repository as the publisher, then checks out `bongat061-SwiftHaul-SA/swifthaul-sa` branch `fix/mandatory-prdp-all-delivery-drivers-20261218` into `source/`.
- The workflow builds from `source/`, applies this repository's overrides and landing-page files, validates the three apps and their staging Supabase routing, and publishes `source/dist/` to GitHub Pages.
- The workflow includes staging-specific checks for Customer, Driver, Company Admin, mandatory PrDP onboarding, notifications, legal acceptance, responsive desktop workspaces, and local asset resolution. These checks and overrides must be retained.
- The current workflow also checks a root-level `cloudflare/swifthaul-ai-worker/src/index.js` file in this repository.
- The application and Supabase source are not yet self-contained in this repository. In particular, the current checkout step supplies `source/supabase/` and the build inputs.

## Required consolidation sequence

1. Import the complete, verified application source from the exact source branch above into a tracked `source/` directory in this repository. Preserve its build scripts, package manifests/lockfiles, application folders, Supabase configuration, Edge Functions, and migrations. Record the imported source commit SHA.
2. Compare the imported tree with the existing publisher overrides and verify there are no lost or conflicting files. Keep the existing landing page, privacy/support assets, Company Admin overrides, Cloudflare worker, and workflow checks.
3. Change the publisher workflow to use the tracked local `source/` directory and remove the cross-repository checkout only after the local build passes all existing verification steps.
4. Run a clean Node 22 build and the complete existing staging validation. Confirm the output still contains `/customer`, `/driver`, `/company`, and the established `/admin` alias, as well as the root landing page and support/privacy routes.
5. Review Supabase migrations and Edge Functions independently. Do not apply migrations, deploy payout workers, enable payout schedules, or activate live Paystack transfers as part of a Pages build.
6. Open a reviewed pull request and merge only after the staging artifact passes. Keep production and Namhost unchanged.

## Safety boundary

This branch is a preparation record only. It does not change the active `main` branch, GitHub Pages deployment, custom domain, Supabase database, or payment settings. The repository is not considered self-contained until steps 1–4 are completed and verified.
