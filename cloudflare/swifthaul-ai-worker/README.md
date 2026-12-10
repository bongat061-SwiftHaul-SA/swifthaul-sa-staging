# SwiftHaul AI Worker

This Worker powers the SwiftHaul staging landing-page assistant with Cloudflare Workers AI. It does not use an OpenAI API key.

## Cloudflare setup
1. Create or open the Worker named `swifthaul-ai-api`.
2. Paste `src/index.js` into the Worker editor.
3. In **Settings → Bindings**, add an AI binding named exactly `AI`.
4. Add a variable `AI_ENABLED` with value `false` while testing configuration.
5. Deploy and check `/health`. It should report `enabled:false`.
6. After the staging assistant and support handover have been tested, set `AI_ENABLED=true`.

## Free allowance and safeguards
Cloudflare Workers AI currently includes 10,000 Neurons per day at no charge. On the Workers Free plan, requests fail after the free daily allowance is exhausted; they do not automatically become paid usage. Do not switch this Worker to a paid usage plan or enable paid fallback without separate approval. The selected model is `@cf/zai-org/glm-4.7-flash`, listed by Cloudflare among models available on Workers Free.

## Origins
The Worker only accepts the staging GitHub Pages origin and localhost development. Add another origin only after verifying the exact staging hostname. Do not add the live SwiftHaul domain until explicitly approved.

## Human support
The intended agent identity is `support@swifthaul-sa.co.za`. The in-chat human-support inbox, authenticated agent access, message persistence and real-time replies require the separate support-inbox backend and agent interface. Do not represent the handover as operational until those components have been deployed and tested.
