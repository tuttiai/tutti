---
"@tuttiai/knowledge": patch
---

Audit fixes for the knowledge voice. The configured `url` may no longer carry credentials, a query string or a fragment. Failures now distinguish 401/403, 404, 429 (reporting `Retry-After`), other 4xx and 5xx, and keep the fix hint when the service sends its own message. The token is scrubbed in raw and percent-encoded form. Responses over 2 MB are refused. Search results now carry an untrusted-content notice and are clipped in length, graph facts are capped per entity, base lists are bounded, and whitespace-only queries are rejected.
