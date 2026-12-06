---
"@tuttiai/twitter": patch
---

Security and correctness audit of the Twitter voice. Post length is checked the way the platform counts it (URLs as 23, emoji and CJK as 2) with a clear error instead of a raw API failure, and a post with a long URL is no longer refused. `post_thread` posts in order, stops at the first failure and reports the tweets already posted, so a retry does not duplicate them. Rate-limit errors report the reset time and are never retried. Configured credentials are redacted from errors even when they have no recognisable prefix. Tweet, user and ID inputs are validated, `quote_url` requires a real twitter.com or x.com host, read tools cap results, accept `next_token` or `pagination_token` to page on, and label returned text as untrusted.
