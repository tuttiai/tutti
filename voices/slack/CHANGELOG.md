# @tuttiai/slack

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- c486e96: Audit fixes for the Slack voice. Channel, ts and user inputs are validated as Slack IDs (a `#name` is still accepted where posting) so they cannot carry extra request fields. The default client rejects rate-limited calls instead of sleeping through them for up to half an hour, and the error reports Retry-After. `list_messages`, `list_channels` and `list_members` accept a `cursor` and return `next_cursor`, `get_message` caps very long bodies, and every tool that returns other people's text labels it as untrusted content.
- 6415968: Tool error results are passed through `SecretsManager.redact`, so a token or key carried in an upstream error message no longer reaches the model.
