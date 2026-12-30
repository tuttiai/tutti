# @tuttiai/telegram

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 3f45979: Audit of the Telegram voice outbound tools. `post_message`, `edit_message` and `send_photo` accept an optional `escape_text` flag that escapes MarkdownV2 or HTML reserved characters so agent text is sent literally (and cannot inject formatting or links), and the text and caption limits (4096 and 1024) are checked on the escaped text before the API call, with a clear error. A parse-entities failure now says how to fix it. A 429 reports Telegram's `retry_after` and says not to retry in a loop. The configured bot token is redacted from errors by exact match, so it cannot leak through a `/bot<token>/` request URL. `chat_id` must be a numeric id or an `@channel_username`, and `send_photo` accepts only an http(s) URL or a file_id.
- 6415968: Tool error results are passed through `SecretsManager.redact`, so a token or key carried in an upstream error message no longer reaches the model.
