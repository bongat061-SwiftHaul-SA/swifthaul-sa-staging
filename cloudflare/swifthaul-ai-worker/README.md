# SwiftHaul AI Worker

This Worker powers the SwiftHaul staging AI support chat using the Google Gemini API. The Google API key stays server-side as a Cloudflare Worker secret and is never sent to the browser.

## Cloudflare setup
1. Open the Worker named \`swifthaul-ai-api\`.
2. Replace its code with \`src/index.js\`.
3. Add a Worker secret named \`GEMINI_API_KEY\` containing the Google AI Studio API key. Do not commit the key to GitHub or place it in frontend code.
4. Add a variable named \`AI_ENABLED\` with value \`false\` while testing configuration.
5. Keep the model set to \`gemini-3.5-flash-lite\`. This is a Flash-Lite model selected for a free-tier-first configuration.
6. Deploy and check \`/health\`. It should report provider \`Google Gemini API\`, \`configured:true\` and \`enabled:false\`.
7. Test the chat while \`AI_ENABLED=false\` (it must remain unavailable). Only set \`AI_ENABLED=true\` after the secret and Google project access have been verified.

## Cost and quota safeguards
- The Worker uses the Gemini API model \`gemini-3.5-flash-lite\`.
- Do not attach billing, enable paid usage, add a paid fallback, or change to a paid-only model without separate approval.
- If Google returns a quota or service error, the Worker returns a friendly unavailable message. It does not retry through a paid provider or fallback.
- Google AI Studio free-tier access is subject to Google's project eligibility and per-project quota. A model's free-tier pricing does not guarantee that every project is eligible. Verify the project's actual status in AI Studio before enabling the Worker.
- Keep \`AI_ENABLED=false\` until the Google key and project access are tested.

## Staging origins
The Worker only accepts the staging GitHub Pages origin and localhost development. Do not add the live SwiftHaul domain until explicitly approved.

## Human support
The Customer and Driver chat provides a separate WhatsApp handover for human support. Do not represent WhatsApp as an in-chat agent connection.
