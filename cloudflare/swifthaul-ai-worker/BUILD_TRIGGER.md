# SwiftHaul AI Worker build trigger

This documentation-only commit triggers the first connected Cloudflare build for the existing `swifthaul-ai-api` Worker.

The Worker configuration is in `wrangler.jsonc` and its entry point is `src/index.js`.

AI remains disabled until the Gemini deployment and health checks are verified. Do not enable billing or configure a paid fallback.
