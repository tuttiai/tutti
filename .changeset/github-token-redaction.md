---
"@tuttiai/core": patch
"@tuttiai/telemetry": patch
"@tuttiai/deploy": patch
---

Redact stateless GitHub App installation tokens in full, in every path. GitHub's `ghs_APPID_JWT` format (about 520 characters, rolled out from 27 April 2026) holds underscores, dashes and dots, so the old `ghs_` pattern, which stopped at the first underscore, left the whole token in the output. The patterns no longer depend on a word boundary, so a token that follows a newline or tab is caught when an event payload is redacted as JSON, and they no longer require a numeric app id. The telemetry span redactor and the deploy secret-like check now recognise the same tokens. Ordinary snake_case words that start with `ghs_` are still left alone.
