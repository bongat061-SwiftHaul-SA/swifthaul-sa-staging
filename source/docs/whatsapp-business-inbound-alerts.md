# WhatsApp Business inbound support alerts

SwiftHaul receives WhatsApp Cloud API webhooks at:

`https://tagkbropgzthsbjlhyvz.supabase.co/functions/v1/messaging-webhook`

The existing `messaging-webhook` Edge Function handles Meta's GET verification and validates POST requests with `X-Hub-Signature-256` using the server-side `WHATSAPP_APP_SECRET`. It also retains the existing WhatsApp delivery-status and Twilio status callback handling.

## Meta app configuration

In Meta for Developers, open the SwiftHaul WhatsApp app and its Webhooks configuration:

1. Select the WhatsApp Business Account object.
2. Set the callback URL above.
3. Use the existing `WHATSAPP_WEBHOOK_VERIFY_TOKEN` configured in Supabase Edge Function secrets. Do not put the token in source control or the browser.
4. Confirm the app secret matches the server-side `WHATSAPP_APP_SECRET` secret.
5. Subscribe the app to the `messages` webhook field. This field carries inbound message events and outbound message delivery/read statuses.
6. Confirm the WhatsApp Business Account is subscribed to the app.

Do not rotate the app secret or verification token without updating the matching Supabase secrets.

## Inbound processing

- Verify Meta's signature before processing payloads.
- Store each inbound message once, keyed by Meta's message ID, in `public.whatsapp_inbound_messages`.
- Notify active Company Admin users through the existing `push-notifications` function.
- Push notifications are routed to registered web-push and Firebase Cloud Messaging devices; the notification payload uses `type: whatsapp-message` so the shared launcher can show an unread count while the app is open.
- Customer and Driver accounts continue to receive their existing delivery notifications. Incoming customer support messages alert Company Admin devices.
- The WhatsApp Business app remains the place where the support team reads and replies to conversations.

## Smoke test

Send a WhatsApp message to the SwiftHaul Business number from a separate phone. Confirm that the message is stored once, and that a subscribed Company Admin device receives a push alert while foreground and background/locked. A foreground Company Admin page should also show the unread count on the WhatsApp launcher.
