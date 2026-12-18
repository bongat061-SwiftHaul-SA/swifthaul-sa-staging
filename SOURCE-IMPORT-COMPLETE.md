# Imported source snapshot

The verified application and Supabase source snapshot has been imported into `source/` from commit `839722074891f9c0b543648fb19b8fceaf25925d` of `bongat061-SwiftHaul-SA/swifthaul-sa`, branch `fix/mandatory-prdp-all-delivery-drivers-20261218`.

The import job verified the build script, package manifests, Customer/Driver/Company Admin source, PrDP onboarding functions, Paystack webhook and payout functions, and the mandatory-PrDP migration. The separate `Validate self-contained SwiftHaul staging source` workflow now checks the local build and publisher overlays.

This import is on the consolidation feature branch only. It does not alter `main`, the GitHub Pages deployment, Supabase, or payment settings.
