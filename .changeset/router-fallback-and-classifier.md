---
"@tuttiai/router": patch
---

A fallback tier on the same provider is no longer tried after an authentication or bad-request failure, a failed LLM classifier call routes to the medium tier instead of failing the request, and a missing `large` tier resolves to the strongest tier below it rather than the first one listed.
