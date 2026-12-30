# @tuttiai/knowledge

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 489ba91: Audit fixes for the knowledge voice. The configured `url` may no longer carry credentials, a query string or a fragment. Failures now distinguish 401/403, 404, 429 (reporting `Retry-After`), other 4xx and 5xx, and keep the fix hint when the service sends its own message. The token is scrubbed in raw and percent-encoded form. Responses over 2 MB are refused. Search results now carry an untrusted-content notice and are clipped in length, graph facts are capped per entity, base lists are bounded, and whitespace-only queries are rejected.
