# Zendesk Customer-only staging restore

This commit requests a fresh staging browser build from the current application source branch `fix/legal-register-selected-pdf-20261210`.

Scope: restore the existing Zendesk Messenger embed in `public/customer.html` only. Keep Driver, Company Admin, landing page, booking, pricing, payments, and WhatsApp handover unchanged.

This build is for validation only. Do not publish to production or enable the Gemini Worker.
