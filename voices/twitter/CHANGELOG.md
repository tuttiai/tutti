# @tuttiai/twitter

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 8668c9c: Security and correctness audit of the Twitter voice. Post length is checked the way the platform counts it (URLs as 23, emoji and CJK as 2) with a clear error instead of a raw API failure, and a post with a long URL is no longer refused. `post_thread` posts in order, stops at the first failure and reports the tweets already posted, so a retry does not duplicate them. Rate-limit errors report the reset time and are never retried. Configured credentials are redacted from errors even when they have no recognisable prefix. Tweet, user and ID inputs are validated, `quote_url` requires a real twitter.com or x.com host, read tools cap results, accept `next_token` or `pagination_token` to page on, and label returned text as untrusted.
- 6415968: Tool error results are passed through `SecretsManager.redact`, so a token or key carried in an upstream error message no longer reaches the model.
