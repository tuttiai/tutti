---
"@tuttiai/core": patch
---

A tool-cache hit now passes the same afterToolCall hooks, error redaction and prompt-injection scan as a fresh result. The cache holds the raw result, and a hit returned it to the model wrapped but otherwise untouched, so a redacting hook was bypassed and no `security:injection_detected` event fired. Only the tool execution is skipped on a hit.
