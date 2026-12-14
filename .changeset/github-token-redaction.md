---
"@tuttiai/core": patch
---

Redact stateless GitHub App installation tokens in full. GitHub's `ghs_APPID_JWT` format (about 520 characters, rolled out from 27 April 2026) holds underscores, dashes and dots, so the old `ghs_` pattern, which stopped at the first underscore, left the whole token in the output. Ordinary snake_case words that start with `ghs_` are still left alone.
