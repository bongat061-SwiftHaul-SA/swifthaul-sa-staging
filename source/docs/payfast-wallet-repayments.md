# Archived: legacy PayFast wallet repayment design

> **Retired — do not use.** SwiftHaul does not use PayFast. No PayFast wallet checkout, notification, or settlement is supported. Any future online wallet-loan repayment must use the approved Paystack implementation only. Cash remains separate from online payments.

This file is retained only as a historical design record. It is not an implementation guide, deployment checklist, or release instruction.

- Do not configure or restore PayFast credentials, checkout URLs, webhook handlers, database settlement functions, or customer UI.
- The old PayFast booking, wallet checkout and notification endpoints are retired with HTTP 410.
- Legacy PayFast settlement RPCs are inert and their execution privileges are revoked from API roles.
- Existing historical PayFast transaction rows and identifiers are retained unchanged for audit/reference only. They are not converted into Paystack transactions or settled through PayFast.
- The current Customer wallet repayment candidate is the separate Paystack-only implementation in PR #198. It remains a draft until reviewed, tested and explicitly approved.
- Never treat browser return/cancel parameters as payment confirmation. Settlement must come from the verified Paystack server-side flow.

For current approved payment policy, use Paystack only for new online payments.