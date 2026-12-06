---
"@tuttiai/core": patch
---

A failure at the start of an OpenAI stream now throws `ProviderError` (or `AuthenticationError` for a bad key), the same as `chat()`, so the runner's retry covers a 429 or 5xx at stream start instead of ending the run. It threw a plain `Error` before.
