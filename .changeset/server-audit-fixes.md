---
"@tuttiai/server": patch
---

Server audit fixes. Error responses and the `/run/stream` error frame redact keys through `SecretsManager`; the rate limiter now runs ahead of auth, so failed authentication attempts are counted and limited by client IP; a malformed `/realtime` frame gets an error frame back instead of crashing the process.
