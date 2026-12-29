# WhatsApp Workers AI bridge

The contact Worker exposes a private `POST /whatsapp/ai-generate` endpoint. It generates a suggested support reply only; it does not send WhatsApp messages, write support records, change conversation status, or enable AI automatically.

## Required secret

Configure the same independently generated secret in both places:

- Cloudflare Worker `swifthaul-contact-api`: secret binding `WHATSAPP_BRIDGE_SECRET`.
- Supabase Edge Functions: secret `WHATSAPP_BRIDGE_SECRET` for the `messaging-webhook` function.

Generate a unique value locally (for example, `openssl rand -hex 32`). Enter it directly into each provider's secret manager. Never commit it to Git, paste it into a chat, or reuse the Meta App Secret or any other credential.

## AI gate

The Worker already has an `AI` binding and an `AI_ENABLED` variable. Keep `AI_ENABLED=false` until the Supabase webhook integration, WhatsApp opt-out handling, human takeover, 24-hour messaging-window checks, outbound idempotency, and delivery-receipt handling are implemented and tested.

The endpoint rejects requests unless the shared secret is configured and valid. It also rejects requests while `AI_ENABLED` is not exactly `true`.

## Endpoint contract

- Method: `POST`
- Path: `/whatsapp/ai-generate`
- Authentication: `Authorization: Bearer <WHATSAPP_BRIDGE_SECRET>`
- JSON body: `{ "role": "customer" | "driver", "messages": [{ "role": "user" | "assistant", "content": "..." }] }`
- Success: `{ "success": true, "handoff": boolean, "reply": "..." }`

The caller remains responsible for checking conversation state, opt-out, the WhatsApp 24-hour customer-service window, provider message-ID deduplication, and whether a human agent owns or has paused the conversation. A `handoff: true` result must pause AI and notify the human support queue; it must not be sent as an ordinary AI reply.

No customer-facing WhatsApp message is sent by this endpoint.
