# SwiftHaul AI Worker

This worker powers the staging landing-page chat using the OpenAI Responses API.

## Cloudflare Worker setup
1. Create a Worker named `swifthaul-ai-api`.
2. Paste the contents of `src/index.js` into its editor and deploy.
3. Add Worker secrets/variables:
   - Secret `OPENAI_API_KEY`: your OpenAI API key (never put this in the website or GitHub).
   - Variable `OPENAI_ENABLED`: `false` initially; change to `true` only after setting an explicit OpenAI monthly budget.
   - Variable `OPENAI_MODEL`: `gpt-6.2-luna` (optional).
4. Check `/health`; it should report enabled=false until the budget and key are configured.
5. The staging landing page calls `https://swifthaul-ai-api.swifthaul-sa.workers.dev/chat`.

The worker only accepts requests from the staging GitHub Pages origin, the SwiftHaul public domain, and localhost for development. Narrow the origin list to the actual staging origin if the deployment uses a different URL.
