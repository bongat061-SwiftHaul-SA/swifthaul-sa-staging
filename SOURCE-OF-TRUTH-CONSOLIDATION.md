# SwiftHaul source-of-truth consolidation

## Target

`bongat061-SwiftHaul-SA/swifthaul-sa-staging` is the intended single source of truth for the SwiftHaul browser applications, Supabase functions and migrations, staging overrides, and the GitHub Pages publisher for `https://swifthaul-sa.co.za/`.

## Imported source snapshot

- Source repository: `bongat061-SwiftHaul-SA/swifthaul-sa`
- Source branch: `fix/mandatory-prdp-all-delivery-drivers-20261218`
- Exact source commit: `839722074891f9c0b543648fb19b8fceaf25925d`
- Imported path in this repository: `source/`
- The snapshot includes application files, three independent browser app source trees, build scripts, Supabase Edge Functions, and Supabase migrations.
- Import automation verified required build inputs, mandatory PrDP functions and migration, Paystack webhook and payout functions, and committed the source snapshot to this feature branch.

## Build and publisher changes

- The existing publisher remains in `.github/workflows/publish-staging-pages.yml`.
- On this feature branch, its external checkout of `swifthaul-sa` has been replaced with checks for the tracked local `source/` tree.
- The build continues to run from `source/` and publishes only `source/dist/`.
- Existing staging root assets and overlays remain in the repository root: public landing page, support/privacy pages, Company Admin navigation/dispatch fixes, industry briefing, desktop workspace styling, and existing staging checks.
- A feature-branch validation workflow ran successfully: it verified source files, built the three apps from local source, applied the Company Admin overrides and landing/support/privacy overlays, and checked the established Customer, Driver, Company Admin and Admin output routes.
- The publisher workflow remains restricted to pushes to `main` or manual dispatch; feature-branch validation does not deploy GitHub Pages.

## Remaining review before merge

1. Review the full existing publisher verification job against the new local source tree and confirm all original assertions remain unchanged.
2. Review the PR diff and successful CI checks.
3. Merge only after review. The merge will cause the existing Pages workflow on `main` to build from the local snapshot; do not merge if the artifact is not intended to publish at that time.
4. Treat Supabase migrations and Edge Function deployment as a separate controlled release. Review migration order and schema state first; do not apply migrations automatically from the Pages workflow.
5. Keep production and Namhost unchanged.

## Safety boundary

This feature branch does not itself change the active `main` branch, GitHub Pages deployment, custom domain, Supabase database, Edge Function deployment, or payment settings. No production transfers or Paystack settings are activated by this work.
