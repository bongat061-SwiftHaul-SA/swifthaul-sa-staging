# Archived: legacy PayFast booking integration

> **Retired — do not use.** SwiftHaul does not use PayFast. PayFast checkout, notifications and settlement are disabled. All new online booking payments must use Paystack. Cash remains a separate payment method.

This file is retained only as a historical record of the former sandbox integration. It is not an implementation guide, setup guide, or release instruction.

- Do not configure or restore PayFast credentials, merchant IDs, passphrases, endpoints, callbacks, or checkout UI.
- The old PayFast checkout endpoints and notification endpoint return HTTP 410.
- Legacy PayFast settlement RPCs are inert and their execution privileges are revoked from API roles.
- Existing historical transaction rows and identifiers are retained unchanged for audit/reference. They are not converted into Paystack transactions and are not processed by PayFast.
- Use the dedicated Paystack booking initialization and verified Paystack webhook for new online payments.
- Do not mark a booking paid from a browser return URL. Only the verified Paystack settlement flow may confirm a Paystack payment.

For current payment behavior, consult the active Paystack implementation and its regression tests.