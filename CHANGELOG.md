# Changelog

## [Unreleased]

### Added

**`@tuttiai/gcloud`: read Google Cloud logs, read-only, with a service account key** (`voice/gcloud`, `server`, `docs`). An agent investigating an incident could read Sentry but not the logs behind it. The new voice reads Cloud Logging and the BigQuery dataset linked to the log bucket, signs its own token with `node:crypto`, and adds no dependency beyond `zod`.

- **Two read-only tools.** `read_log_entries` reads one page of entries for a filter in a bounded time window, refusing a filter with unbalanced parentheses or quotes because it is wrapped in the window. `query_logs` runs one GoogleSQL SELECT over the linked dataset.
- **BigQuery is the SQL guard.** A dry run must report a `SELECT`, tables only in the configured dataset and a scan within `max_bytes_scanned`; the real run repeats the limit as `maximumBytesBilled`. There is no SQL lexer.
- **Credentials stay contained.** The key's `token_uri` must be exactly `https://oauth2.googleapis.com/token`, the scope is `cloud-platform.read-only`, only three fixed Google hosts are called with no redirects, and the key, assertion and token are scrubbed from every answer.
- **Untrusted output.** Every answer says log content is written by whoever calls the service; control characters are stripped and URL query strings are left out.
- The stock server image registers it as the `gcloud` voice.

## v0.27.0 - zod 4, Codex and Gemini CLI providers, six new voices (2026-12-30)

Released as `@tuttiai/cli` 0.24.0, `@tuttiai/core` 0.24.0, `@tuttiai/deploy` 0.3.0, `@tuttiai/discord` 0.2.0, `@tuttiai/email` 0.2.0, `@tuttiai/filesystem` 0.2.0, `@tuttiai/github` 0.3.0, `@tuttiai/inbox` 0.2.0, `@tuttiai/knowledge` 0.2.0, `@tuttiai/linear` 0.2.0, `@tuttiai/mcp` 0.2.0, `@tuttiai/metabase` 0.2.0, `@tuttiai/notion` 0.2.0, `@tuttiai/playwright` 0.2.0, `@tuttiai/postgres` 0.2.0, `@tuttiai/rag` 0.2.0, `@tuttiai/realtime` 0.2.0, `@tuttiai/router` 0.2.0, `@tuttiai/sandbox` 0.2.0, `@tuttiai/sender` 0.2.0, `@tuttiai/sentry` 0.2.0, `@tuttiai/server` 0.6.0, `@tuttiai/skills` 0.2.0, `@tuttiai/slack` 0.2.0, `@tuttiai/stripe` 0.2.0, `@tuttiai/telegram` 0.2.0, `@tuttiai/telemetry` 0.5.0, `@tuttiai/twitter` 0.2.0, `@tuttiai/types` 0.14.0, `@tuttiai/web` 0.2.0, `@tuttiai/whatsapp` 0.2.0, `tutti-ai` 0.27.0. `@tuttiai/knowledge`, `linear`, `metabase`, `notion`, `sender` and `sentry` are published for the first time.

### Breaking

**Tutti moves to zod 4, which closes GHSA-mrhx-c7xc-m3w5** (`types`, `core`, `cli`, `server`, `realtime`, `router`, `inbox`, `deploy`, `skills`, every voice). Zod 3.25.76 can exhaust memory while validating an oversized constrained collection (high, raised as 30 Dependabot alerts, one per manifest). The fix exists only in zod 4.6.6 and later, so every package now depends on zod 4.6.7, and the lockfile holds one copy of it.

- **Tool parameters and output schemas must be zod 4 schemas.** `Tool.parameters` is now `ZodType<T, unknown>` and `AgentConfig.outputSchema` is `ZodType<unknown, unknown>`, both from zod 4. The old `ZodType<T, any, any>` let zod 4's internals leak `any` into every `parse()`. A voice published before this release still hands over zod 3 schemas, which core now refuses by name with a `TuttiError` coded `SCHEMA_UNSUPPORTED` (for example `Tool "send_email" was built with zod 3`) instead of a `TypeError` from inside the converter. Upgrade voices and core together.
- **What a model is sent is unchanged.** Tool definitions are converted with zod's own `z.toJSONSchema` in place of `zod-to-json-schema`, which `core` and `realtime` no longer depend on. The OpenAPI 3.0 target, the draft 2020-12 exclusive bounds, closed objects and input semantics (a `.default()` field stays optional) are all kept, and zod 4's ±`Number.MAX_SAFE_INTEGER` bounds on every `.int()` are dropped. Of the 176 tools in 21 voices, 164 are identical but for the order of keys within a property, which JSON Schema gives no meaning. Five of those carried a `$ref` to a sibling property, which zod 4 writes out in full instead; the Gemini provider passed `$ref` through unresolved. The other twelve differ in two ways: eight email and date-time fields gain the `pattern` zod 4 checks them with, and Telegram's `chat_id` loses its explicit safe-integer bounds, which in zod 4 mean the same as `.int()`.
- **`@tuttiai/core` moves to openai 6.49.0.** openai 4.104.0 declares an optional peer of zod `^3.23.8`, so `npm install` failed with `ERESOLVE` in any project that also installs zod 4. openai 6 accepts zod 3 or 4. The OpenAI and OpenRouter providers skip a custom-tool call, the new kind of tool call in openai 6, which no Tutti tool declares.
- **Writing a schema for zod 4.** `z.record` needs a key schema (`z.record(z.string(), z.unknown())`). A `refine` message built from the value moves to `{ error: (issue) => ... }`. `z.enum` over a string array is a `ZodEnum<Record<string, string>>`. `ZodTypeAny`, `ZodTypeDef` and `ZodEffects` are gone: use `ZodType`. A refined string stays a `ZodString`.
- **Validation errors use zod 4's issue codes.** The CLI's response errors read `invalid_value` for an enum and `invalid_format` for a string format, where they read `invalid_enum_value` and `invalid_string`. zod 4 no longer reports the type it received, so the CLI now works out that type name from the response body, and never prints the value. `tutti-ai skills` describes a non-object input as `<string>` rather than `<ZodString>`. The server's voice-option errors take paths that may hold a symbol, and the realtime bridge recognises an unknown frame type by zod 4's `invalid_union` on `type`.
- `toolInputSchema` is now exported from `@tuttiai/core`, so `@tuttiai/realtime` converts tools exactly as the chat providers do.
- **Every voice and package now asks for `@tuttiai/core` >=0.24.0 and `@tuttiai/types` >=0.14.0 as peers.** The floors were `>=0.11.0` and between `>=0.7.0` and `>=0.12.0`, so npm would install a voice from this release beside core 0.23, which validates with zod 3 and cannot read a zod 4 schema. npm now refuses that pair instead of letting it fail at runtime. Upgrade core, types and every voice together.

### Added

**`OTLPExporter` can export OpenTelemetry GenAI span names and `gen_ai.*` attributes, as an opt-in** (`@tuttiai/telemetry`). With `new OTLPExporter({ endpoint, semconv: "genai" })`, agent, LLM and tool spans go out as `invoke_agent {agent}`, `chat {model}` and `execute_tool {tool}`, with `gen_ai.operation.name`, `gen_ai.agent.name`, `gen_ai.conversation.id`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, the two cache token counts and `gen_ai.tool.name` in place of the matching Tutti attributes. Tool input and output are left out in this mode, and no prompt or completion content is ever sent. A failed span gets `error.type`. Guardrail and checkpoint spans, in-process span names and cost accounting are unchanged. The option defaults to `"legacy"`, which sends exactly what was sent before, and any other value makes the constructor throw. The keys follow OpenTelemetry semantic conventions 1.43.0, where the GenAI conventions are still experimental, and are exported as `GEN_AI_ATTRIBUTES` and `GEN_AI_OPERATIONS` together with `genAiSpanNaming`, `legacySpanNaming`, `SpanNamingMode`, `SpanNamingStrategy` and `ExportedSpanNaming`. Additive: no existing API changes.

**`@tuttiai/slack`: read a whole thread with `get_thread`** (`voice/slack`, `docs`). An agent asked to follow up in a Slack thread could not read it: `get_message` and `list_messages` go through `conversations.history`, which never returns thread replies, so a reply's ts came back "not found". The new read-only `get_thread` takes a channel and the parent's ts and calls `conversations.replies`.

- **The parent and its replies, oldest first**, each with its ts, author, time, text and attachment list, and a `[bot]` badge on bot posts, so an agent can tell its own replies from a person's.
- **A long thread keeps what matters.** The runner cuts long results from the end, which would drop the newest replies. `get_thread` budgets its own text instead: it keeps the parent and as many of the newest replies as fit, and says how many earlier replies it left out. It follows Slack's cursor for up to five pages of 200, lists the parent once even when Slack repeats it on a later page, and says so when a thread is longer.
- **No new scope.** `conversations.replies` uses the `channels:history` (or `groups:history`) scope the voice already asks for. `SlackClientLike.conversations` gains `replies`, which the real `WebClient` already has; a custom `clientFactory` must now provide it.
- The README and docs now say that `get_message` reads top-level messages only.

**`CodexCliProvider`: run agents on your ChatGPT plan through the Codex CLI** (`core`, `server`, `docs`; [ADR-0031](https://github.com/tuttiai/knowledge/blob/main/projects/tutti/adr/0031-the-codex-and-gemini-clis-run-as-plain-models-on-a-subscription-sign-in.md)). Drives `codex exec` (verified against 0.180.0) on the CLI's own login, the way `ClaudeCodeProvider` drives Claude Code.

- **A plain model.** Every tool, sub-agent, memory, project instruction and web search is switched off by one version-pinned flag list, and the reply is held to a strict `--output-schema` (tool input travels as `input_json`, a JSON string). The system prompt replaces Codex's own through `model_instructions_file`. Images are attached with `-i`; PDFs are shown as a note.
- **Contained.** Runs read-only in an empty private directory, with per-call files removed afterwards and only an allowlist of the environment (never `OPENAI_API_KEY`). `CODEX_API_KEY` set logs a warning, since it bills the API.
- **One shared login.** A ChatGPT refresh token is single-use, so a login must not be copied: `codex_home` (or `CODEX_HOME`) points several processes at one directory. `refresh_token_reused` surfaces as an `AuthenticationError` saying the login must be renewed.
- **No session reuse** in this version: every call is `--ephemeral` and sends the whole transcript.
- **An empty reply is asked again once**, as `ClaudeCodeProvider` does since #229: a reply with no text and no tool call is sent back with the whole conversation and a note saying why, and a second one is a `ProviderError` rather than an empty final answer. Both calls' usage is reported.
- **The server image** takes `TUTTI_PROVIDER=codex-cli`, uses `<TUTTI_STATE_DIR>/codex` when `CODEX_HOME` is unset, and installs the CLI with `--build-arg CODEX_VERSION=<version>`. The image also gains an empty `/login` folder owned by `tutti`, for a shared sign-in volume.
- OpenAI recommends API keys for automation and ChatGPT's terms apply to a ChatGPT login, so it is for your own agents; use `OpenAIProvider` to serve others.

**`GeminiCliProvider`: run agents on your Google login through the Gemini CLI** (`core`, `server`, `docs`; [ADR-0031](https://github.com/tuttiai/knowledge/blob/main/projects/tutti/adr/0031-the-codex-and-gemini-clis-run-as-plain-models-on-a-subscription-sign-in.md)). Drives `gemini -o json` (verified against 0.74.1). **Google's Gemini CLI terms say that reaching the service through third-party software "may be grounds for suspension or termination of your account"; driving the CLI's login from Tutti is that, so use `GeminiProvider` with an API key unless you accept the risk.**

- **A plain model.** A deny-all policy removes every tool, and MCP servers, extensions, hooks, skills and context files are off. The system prompt replaces the CLI's through `GEMINI_SYSTEM_MD`. The CLI cannot enforce a reply format, so the protocol is in the prompt and the reply is parsed tolerantly; one that does not follow it is a retryable `ProviderError`.
- **It owns its home.** `home` (default `~/.tutti/gemini-cli`) is always `GEMINI_CLI_HOME`, never inherited, and holds the provider's own `settings.json` (written once per process, atomically) and the Google login, so a real `~/.gemini` is never touched. Sign in once with `GEMINI_CLI_HOME=<home> gemini`.
- **Authentication cannot be switched by the environment.** The CLI sees an allowlist only; `GEMINI_API_KEY`, `GOOGLE_API_KEY`, the Vertex, Code Assist and application-credential variables are left behind.
- **Limits:** images and PDFs are shown as a note, and no session is reused.
- **An empty reply is asked again once**, the same way as for Codex.
- **The server image** takes `TUTTI_PROVIDER=gemini-cli`, with the home from `TUTTI_GEMINI_CLI_HOME`, else `<TUTTI_STATE_DIR>/gemini-cli`, and installs the CLI with `--build-arg GEMINI_CLI_VERSION=<version>`.

**Shared CLI runner** (`core`). `runClaudeCode` is now a thin wrapper over a generic `runCli`, with a shared environment builder. `ClaudeCodeRunner`, `ClaudeCodeInvocation` and `ClaudeCodeRunResult` keep their shapes and behaviour; `CliRunner`, `CliInvocation` and `CliRunResult` are exported alongside.

**`@tuttiai/sentry`: investigate Sentry incidents read-only, with output shaped to spend few tokens** (`voice/sentry`, `server`, `docs`; [ADR-0030](https://github.com/tuttiai/knowledge/blob/main/projects/tutti/adr/0030-the-sentry-voice-is-read-only-and-output-shaped.md)). An observability agent needs to read production errors without reading raw events, which run to tens of kilobytes each. The new voice calls Sentry's REST API with one auth token and returns compact text summaries, and adds no dependency beyond `zod`.

- **Six read-only tools.** `search_issues` (one line per issue, at most 25), `get_issue` (a summary, hourly counts, top tag values, then the latest event's exception with in-app frames only, the source line and the last 8 breadcrumbs), `list_issue_events`, `get_event`, `tag_values` and `list_releases`. None writes.
- **Shaped, bounded output.** No tool returns API JSON. Lists take a limit and one page, never a cursor. Every result is hard-capped at `max_chars` (default 6000, at most 20000) and ends with `… truncated (N more)` when cut.
- **Scoped.** `projects` limits every tool and every issue lookup to a list of project slugs, including a `project:` term in a search query. `base_url` must be a bare https origin and requests go only to `<base_url>/api/0/...`.
- **Untrusted text is marked.** Every result starts with an untrusted-data line, control and bidirectional override characters are stripped, values stay on one line, and query strings are removed from URLs.
- **The token** is `auth_token`, falling back to `SENTRY_AUTH_TOKEN` through `SecretsManager`, sent only as a Bearer header, never across a redirect, and scrubbed from every message.
- **The stock image carries it** as a `sentry` voice, taking `base_url`, `org`, `auth_token`, `projects`, `environment` and `max_chars`.

**`@tuttiai/metabase`: read data through Metabase, with a read-only SQL guard and masked columns** (`voice/metabase`, `server`, `docs`; [ADR-0029](https://github.com/tuttiai/knowledge/blob/main/projects/tutti/adr/0029-agents-read-production-data-through-a-metabase-voice-with-a-read-only-sql-guard-and-masked-columns.md)). An agent answering questions from live values needed either a database credential and a network path to the database, or a route through a Metabase that already holds both. The new voice takes the second route: it calls Metabase's REST API with one API key, scoped to one Metabase group, and adds no dependency beyond `zod`.

- **Six read-only tools.** `list_databases`, `list_tables`, `describe_table` (columns, types, foreign keys, descriptions, no values), `search` (saved questions, models, metrics, tables), `run_question` (filter values by parameter slug) and `query` (one native statement through `POST /api/dataset`, with the `max-results` constraint set). A `databases` option limits every tool to a list of Metabase database ids.
- **SQL is guarded before it is sent**, because Metabase does not make native SQL read-only. `query` accepts exactly one `SELECT` or `WITH` statement and refuses write, schema, lock and session keywords outside quotes (so `DELETE` inside a `WITH`, `SELECT ... INTO`, `FOR UPDATE`, `FOR SHARE`, `NEXT VALUE FOR` and SQL Server's `TABLOCKX` are caught), and functions that write, sleep, wait, lock or run SQL from a string (`pg_sleep`, `set_config`, `nextval`, `lo_*`, `dblink*`, `query_to_xml`, `cron.*`, PostGIS's `AddGeometryColumn`, `OPENQUERY`, `dbms_*` and more), even when quoted or schema-qualified. Wherever dialects disagree on where a comment or string ends, it refuses rather than guessing, because a database ending one earlier or later than the guard can run what the guard took for a comment or a string: backslashes in quotes, dollar quoting, a `/*` nested in a comment, `#` and `//`, `--` before anything but an ASCII space, a lone carriage return in a `--` comment, MySQL's `/*! */` and `/*+ */`, `U&"..."` escapes, Oracle's `q'...'`, `]]`, a comment inside `[ ]`, and Metabase's own `{{...}}` and `[[...]]`. A saved question written in SQL passes the same check, read from the legacy query shape or Metabase 57's MBQL 5 stages, with each `{{variable}}` read as a value and the SQL checked for every combination of kept and dropped `[[ optional ]]` clauses (at most 8), because dropping a clause between two kept ones can join their edges into a comment or a keyword; one using a snippet or another question is refused. The guard accepts any function it does not know, so the README asks for read-only database users behind Metabase's connections, which are the boundary.
- **Personal data is masked by column name.** Values of columns whose name or display name contains a `mask_columns` fragment (default: email, phone, address, street, postcode, first_name, last_name, iban, token, secret, password, api_key) become `[masked]`; NULL and booleans are kept. Matching is by name, so the README says to keep the key's group off tables that hold personal data.
- **Bounded and safe by default.** `max_rows` defaults to 100 (at most 500), cells are cut at 200 characters and results at 8,000, every request stops after `query_timeout_ms` (default 30 s). `url` must be https. The key is `api_key`, falling back to `METABASE_API_KEY` through `SecretsManager`, sent only as `x-api-key`, never across a redirect, and scrubbed from every message.
- **The stock image carries it** as a `metabase` voice, taking `url`, `api_key`, `databases`, `max_rows`, `query_timeout_ms` and `mask_columns`.

**Tool results can carry images and PDFs** (`types`, `core`, `router`, `realtime`, `docs`). `ToolResult` and `ToolResultBlock` gain an optional `media` (`ToolResultMedia[]`, a Zod-derived union of base64 image and PDF blocks, exported with `ToolResultMediaSchema`), so a voice can show the model a screenshot. `content` stays the text that logs, PromptGuard, trimming and redaction see. The runner validates each block (at most 8 per result; invalid ones are dropped with a note in the text). Anthropic gets native image and document blocks inside the `tool_result`; OpenAI and OpenRouter get a labelled user message right after the tool messages (a `file` part for PDFs); Gemini gets `inlineData` parts after the `functionResponse` parts; Claude Code switches to `--input-format stream-json` only for a call that carries media, and the text path is unchanged byte for byte. Provider size limits live in one place (`MEDIA_LIMITS`) and an over-limit file becomes a note instead of a failed request. The `tool:end` event now reports `ToolEndResult` (the same `content` and `is_error`, with `media` as `{ type, media_type, bytes }` summaries) and `llm:request` carries labels in place of base64, so no event, log or span holds image bytes; the realtime `tool:result` event type follows. Trimming drops media from every result older than `keep_recent_tool_results`, token estimates count an image by its cost rather than its base64, and the history summary and the router's heuristics skip media data. See ADR-0028.

**`@tuttiai/slack`: read message attachments with `get_file`** (`voice/slack`). An agent triaging support saw "(no text content)" for a screenshot or a PDF, because messages did not mention their files. `get_message`, `list_messages` and `search_messages` now list each attachment (id, name, type, size), and a new `get_file` takes that id.

- **By type.** PNG, JPEG, GIF and WebP come back as an image media block, PDFs as a document media block (the model reads them natively since the media-in-tool-results change, so there is no text extraction and no new dependency), text-like files and Slack snippets and posts as text, and `.docx` as plain text through a small `node:zlib` zip reader capped by entry count and inflated size. Anything else returns metadata and a note.
- **Safe download.** The bot token goes only to Slack hosts: redirects are followed by hand and a foreign host is refused. The size cap (`max_file_bytes`, 10 MiB by default, 25 MiB at most) is checked against `files.info`, `Content-Length` and the stream itself. `missing_scope` points at `files:read`, a 429 reports Retry-After, and the token is redacted from every result.
- **`files_dir` hand-off.** When set, `get_file` also saves the bytes as `<files_dir>/slack/<file id>-<name>` (traversal and symlink escape refused, never overwritten) and returns the path for the Linear voice's `upload_file`. The `filesystem` permission is declared only then.
- **The stock image** takes `files_dir` and `max_file_bytes` on the `slack` voice.

**`@tuttiai/linear`: search, file and update Linear issues.** An agent triaging support could reach Linear only through a generic MCP server, which cannot resolve names to ids or hand a screenshot saved by another voice to Linear without the bytes passing through the model. The new voice calls Linear's GraphQL API with `fetch` and adds no dependency beyond `zod`.

- **Nine tools.** `search_issues`, `get_issue`, `list_labels` and `list_statuses` read; `create_issue`, `update_issue`, `add_comment`, `upload_file` and `attach_url` write and are `destructive`. Team keys, label names, status names, people and projects are resolved to ids inside the voice, and an unknown name is refused with the valid ones listed. `update_issue` adds and removes labels by name and replaces the whole set only through `set_labels`.
- **`files_dir` hand-off.** `upload_file` takes a `path` that must resolve inside the `files_dir` option (traversal and symlink escape refused, size capped at 20 MiB by default and 100 MiB at most), asks Linear for a signed upload URL, `PUT`s the bytes there without the API key, and returns the asset URL and a markdown snippet. Without `files_dir` the tool returns an error saying so.
- **Safe by default.** The key is `api_key`, falling back to `LINEAR_API_KEY` through `SecretsManager`, sent as the raw `Authorization` value, never followed across a redirect and scrubbed from every message. 401, 403, 429 (`Retry-After`, or Linear's `RATELIMITED` code) and GraphQL errors come back as sentences with a fix hint.
- **The stock image carries it** as a `linear` voice, taking `api_key`, `files_dir` and `max_upload_bytes`.

**Cumulative usage on `turn:end` and the `turn_end` stream frame** (`types`, `core`, `server`). The `turn:end` event gains an optional `usage` (`TokenUsage`) holding the run's cumulative token usage up to and including that turn, and `POST /run/stream` sends it as `usage` on each `turn_end` frame, in the same shape and key names as `run_complete`. Before this, a stream cut off before `run_complete` (a client disconnect, an abort, a crash) reported nothing about what the run had consumed, so a consumer that bills per run under-counted. Additive only: no field renamed or removed, and a consumer that ignores `usage` sees no change. Read by tutti-app#385.

### Fixed

**Inbound inbox messages are wrapped with PromptGuard** (`inbox`). Text from Telegram, Slack, Discord, WhatsApp and email reached the agent as plain input, so a sender could write instructions the agent would read as its own. `TuttiInbox` now passes it through `PromptGuard.wrap` in the one dispatch path all adapters share: the sender's words stay unchanged between `[TOOL RESULT: inbox:<platform> message]` and `[END TOOL RESULT]`, forged markers are defused, and a known injection phrase adds the warning and reminder lines. Sessions now store the wrapped text as the user turn. No public interface changes.

**Claude Code: an empty reply is asked again, and text outside the structured reply is no longer lost** (`core`). The provider reads only the model's StructuredOutput call, but the reply protocol told the model to leave `text` empty beside tool calls, so the plan and `PROGRESS` lines an agent is asked to write went into plain text the host never sees. In a live support run the model wrote its hand-off that way, sent `{"text": "", "tool_calls": []}`, and the run ended as a success with no reply. The protocol now says text outside StructuredOutput is discarded and that every line meant for the host, plans, progress and hand-offs included, goes in `text`, which may sit beside `tool_calls`. A reply with no text and no tool call is asked again once, in the same session (or from the whole conversation when there is none), with a note saying why; a second empty reply is a `ProviderError`, so the run fails where it can be seen. Both calls' usage is reported.

**Dockerfile `ENV` values keep `$` literal** (`deploy`). `$` in a value was expanded by Docker at build time, so `$HOME` and `${X}` did not stay literal. Values now escape `\`, `"` and `$`, checked against a real `docker build` and by round-trip tests, and plain values are unchanged. A Dockerfile `ENV` cannot hold a real newline, so a newline, carriage return or tab is still written as `\n`, `\r` or `\t` exactly as before, which apps that decode a PEM key from an env var rely on; `buildDockerfile` now logs one warning per such variable. Compose, Fly, Modal and Daytona output is unchanged.
**In-memory cost store totals survive eviction** (`telemetry`). `InMemoryRunCostStore` summed daily and monthly cost from the records it still held, so once `max_records` dropped old runs the totals fell and a budget check could read low. It now keeps a running cost per UTC day that eviction does not reduce, and `sumSince` reads whole days from that, which covers `getDailyCost` and `getMonthlyCost`. `list()` still returns only retained records, and a `sumSince` cutoff that is not a UTC midnight reads its own partial day from retained records, so evicted runs on that one day are missed. No public interface or return shape changes.
**Playwright voice: `type` no longer echoes what it typed, `select_option` no longer burns its timeout, `navigate` reports the HTTP status** (`voice/playwright`). `type` returned the typed text in its result, which put passwords and tokens into the model's context and logs; it now reports the selector and the character count. `select_option` tried the label first and waited out the full timeout before falling back to the value; it now reads the select's options and picks by label, then value, in one call, and says so when neither matches. `navigate` includes the HTTP status in its result and flags 4xx and 5xx responses; it still returns success for them, so flows that read error pages are unchanged.
**`move_file` works across devices and `write_file` keeps writable files writable** (`voice/filesystem`). `move_file` failed with `EXDEV` when source and destination were on different filesystems; it now copies then removes the source, for files and directories, with the same result text. `write_file` replaces a file through a sibling temp file, which needs a writable parent directory that an in-place write did not; when creating the temp file is refused with `EACCES` or `EPERM` it now writes the target in place.

**Gemini tool calls and router decisions no longer cross between concurrent calls** (`core`, `router`). The Gemini provider used the function name as the tool-call id, so two parallel calls to one function shared an id and their results could be matched to the wrong call. Each call now gets a unique id, and the name Gemini needs on a `functionResponse` is recovered from the matching `tool_use` in the history (an id with no match is sent as the name, as in sessions saved before this). The other HTTP providers use the API's own call ids and were not affected. `SmartProvider` kept `lastDecision` on the instance, so concurrent calls read each other's decision; it now also records each call's decision against the request object, readable with the new `getDecisionFor(request)`, and the runner uses it to price and attribute `model: 'auto'` calls. `getLastDecision()` is unchanged and documented as the most recent decision of any call.
**MCP voice hardening and tool-name collisions** (`voice/mcp`, `core`). Two voices on one agent that expose the same tool name (two MCP servers, or an MCP server and another voice) have always sent every call to whichever voice comes first, with no sign to the model or the owner. That routing is unchanged, but the runtime now logs one warning per colliding name after voice setup, naming the tool and both voices and saying that calls go to the first. An MCP server that lists one tool name twice gets the same treatment: a warning, and the first definition is kept. The text of an MCP tool result, on the plain path and the task path, is now capped at 100,000 characters as it is collected, with a truncation marker, so a hostile or broken server cannot make the voice build an unbounded string. Setup errors, thrown call errors, task failures and server error results are redacted through `SecretsManager` and every `env` value the voice passed to the server is removed, and a setup error is rethrown without its original `cause`. `@tuttiai/core` is now a peer dependency of the voice, as in the other voices that use `SecretsManager`.
**Realtime and inbox hardening** (`realtime`, `inbox`). Realtime tool results went back to the model unwrapped; they are now scanned and wrapped with `PromptGuard.wrap()` like the core agent loop does, and a detection emits `security:injection_detected`. `TranscriptRecorder` grew without bound over a long audio session and wrote the whole array into every checkpoint; it now keeps the newest 1,000 messages by default (new optional `maxMessages`, new `DEFAULT_MAX_TRANSCRIPT_MESSAGES` export). The inbox tracked no platform message id, so a webhook redelivery from Telegram, Slack or WhatsApp ran the agent twice; adapters now set an optional `platform_message_id` and a bounded, time-limited dedupe (10 minutes, 10,000 ids, optional `dedupe` config) drops repeats keyed by platform, chat and message id, falling back to the old behaviour where no id exists. Messages dropped for rate or queue limits are not remembered, so a retry still gets through. No existing interface changes.
**Checkpoint saves keep `latest` on the newest turn and failed saves are logged redacted** (`core`). `RedisCheckpointStore` overwrote the `latest` pointer unconditionally, so two saves that raced could leave it on the older turn and a resume would restart from stale state; both keys are now written by one Lua script that moves the pointer only forward. `PostgresCheckpointStore.save` now logs a failed save (session, turn and the error with keys redacted) before rethrowing, so a caller that treats durability as best-effort no longer hides the failure from the store's own logs; it still throws. `FileSessionStore` redacts keys from the errors it logs when a session file cannot be written, read or deleted. Real-database tests now cover out-of-order saves on Redis and a refused save on Postgres.
**Telemetry exports no longer carry credentials or unbounded values, and cost and cost-store maths cannot go NaN** (`telemetry`). Tool inputs and outputs, error messages and stacks were exported verbatim, so a key in a tool result or a provider error reached the collector or the JSON file, as could a 5 MB tool result. Exporters now redact (credential-named keys, the `SecretsManager` key formats, Basic auth, URL userinfo) and cap strings at 4,096 characters (stacks 8,192) with bounded depth and breadth. **Behaviour change, check dashboards:** attributes `tool_input`, `tool_output`, `router_fallback_error`, `error.message` and `error.stack` can now contain `[REDACTED]` and a `...[truncated N chars]` suffix, and a circular value reads `[Circular]` instead of `[object Object]`; the spans held by the tracer are unchanged. `OTLPExporter` throws on a non-http(s) endpoint and no longer exposes its headers when logged. `JsonFileExporter` guards a throwing `onError` and bounds its write buffer. `endSpan` is idempotent, and async subscribers or a rejecting `shutdown` cannot cause an unhandled rejection. `estimateCost` returns `null` for NaN, infinite or negative usage, sums round to 1e-9 USD, and `InMemoryRunCostStore` is bounded (`max_records`, default 100,000) and rejects non-finite costs. No export removed; additions are optional `maxPendingBytes` and `max_records` options.

**Studio survives malformed run data and its Markdown export cannot be broken out of** (`studio`). Run events carry agent output, which a prompt-injected agent controls. A `node:complete` frame whose `output` was an object, or a frame that was valid JSON but not an object, threw in the reducer or in React and blanked the whole UI, and there was no error boundary; frames are now validated before use and the sessions list, graph, replay turn, inspector and session summary each sit in an error boundary, so one bad turn costs one panel. The Markdown export wrapped tool inputs and results in a fixed three-backtick fence and wrote session fields raw, so run data containing a fence or a line break could close the block and have the rest render as live Markdown (an image URL, say) once the export was pasted into a PR; the fence is now longer than any backtick run in the body and metadata is collapsed to one line. The audit found no `innerHTML`, `dangerouslySetInnerHTML`, rendered links or images, and no HTML export. The package gains a `test` script and vitest config.

**Stripe voice idempotency, amount and input limits** (`voice/stripe`). Every tool that creates or changes a Stripe object now sends an idempotency key (derived from the tool name and arguments, or the new optional `idempotency_key` input), so a retried tool call returns the first result instead of charging, refunding or cancelling twice. `create_price` and `create_refund` reject amounts above Stripe's 99,999,999 maximum, `create_price` rejects a non-alphabetic currency and a three-decimal currency amount not divisible by 10, and BHD, JOD, KWD, OMR and TND amounts are shown with three decimals instead of two. Metadata (50 keys, 40-character keys, 500-character values), customer phone and payment link items and quantity are capped. An idempotency conflict now says how to fix it, and a write tool whose response Stripe replayed (`Idempotent-Replayed: true`) says so and tells the model to pass a fresh `idempotency_key` to repeat on purpose.

**Voice correctness fixes** (`filesystem`, `web`, `playwright`). `read_file` refuses a binary file read as utf-8 and points at base64; `write_file` replaces a file atomically, keeping its permissions and any symlink; `list_directory` and `search_files` cap their output (1,000 entries, 500 matching lines) and `search_files` skips binary files and files over 10 MB; `create_directory` reports an existing file instead of calling it a directory; `move_file` blames a missing destination folder rather than the source. `fetch_url` and `fetch_sitemap` decode the body with the declared charset (header, then meta tag), stop reading at 5 MB, and `fetch_url` refuses binary content types and no longer runs adjacent paragraphs or list items together. Sitemaps decode XML entities (`&amp;` in URLs) and CDATA and list at most 1,000 URLs. The Playwright browser manager launches once when calls race, closes a browser whose page failed to open, and replaces a closed or crashed page; `scroll` up with a negative amount no longer builds a syntax error, and `get_page_content`, `get_text` and `evaluate` cap their output at 100,000 characters. No tool input schema changes.

**A golden case id can no longer name a file outside the store, and the Postgres user-memory cap ignores expired rows** (`core`). `JsonFileGoldenStore` turned a case id straight into `runs/<id>.json`, so an id such as `../../x`, an absolute path or one with a NUL could read, write or delete outside the store directory; ids must now start with a letter, digit or `_` and hold only letters, digits, `.`, `_` and `-` (at most 128), which every generated UUID does, and anything else is rejected with an error. `PostgresUserMemoryStore` ranked expired rows when trimming to `max_memories_per_user`, so a live memory could be deleted while an expired one stayed in the kept set; only live rows are kept now, as in the in-memory store.

**RAG voice ingestion, search and error handling** (`rag`). Re-ingesting a source left the tail of a longer earlier version searchable, so `ingest_document` now replaces the source in the vector store and the keyword index. Hybrid search returned keyword-only hits with empty text and source; the keyword index now supplies them. A URL fetch had no time limit and buffered the whole body before checking its size, and a local file was read at any size; fetches now abort after 30 seconds, the 25 MB cap is enforced while streaming, and files are size-checked first. Embedding requests abort after 60 seconds and are retried. Tool errors, embedding error bodies (which can echo the key) and stored source URLs are redacted, including `user:password@` in a URL. A NaN `chunk_size` or `overlap_ratio` silently dropped the document, a NaN vector gave a NaN score that broke result ordering, a rejected batch half-wrote the in-memory store, and `list_sources` reported the time of the call as the ingestion time. No API changes.
**Persistence stores no longer lose or duplicate writes** (`core`). `PostgresSessionStore` issued its fire-and-forget INSERT and UPDATEs on separate pool connections with no ordering, so an `update` right after `create` could match no row, and two updates could land newest-first; writes for one session now run in order. `PostgresUserMemoryStore` and `PostgresInterruptStore` remembered a failed first schema bootstrap for the life of the process, so a database that was still starting left them broken until a restart; the next call now retries. `JsonFileGoldenStore` read-modify-write saves overlapping in one process dropped each other's cases and runs; they now run one at a time. `MemoryUserMemoryStore` counted expired memories against its cap and could evict a live one in their place. `RedisCheckpointStore.list` returned a checkpoint twice when SCAN repeated its key.

**Generated deploy files treat config values as data** (`deploy`). A health check path was written unescaped into the Dockerfile's shell-form `HEALTHCHECK`, compose env values were written raw so a newline could add a key (or `$` was interpolated), and Modal env strings did not escape line breaks. The URL is now single-quoted in the Dockerfile and JSON-encoded in compose, and a path that cannot be quoted safely (whitespace, quotes, backslash, backtick, `$`) is refused by the schema and builders, while query strings such as `/health?ready=1` stay valid, compose values are quoted and `$` doubled where needed, and Modal strings escape `\n` and `\r`.

**WhatsApp webhook hardening** (`whatsapp`). The verify token is compared in constant time, and a malformed change in a signed payload is skipped instead of throwing and dropping the messages after it.
**A timed-out sandbox run kills the whole process tree, and runaway output is capped** (`sandbox`). The child shared the server's process group, so a timeout killed only the shell and a backgrounded job kept the output pipes open, which held the run until the job exited. The child now has its own process group and the group is killed. Output was also buffered without limit until the timeout; each stream is now capped at 4 MiB, after which the process is killed and the result is marked truncated. `install_package` also accepts only registry names: `owner/repo` (an npm GitHub install), `./dir` and dotted names are refused. No API changes.
**An MCP voice cleans up after a failed setup or teardown** (`mcp`). When `connect` or tool discovery failed, the server's child process was left running because the runtime does not tear down a voice whose setup threw, and a `close` that threw left the voice holding a dead client. Setup now closes the connection before rethrowing, and teardown resets its state first. No API changes.
**Telemetry spans survive long runs and exporter outages** (`telemetry`). The tracer's ring buffer evicted the oldest span even when it was still running, so a run with more spans than `max_spans` lost its root `agent.run` span and `endSpan` threw into the agent loop; it now evicts the oldest closed span first. The OTLP exporter dropped spans buffered while a send was in flight when `shutdown` ran, dropped batches on a 408 or 429, let a throwing `onError` reject `flush`, and grew its buffer without limit while the collector was slow, and had no request timeout, so a hung collector stalled every later flush; it now sends them, retries both statuses, guards `onError`, caps the buffer with `maxBufferedSpans` (default 10,000) and aborts a POST after `timeoutMs` (default 10,000).
**The router no longer retries what cannot succeed** (`router`). A fallback tier on the same provider was tried after an authentication or 400/422 failure, a failing LLM classifier call failed the whole request, and a wanted `large` tier that was not configured resolved to whichever tier was listed first (the weakest, under `quality-first`). The first two now skip the pointless call and route to `medium`, and the third takes the strongest tier below the target.
**A failed inbox start leaves nothing running** (`inbox`). `start()` marked the inbox started before its adapters were up, so one failing adapter left the others running and made a retry a silent no-op. It now stops the adapters it started and can be retried. A failed reply send on a user's first message was also reported as stage `dispatch`; it is `reply`.

**A loopback server refuses rebound hosts and never serves dotfiles from the studio bundle** (`server`). The unauthenticated `/studio` subtree (the SPA and the `/studio/events` stream of graph node outputs) was reachable through DNS rebinding, because no `Host` check existed and a rebound page is same-origin, so CORS did not apply. When the server binds a loopback address, requests to that subtree whose `Host` is not `localhost`, `127.0.0.1`, `[::1]` or the bound host now get 403 `host_not_allowed`; other binds are unchanged. The studio file server also served any file under its directory, so a stray `.env` or `.git` there was readable without auth; dot-prefixed path segments now fall through to the SPA index.
**The server redacts keys from error responses and stream errors** (`server`). The global error handler returned an error's message, stack and context as they stood, and `POST /run/stream` wrote the raw message into its SSE `error` frame, so a provider error that echoed a key reached the client. Both now pass through `SecretsManager`. Response shapes are unchanged.
**Failed authentication attempts are rate limited** (`server`). `@fastify/rate-limit` adds a route-level hook, which Fastify runs after the app-level auth hook, so a request rejected with 401 was never counted and the API key could be guessed without limit. The limiter is now an app-level hook ahead of auth, and a request that does not present the configured key is bucketed by client IP rather than by whatever token it sent.
**A malformed realtime frame no longer crashes the server** (`server`). `handleInbound` read fields from the parsed JSON unchecked, so `null`, or a frame missing `data`, `content` or `interrupt_id`, threw inside the socket's message listener and took the process down. Frames are now validated with Zod and a bad one gets an `error` frame back.

**Email and Telegram inbound no longer feed bot output back as input** (`email`, `inbox`). The email wrapper dispatched every unseen message, including mail from the mailbox itself, bounces from `mailer-daemon` or `postmaster`, and mail marked `Auto-Submitted` other than `no` (RFC 3834), so an out-of-office reply or a bounce to the bot's own reply started a loop; all three are now marked Seen and dropped. The Telegram inbox adapter dispatched messages whose sender is a bot (`from.is_bot`), which two bots in one group would answer forever; those are dropped. Slack, Discord and WhatsApp already drop bot senders.

**Tool errors no longer carry credentials** (`github`, `slack`, `discord`, `telegram`, `email`, `stripe`, `twitter`, `whatsapp`). Each voice's error formatter put the upstream error text into the tool result unredacted, so a token or key in an SDK error message or request URL reached the model. The formatters, and the GitHub merge refusal, now pass the text through `SecretsManager.redact`. No API changes.

**A Telegram bot token inside a Bot API URL is redacted** (`core`). The pattern was bounded by `\b`, so a token following `bot` in `https://api.telegram.org/bot<token>/...`, the form Telegraf puts in its request URLs, or one ending in `-`, was left in place. It now uses a digit lookbehind and a token-character lookahead.
**A failure at OpenAI stream start is retried** (`core`). `OpenAIProvider.stream` threw a plain `Error` when the request failed, and the runner retries only `ProviderError`, so a 429 or 5xx at stream start ended the run where the same failure in `chat()` was retried. It now maps errors as `chat()` does (`ProviderError`, or `AuthenticationError` for a bad key).
**The final-answer and structured-output retry calls count towards the run budget** (`core`). Both calls added their usage to the run's reported totals but never to the `TokenBudget`, so the cost stored for the daily and monthly caps, and the figure carried across a pause, undercounted any run that needed them. They now call `budget.add` like every other call.

**Cut-off tool-call arguments no longer crash a run** (`core`). The OpenAI provider (chat and stream) and the Anthropic stream called `JSON.parse` on a tool call's arguments unguarded, so a reply cut off at the output limit threw a bare `SyntaxError` that ended the run and was not retried. They now give the call an empty input, as the OpenRouter provider already did, and the tool's schema check reports what is missing. No API changes.
**OpenAI and OpenRouter streams always end with a usage chunk** (`core`). The runner reads a streamed response's stop reason from the usage chunk. A server that ignores `stream_options.include_usage` sent none, so a streamed tool call was read as `end_turn` and never ran. The providers now yield a zero-usage chunk carrying the stop reason when none arrived. No API changes.
**A token-budget stop leaves no tool call unanswered** (`core`). When `budget.max_tokens` ended a run on a response that asked for tools, the saved session ended with those calls and no results, so the next run on the session was refused by the provider. Each call is now answered with an error result, and no further model call is made after the stop. No API changes.
**An approval resolved on a second runtime no longer runs the tool again** (`@tuttiai/core`, `@tuttiai/server`, #132). Two runtimes on shared stores could both act on one approval: a paused host woken after a peer had already resumed the run ran the approved tool a second time, and so did two hosts told the approval at the same moment. `InterruptStore` gains an optional `claimResume(interrupt_id)`, an atomic once-only claim made before the live run goes on or the paused run is resumed. The loser stands down: a live run rejects with `RunAbortedError` and keeps its pause, a background resume starts nothing. `MemoryInterruptStore`, `PostgresInterruptStore` (a single conditional `UPDATE ... RETURNING` on a new `resume_claimed_at` column, added to an existing table on first use) and the server's `FileInterruptStore` implement it. A custom store without `claimResume` behaves as before. One backwards-compatible addition to a public interface, no removals. A turn with several approvals still claims only the approval that completes it.

**The docs tests run under a root `npx vitest run`** (`docs`). `docs/` carries its own install, so esbuild could not resolve the `astro/tsconfigs/strict` its `tsconfig.json` extends, and `brand-integration`, `deploy-data-residency` and `human-approvals` failed to load from the repository root. A root `vitest.config.ts` now runs them as their own project, and `docs/vitest.config.ts` does the same for the docs package's own run, both with an empty esbuild tsconfig, since the tests need no TypeScript settings. Every other test file runs as before. No API changes.

**`npm run lint` now covers every package's and voice's `tests/` directory** (tooling only, no behaviour change). Test files sit outside each package's `tsconfig.json`, which includes only `src`, so the project service could not parse them. They now use a root `tsconfig.eslint.json` that includes every `tests/` directory, and `lint` and `lint:fix` take the test paths. Tests get a few scoped overrides in `eslint.config.mjs`, each with a reason: `require-await`, `unbound-method`, `no-misused-promises` (void-return check only), `only-throw-error` and `prefer-promise-reject-errors` are off, and `no-unused-vars` accepts the `_` prefix as in `src`. Sample projects under `tests/fixtures` are ignored. The errors this surfaced are fixed in the test code: unused imports, `any`, `String()` on possibly non-string bodies, and the unused inline `eslint-disable` comments are gone. No API changes.

### Security

**Dependencies move past the advisories published since November** (`@tuttiai/email`, `@tuttiai/web`, `@tuttiai/filesystem`; the rest is repository builds only). The voices: `mailparser` 3.14.5 to 3.15.17 (domutils denial of service; it now vendors html-to-text with a nesting cap, and still derives `text` from HTML-only mail), `linkedom` 0.18.12 to 0.18.15 (css-what and css-select), `glob` 11.1.0 to 14.0.9 (AbortSignal bypass, and minimatch 11 for the globparts denial of service, which matters because the filesystem voice takes its patterns from tool input). The lockfile: vite 7.3.8 and 6.4.6 (critical: a dev server exposed with `--host` ran code sent to it), axios 1.23.0, hono 4.13.28 and `@hono/node-server` 2.2.0 (which `@modelcontextprotocol/sdk` accepts), semver 7.8.6, and the tsx pin moves to 4.23.17 for esbuild 0.28. turbo moves from 2.9.5 to 2.9.16 (login-callback CSRF, code execution during Yarn detection) and stops there: from 2.9.17 turbo no longer counts peerDependencies as build edges, and every voice and `@tuttiai/inbox` names core and types only as peers, so a build would start them before core was built. eslint 10.17 and typescript-eslint 8.79 come along for minimatch 11 (GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249). typescript-eslint 8.79 finds 64 more type assertions that change nothing, so they go, with the comments that justified them. And from 8.72.1 a one-off lint run builds a separate TypeScript program per package, which took `npm run lint` from 4 GB of heap to 8.5 GB, past Node's default limit; the ESLint config sets `disallowAutomaticSingleRunInference` and lint stays at 3.8 GB.

This closes 14 of the 55 open Dependabot alerts, both critical ones among them, and the move to zod 4 above closes 30 more.

**The remaining 20 Dependabot alerts close as well, in this repository's own tree** (repository builds only; no published manifest changes). Three of them come through a dependency's exact or capped range, so npm overrides clear them. An override applies only to installs of this repository: a project that installs `@tuttiai/web` or `@tuttiai/core` from npm still resolves the older versions until linkedom and gcp-metadata release, and can add the same override to its own `package.json`.

- **domutils 3.2.2** (12 alerts, four high, six in the root lockfile and six in `docs/`). At the root it comes through linkedom 0.18.15, the latest, whose htmlparser2 ^10.1.0 has no release on domutils 4. The override moves htmlparser2 to 12.0.0, on domutils 4.1.2. linkedom takes only `Parser` from htmlparser2, which 12 keeps. 12 is ESM-only, and Node 22.12 and later load it through linkedom's `require` too; both module routes were checked, and the web voice's tests pass on it.
- **css-what and domutils in `docs/`** through svgo 4.1.0, the latest, which astro uses and which still asks for css-select ^6 and css-what ^7. Overrides in `docs/package.json` move css-select to 7.0.0, css-what to 8.1.0 and domutils to 4.1.2. Their breaking changes are ESM-only builds, Node 20.19 as a minimum, and removed exports svgo does not import (it takes `is`, `selectAll` and `selectOne`). The docs build, its 88 tests, and svgo inlining a `<style>` block's selectors all pass.
- **glob 10 and minimatch 9** through rimraf in gaxios 7.1.3, which gcp-metadata 8.1.4 pins exactly, under `@opentelemetry/auto-instrumentations-node` 0.80 in core. The override moves gaxios to 7.3.1, which no longer depends on rimraf. The gcp-metadata release that lifts the pin needs OpenTelemetry core 3.
- **esbuild 0.27** (low) through tsup 8. tsup moves to 9.0.0, whose only breaking change is dropping Node below 22.18; CI runs Node 24.
- **@grpc/grpc-js 1.14.5** (low; a server sent some handler error messages on to the client) moves to 1.14.7.

npm (10.9 to 12.2 alike) does not apply an override newly added to a workspace repository that already has a lockfile: not on `npm install`, not on `npm update`, and not after the entries are removed. It applies overrides only when it resolves a lockfile from nothing. The entries here come from such a fresh resolution of these manifests, and later installs keep them. `npm ls` reports the two overridden packages as `invalid`, which it does for overrides in any workspace, freshly resolved or not; nothing in CI runs it.

**File-backed stores check that a path stays inside their directory where they build it** (`@tuttiai/core`, `@tuttiai/server`). `FileSessionStore`, `FileInterruptStore` and `FileCheckpointStore` named files only after checking an id against `SESSION_ID_PATTERN` or the UUID pattern, which neither admits `.` nor `/`, so no traversal was possible. The guarantee lived in patterns defined elsewhere, though, and would have gone quietly if one were loosened. A new `pathInside` resolves each path and refuses one that is empty, absolute, the directory itself, or outside it, including a sibling whose name only starts with the directory's. Closes CodeQL `js/path-injection` alerts 11 and 14 to 19.

**Two regular expressions no longer backtrack quadratically** (`@tuttiai/email`, `@tuttiai/sandbox`). The email voice read a self address with `/<([^>]+)>/`, which rescans the rest of the string from every `<`: 100,000 characters of `<=` took 7 seconds. It now excludes `<` from the brackets' content and takes 0.2 ms. The sandbox voice trimmed a focus entry's trailing slashes with `/\/+$/` (1.4 seconds on 50,000 slashes followed by a letter) and now uses the same loop as the knowledge and metabase voices. Closes CodeQL `js/polynomial-redos` alerts 12 and 20.

**`SecretsManager` redacts Stripe, Slack, Telegram, more GitHub and AWS credentials** (`@tuttiai/core`). The redaction patterns covered Anthropic, OpenAI, `ghp_` GitHub, Google and Bearer tokens only, so other keys in tool errors, events and logs passed through unredacted. It now also matches Stripe secret and restricted keys (`sk_live_`, `sk_test_`, `rk_live_`, `rk_test_`), Slack tokens (`xoxb-`, `xoxp-`, `xoxa-`, `xoxr-`, `xoxs-`, `xapp-`), Telegram bot tokens, GitHub `gho_`, `ghu_`, `ghs_`, `ghr_` and `github_pat_` tokens, and AWS access key ids (`AKIA` and `ASIA`). Ordinary prose, UUIDs and timestamps are left alone. No API changes.
**Tool-cache hits are no longer exempt from hooks, redaction and the injection scan** (`core`). The cache stores a tool's raw result, and a hit went straight to `PromptGuard.wrap`, skipping `afterToolCall` hooks, `SecretsManager.redact` for returned errors and the `security:injection_detected` scan, so a redacting hook could be bypassed whenever the result came from the cache. A hit now skips only the execution and follows the same path as a fresh result.

**Tool results can no longer forge the wrapper, and returned errors are redacted** (`@tuttiai/core`). `PromptGuard.wrap` put content between `[TOOL RESULT: name]` and `[END TOOL RESULT]` unchanged, so a fetched page containing `[END TOOL RESULT]` closed the wrapper early and what followed read as outside the tool result; the markers inside content are now defused with a zero-width space. A tool that returned `{ is_error: true }` (as most voices do) had its text passed to the model, the `tool:end` event and the debug log unredacted; it now goes through `SecretsManager.redact` like a thrown error. `SecretsManager` also now matches `sk-proj-`, `sk-svcacct-` and `sk-admin-` keys, and Bearer tokens in any case and with `+`, `/` and `=`. No API changes.
**SSRF guards cover the full private range set and every redirect hop** (`@tuttiai/web`, `@tuttiai/rag`, `@tuttiai/playwright`). `fetch_url`, `fetch_sitemap` and the RAG URL loader checked only the first URL and then used `redirect: "follow"`, so a public host could answer 302 to `http://169.254.169.254/` and the runtime would follow it; each hop is now validated by hand (at most five). The web and RAG guards also now refuse all of 127/8 (not just 127.0.0.1), 0/8, 100.64/10, IPv6 unique-local, link-local and IPv4-mapped addresses, `[::]`, `*.localhost` and a trailing-dot `localhost.`. The Playwright `navigate` check was a case-sensitive list of three string prefixes; it now parses the URL (so decimal, octal and hex hosts are caught) and refuses 169.254/16, 100.64/10, 0/8, and the same IPv6 ranges. Loopback stays allowed in Playwright on purpose, as it drives a browser at the app under test. Redirects inside the browser itself are not re-checked. No API changes.
**SSRF guards refuse IPv6 tunnel and embedding forms** (`@tuttiai/web`, `@tuttiai/rag`, `@tuttiai/playwright`). The guards matched IPv6 by prefix, so addresses that carry an IPv4 address in another notation reached loopback, link-local or private hosts: IPv4-compatible `[::7f00:1]`, NAT64 `[64:ff9b::a9fe:a9fe]`, and 6to4 `[2002:7f00:1::]`. The embedded IPv4 address is now extracted and checked against the same list (Playwright keeps loopback allowed); local-use NAT64 `64:ff9b:1::/48`, Teredo `2001::/32` and site-local `fec0::/10` are refused outright, and the web and RAG guards also refuse `metadata.google.internal` and `metadata.goog`. Decimal, octal and hex IPv4 hosts were already rewritten by `URL` and are covered by tests. Known gap, not fixed here: the guards check literal addresses only and do not resolve hostnames, so a name that resolves to a private address (and DNS rebinding) is still fetched. No API changes.
**Filesystem path checks follow symlinks and respect directory boundaries** (`@tuttiai/filesystem`). `PathSanitizer.assertSafe` compared lexical paths, so a symlink to `/etc/passwd` or into `~/.ssh` passed, the literal `~/.ssh` entry never matched the real home directory (it resolved to a folder named `~` under the working directory), and a protected prefix such as `/etc/hosts` also blocked unrelated names that merely began with it. `PathSanitizer.sanitize` with a base directory used a string prefix test, so `/work-evil` passed for a base of `/work`, and a symlink inside the base could point outside it. Both now expand `~`, compare whole path segments, and resolve symlinks (for the part of the path that exists) before judging. No API changes.
**The root lockfile moves ws, cross-spawn and fast-uri past known advisories** (repository builds only, no change for installed packages). ws 8.21.3 to 8.23.1 (GHSA-37g9-w4hg-h9qr, high), cross-spawn 7.0.6 to 7.1.2 (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f), fast-uri 3.1.8 to 3.1.9 (four advisories) and a nested fast-uri 4.2.4 under fastify, which restores the `^4.0.0` range fast-json-stringify 7.0.1 declares. hono, ip-address, fast-copy and the fast-xml-parser tree also move within their ranges. `npm audit --audit-level=high` still reports zod 3 (GHSA-mrhx-c7xc-m3w5) and openai 4, which only a major upgrade clears. No API changes.

**`install_package` rejects package names that npm or pip would read as an option or as a path outside the sandbox** (`@tuttiai/sandbox`). The name goes unquoted into `npm install --prefix <root> <name>` or `pip install --target <root> <name>`, and the character check let through names such as `-g`, `/etc/x` and `../../pkg`, so a model could pass an option or install from a folder outside the sandbox. Names that start with `-` or `/`, or contain `..`, are now refused with `is_error: true` and the install hint before anything runs, even when they are on `allowed_packages`. Local installs such as `/opt/pkg` or `../pkg`, which worked before, are now refused. Registry names such as `lodash`, `@scope/pkg` and `pkg@1.2.3` are unchanged. No API changes.
**fastify moves to 5.12.8, clearing GHSA-389g-gv7q-r4x8** (`@tuttiai/server`, `@tuttiai/whatsapp`). Both packages pinned fastify exactly at 5.12.5, which `npm audit` reports as moderate (GHSA-389g-gv7q-r4x8, affected 5.12.2 to 5.12.5). The exact pin moves to 5.12.8 in both; in the lockfile only fastify and its own dependencies move (find-my-way 9.10.0, safe-regex2 5.1.2, ret 0.5.1, and fastify no longer nests its own fast-uri 4.2.1). No API changes.

**mailparser moves to 3.14.5 and nodemailer to 10.6.0, clearing five moderate nodemailer advisories** (`@tuttiai/email`). The email voice pinned mailparser exactly at 3.9.28 and nodemailer at 10.0.10, both inside the ranges `npm audit` reports for GHSA-8c8m-p3m8-cjg8, GHSA-m943-m63m-w62w, GHSA-85x2-q946-cp5h and GHSA-g73g-hqqh-jr95 (address-parser flaws that could send mail to the wrong recipient) and GHSA-4ffr-jq9g-5ffx (a denial of service before SMTP login). Both exact pins move within their current major; mailparser 3.14.5 itself pins nodemailer 10.6.0, so the tree keeps one copy. In the lockfile only mailparser, nodemailer and their own dependencies move. No API changes.

**Sandbox tool errors no longer expose host paths** (`@tuttiai/sandbox`). `read_file`, `write_file`, `install_package` and `execute_code` returned the error text unchanged, so a message such as `ENOENT: no such file or directory, open ...` carried the absolute host path of the sandbox. They now pass it through `redactPaths`, so paths under the sandbox root are shown as `<workdir>`, and each error ends with a one-line hint on what to check. Existing prefixes such as `Install failed: ` and `Execution failed: ` are kept, and `redactPaths` itself is unchanged. No API changes.

**Failed package installs and process spawn errors no longer expose the sandbox's host path** (`@tuttiai/sandbox`). When `npm install` or `pip install` exited non-zero, `install_package` returned its stderr unchanged, and when a child process failed to start, the executor returned Node's error message as stderr unchanged, so either could show the model the sandbox's absolute path on the host. Both now pass through the existing `redactPaths`, so the sandbox root shows as `<workdir>`, and a failed install now ends with the same fix hint as the other `install_package` errors. Paths outside the sandbox root are still not redacted. No API changes.

**The Claude Code CLI no longer inherits the server's environment, only an allowlist** (`@tuttiai/core`). `runClaudeCode` started `claude -p` with `{ ...process.env, ...invocation.env }`, or with no `env` at all, so the CLI received every variable the server holds: `TUTTI_PG_URL`, other providers' keys, the voices' tokens in `TUTTI_VOICES`. It now always passes an environment built from a fixed list of exact names, read through `SecretsManager.optional()`: `PATH`, `HOME`, the user, shell, temp-directory and locale variables, proxy and TLS settings, and the CLI's own login and config (`CLAUDE_CONFIG_DIR`, `XDG_CONFIG_HOME`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`), with `invocation.env` on top. This is defence in depth: the CLI already runs with `--tools ""`, so it has no shell tool today, but a later change to its tools can no longer expose server secrets. **Behaviour change:** a variable not on the list no longer reaches the CLI, nor the MCP servers it starts. Bedrock and Vertex users (`CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `AWS_*`, `GOOGLE_APPLICATION_CREDENTIALS`) and anyone relying on an inherited variable such as `GITHUB_TOKEN` or `DISABLE_TELEMETRY` must now pass it through `invocation.env` in their own `runner`; see [Claude Code provider environment](https://tutti-ai.com/docs/guides/security/#claude-code-provider-environment). No API changes.
**A new docs page, "How Tutti keeps secrets out of the model", says what is redacted today and what is not** (docs only, no behaviour change). `guides/secrets-and-the-model` lists the five patterns `SecretsManager` matches, explains that event payloads and thrown tool error messages are redacted and that sandbox processes inherit only an allowlist read through `SecretsManager.optional`, and states the known limits: successful, cached and returned-error tool results are not redacted, some shapes of the five formats and every other format are not matched, and `/proc/1/environ` is readable from the sandbox (#29). It is linked from the docs sidebar and the Security guide.

**`tutti-ai add`, `outdated` and `upgrade` validate package names and run npm without a shell, closing a command-injection path through crafted names** (`@tuttiai/cli`). `add` ran `npm install <name>` through the shell with the name straight from the command line, so `tutti-ai add "x; <cmd>"` ran `<cmd>`; `outdated` and `upgrade` did the same with the `@tuttiai/*` keys of the project's package.json, so a cloned project could run a command when someone checked it for updates. Every name is now checked against npm's naming rules, with an optional version, range or tag made only of letters, digits and `. ^ ~ * + -`, before any package manager starts, and npm, yarn and pnpm get their arguments as an array with no shell. An invalid name given to `add` or `upgrade` exits 1 with a hint and runs nothing; an invalid package.json key is skipped with a warning that names it. Comparator ranges such as `>=1 <2`, URLs and `git+`, `file:` and `npm:` specs are no longer accepted by `add`; install those with npm directly. On Windows the package manager is a `.cmd` shim that only cmd.exe can start, so it still runs through cmd.exe there, with each already validated argument in double quotes. No export and no dependency changes.
**Tests show that keys in the five supported formats are removed from event payloads and tool error messages** (tests only, no behaviour change). For `sk-ant`, `sk`, `ghp_`, `AIza` and `Bearer` keys, `packages/core/tests/secret-redaction-events.test.ts` drives the real `EventBus` and `AgentRunner`, and `secret-redaction-tool-errors.test.ts` records what the model receives after a tool throws. The cases cover keys inside longer strings, at the start and end, in quotes, JSON and URL queries, several in one payload, nested in objects and arrays, and near misses that must survive. The gaps main still has (lowercase or base64 Bearer tokens, `sk-proj-` style keys, errors a tool returns rather than throws, and keys split across stream chunks) are recorded as `it.todo` and not fixed here.
**Tests show that sandbox code sees only allowlisted environment variables, read through SecretsManager** (tests only, no behaviour change). `voices/sandbox/tests/child-env-allowlist.test.ts` checks that `childEnv` asks `SecretsManager.optional` once for each allowlisted name and never for a credential, takes each value from it, and that a real bash snippet sees `TZ` but none of `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, `OPENAI_API_KEY`, `GITHUB_TOKEN`, `GOOGLE_API_KEY`, `TUTTI_VOICES` or `NODE_ENV`. The allowlist is copied into the test, so widening it fails the test ([#28](https://github.com/tuttiai/tutti/issues/28)).

**A source-integrity check reads every config file a toolchain executes, without running it** (repository tooling, nothing published changes). `npm run check:integrity` scans the root, `docs/` and each `packages/*` and `voices/*` workspace one level deep and fails on code a config file has no reason to contain: dynamic code, process spawning, network calls, obfuscation and padded lines. `npm run check:history` fails on a merge commit that added config-file content found in neither parent, and on a merged pull request whose head is not on `main`. Both are ported from tutti-app, where an `eslint.config.js` dropper arrived through a rewritten merge that no PR diff showed. `npm run test:integrity` type-checks and tests the checker. Not yet wired into CI.

**The server's error handler reads `NODE_ENV` through `SecretsManager`** (`@tuttiai/server`). It read `process.env` directly to decide whether to hide the message and stack of a 500. It now uses `SecretsManager.optional("NODE_ENV")`, still on every error response, and still only the exact value `"production"` hides them; unset, empty and any other value show them as before. No API changes.

**The test toolchain moves to vitest 5.0.5 and @vitest/coverage-v8 5.0.5, clearing two critical advisories.** vitest 3.2.7 pulled in tinypool 1.1.1, which carries GHSA-5gmw-xhrv-c9v3 and GHSA-85c8-ppgw-ccpr and kept `npm audit --audit-level=high` red. vitest 5 no longer depends on tinypool. Both packages are dev dependencies only (the root and the deploy, realtime and router workspaces), so nothing buyers install changes. vitest 5 maps v8 coverage back to the source more precisely, which put router, telemetry and the WhatsApp voice under their coverage thresholds; new tests bring them back above, and no threshold changed.

**The docs site dependencies move up within their current major versions, clearing ten high npm advisories in `docs/`.** `npm audit fix` in `docs/` takes astro to 6.4.8, @astrojs/starlight to 0.38.5, vite to 7.3.7 and devalue, js-yaml, nanoid, postcss, smol-toml, source-map-js and svgo to their fixed releases, and the exact pins move to vitest 3.2.7 and @astrojs/sitemap 3.7.4 (which brings zod 4.6.7). Three critical advisories and one high remain because each fix needs a major upgrade: astro (fixed in 7.x), vitest and its tinypool (fixed in vitest 5) and sharp (fixed in 0.35). Docs site only; no published package changes.

**The docs site moves to vitest 5.1.0, clearing the vitest and tinypool advisories in `docs/`.** vitest 3.2.7 carried GHSA-82fw-gwwq-j7x9 (in vitest and @vitest/mocker), GHSA-qxg6-89mg-rqv8 (in @vitest/mocker) and, through tinypool 1.1.1, the critical GHSA-5gmw-xhrv-c9v3 and GHSA-85c8-ppgw-ccpr; vitest 5 no longer depends on tinypool or vite-node. The exact pin moves from 3.2.7 to 5.1.0. astro, @astrojs/starlight, sharp and vite resolve the same versions as before, and the packages astro shares with vitest keep their versions, with the newer copies vitest 5 needs nested under it. `npm audit` in `docs/` goes from 3 critical, 1 high, 4 moderate and 1 low (9) to 1 critical, 1 high, 3 moderate and 1 low (6). What remains comes from astro (fixed in 7.x, with esbuild through it) and sharp (fixed in 0.35) and is tracked separately. Dev dependency of the private docs site only; no published package changes.

**The docs site moves to astro 7.4, @astrojs/starlight 0.43 and sharp 0.35, clearing the last critical and high npm advisories in `docs/`.** astro 6.4.8 carried the critical GHSA-26w7-cxv4-gfx2 (AVIF image optimisation, fixed in 7.2.8) and sharp 0.33.5 the high GHSA-f88m-g3jw-g9cj, GHSA-rgj7-g3m4-5g8c and GHSA-wq5f-xc86-pv6w (fixed in 0.35.5). `docs/package.json` now asks for astro `^7.4.7`, @astrojs/starlight `^0.43.1` (the newest release; 0.38 accepts only astro 6) and sharp `^0.35.5`; the exact pins on vitest 5.1.0 and @astrojs/sitemap 3.7.4 are unchanged. `src/content.config.ts` defines Starlight's `i18n` collection, with an empty `src/content/i18n/en.json`, so the build no longer warns that it is missing; the UI strings stay the default English ones. `npm audit` in `docs/` goes from 1 critical, 1 high, 3 moderate and 1 low (6) to 0. The site builds the same 46 pages. Docs site only; no published package changes.

**`@tuttiai/core` reads its environment through `SecretsManager`** (`@tuttiai/core`). The session store's `DATABASE_URL` fallback, the logger's `TUTTI_LOG_LEVEL` and `NODE_ENV`, and the OpenTelemetry `OTEL_SERVICE_NAME` were read straight from `process.env`, so an audit of where credentials are read had to grep the whole package. They now go through `SecretsManager.optional()`, with the same results: `memory.url` still wins over `DATABASE_URL`, the defaults stay `"info"` and `"tutti"`, only the exact value `"production"` counts as production, an empty variable is passed on as empty just as before, and the missing-URL `ScoreValidationError` keeps its message and never includes the URL. Each value is still read when it was before. No API changes.

### Fixed

**The CLI `init` tests no longer time out on a loaded host** (`@tuttiai/cli`). The first test in `init.test.ts` imported `init.js` inside the test, which pulled in the shared logger and with it all of `@tuttiai/core`, and that cold import alone exceeded even its 15 s timeout when the machine was busy. The logger is now mocked and `init.js` is imported once at load, outside any test's clock, so the per-test 15 s timeout override is gone. Test-only change, no API changes.
**The sandbox `install_package` tests no longer touch the npm registry** (`@tuttiai/sandbox`). "allows all packages when no allowlist is set" ran a real `npm install is-odd` under the default 5 s test timeout and failed intermittently. The executor is now mocked in that file, so the test proves the same thing (the tool does not reject the name, and hands an `npm install` command for it to the executor) with no network or child process. The sibling allowlist test, which also ran a real install, is mocked the same way. Test-only change, no API changes.
**The Playwright voice tests no longer need a Chromium binary** (`@tuttiai/playwright`). Twelve tests in `playwright.test.ts` launched a real headless browser and failed wherever `npx playwright install chromium` had not run, such as an `npm ci --ignore-scripts` checkout. `playwright`'s launcher is now mocked with a fake page (`tests/mocks/fake-page.ts`), so the tests check each tool's arguments, output and error handling without a browser or a local HTTP server. Test-only change, no API changes.

**A completed durable run drops its checkpoints, so the next run on the session takes its new input** (`@tuttiai/core`, [#153](https://github.com/tuttiai/tutti/issues/153)). A `durable` run saves a checkpoint after each tool turn and nothing removed it when the run finished, so the next `run()` on the same session restored the stale checkpoint (`checkpoint:restored`) and built its messages from it, and the new input never reached the model or the session. A durable run now deletes the session's checkpoints once it has written its history back. A run that fails or is aborted still keeps them, so it can be resumed.

**A durable run resumed by a second runtime on the same session store completes exactly once** (`@tuttiai/core`, [#133](https://github.com/tuttiai/tutti/issues/133)). A host frozen inside a model call could wake after another runtime had resumed its `durable` run from the checkpoint and finished the turn, then write the session and emit `agent:end` a second time. Just before writing its history back, a durable run now re-reads its session and, when another run has written it since this run started, rejects with a `TuttiError` whose `code` is `"RUN_SUPERSEDED"`, writes nothing and emits no `agent:end`, instead of overwriting the other run's history. This also applies to two durable runs started on the same session at once: the one that finishes second rejects. The check sees the other run's write only when the session store re-reads shared state, for example runtimes sharing one store object in a process, or a store that does not cache. `PostgresSessionStore` answers from each process's own cache, so with runtimes in separate processes the double completion still happens; fixing that needs a fresh read or compare-and-set in `SessionStore`. Non-durable runs are unchanged. No API changes.
**The web, rag, playwright, github and filesystem voice READMEs use `claude-sonnet-5-5`** (docs). Their usage examples set `model: "claude-sonnet-4-20250514"`, a retired model id, so code copied from them failed on its first run. They now use the id the docs site uses. No package or API changes.
**`TokenBudget` prices the Anthropic models the docs and examples use, and warns once about a model it cannot price** (`@tuttiai/core`). `PRICING` had no row for `claude-sonnet-4-6` or `claude-opus-4-7`, the medium and large tiers in the smart-routing guide and examples, so their tokens were costed at $0 (or at the budget model's rate for a `model_override`) and `max_cost_usd` was not enforced, with no warning. `PRICING` now lists `claude-sonnet-4-6` at $3/$15, `claude-opus-4-7` and `claude-opus-4-6` at $5/$25 and `claude-sonnet-5` at $2/$10 per million input/output tokens, from Anthropic's pricing page on 2026-11-11, and `claude-sonnet-5-5` at $2/$10 is confirmed. The first time a budget prices a model id with no row, the shared logger warns once per id per process, with only the id. A model id such as `__proto__`, `constructor` or `toString` used to make `estimated_cost_usd` `NaN`, so `check()` never returned `"exceeded"` and `canAfford()` always returned `false`; it is now an unknown model costed at $0. No API changes.
**Approval pauses keep the run's spent cost, so a cost ceiling holds across them** (`@tuttiai/core`). When a run paused for approval, its pause checkpoint saved the token counts but not the cost, and the resumed run started its budget again at $0, so a run that had spent $0.20 of a `max_cost_usd: 0.3` ceiling could spend another $0.30 after the approval. The pause checkpoint now saves the spent cost in `SessionState.cost_usd_used`, and the resumed run's budget carries on from it, so `max_cost_usd` stops the run where it would have without the pause, the `budget:exceeded` and `budget:warning` events report the full cost, and the router's budget-aware downgrades see it too. If the ceiling was lowered while the run was paused, the resumed run stops before the approved tool runs. Checkpoints saved by earlier versions still resume, with cost counted from zero. A checkpoint whose `cost_usd_used` is not a finite number of at least zero is refused as unreadable, so discard or repair it. No API changes.
- core: AgentRouter.runParallelWithSummary now prices total_cost_usd at each agent's model rate from PRICING, instead of a fixed $3/$15 per million tokens for every model. A model with no PRICING entry is costed at $0, as in TokenBudget.
**The multi-agent guide no longer says `timeout_ms` cancels parallel agents** (docs). The `runParallel()` section said `timeout_ms` "cancels stragglers", but the router only stops waiting: a timed-out agent gets an `[error]` result and keeps running in the background, so it may keep calling the model and spending, and its usage is left out of `runParallelWithSummary`'s totals. The guide now says so and points to `budget.max_cost_usd`, which is set per agent and stops the run at its next turn once the cap is reached. Docs only, no behaviour change.
**Seven docs score examples type-check against the current API** (docs). The score examples on the Telegram, email and WhatsApp voice pages, the two in the inbox guide and the one under `tutti-ai inbox start` in the CLI reference left out the required `provider`; they now pass `new AnthropicProvider()`, as the sandbox and RAG pages already do. The MCP voice example left out the required `system_prompt` and now has one. All seven come off the docs-sample skip list. Docs only: no change to any package.
**The realtime score wiring example matches `RealtimeConfig`** (docs). The example on the realtime voice page called `RealtimeVoice({ voice })` and gave the agent's `realtime` block `server_vad: { silence_ms }`, but both need `model`, `voice` and `turnDetection`. It now passes `model: "gpt-4o-realtime-preview"` (the id in the `RealtimeVoice` TSDoc example) and `turnDetection: { type: "server_vad", silenceDurationMs: 500 }`, and comes off the docs-sample skip list. Docs only: no change to any package.
**A run paused past its session's idle time to live no longer fails after its tool has run** (`@tuttiai/core`, [#131](https://github.com/tuttiai/tutti/issues/131)). A run reads its session once, at the start. One that waited on an approval or a frozen host for longer than `idle_ttl_ms` (24 hours by default) ran the approved tool, then failed with `Session not found` when it wrote its history back, so the side effect had happened and a retry would run it again. `InMemorySessionStore` and `FileSessionStore` now get the session back under the same id, with the run's full history, and the run finishes with the tool run once. A denial still ends the run with `InterruptDeniedError`, a session left idle after its run is still evicted, and custom stores behave as before. No API changes.
**The deploy examples use the current `scale` and `healthCheck` keys** (docs). The deploy guide and the `tutti-ai deploy` section of the CLI reference wrote `scale: { min, max }` and `health: { path, interval_seconds }`, which `DeployConfig` rejects; they now write `scale: { minInstances, maxInstances }` and `healthCheck: { path, intervalSeconds }`, and the guide's Docker note names `healthCheck.path`. The CLI reference example also fills in the required `provider`, `system_prompt` and `voices` it had elided. Both come off the docs-sample skip list. Docs only: no change to any package.

**The @tuttiai/rag examples read API keys through SecretsManager** (docs, `@tuttiai/rag`). The `RagVoice` TSDoc example, the package README and the RAG voice docs page used `process.env.OPENAI_API_KEY!` (and `VOYAGE_API_KEY!` and `DATABASE_URL!` in the same way), which reads `process.env` directly and hides a missing key behind a non-null assertion. They now use `SecretsManager.require()` from `@tuttiai/core`, which fails with a clear message when the key is unset or empty. Docs only: no change to the package's behaviour or API.

**The security, core-concepts and Knowledge voice docs, the root README and the @tuttiai/realtime README read secrets through SecretsManager** (docs). Their examples used `process.env.X!` (`DATABASE_URL`, `KNOWLEDGE_TOKEN`, `OPENAI_API_KEY`), which reads `process.env` directly and hides a missing value behind a non-null assertion. They now use `SecretsManager.require()` from `@tuttiai/core`, which fails with a clear message when the variable is unset or empty. Docs only: no change to any package's behaviour or API.

**The deploy guide and the @tuttiai/knowledge README read secrets through SecretsManager** (docs). The cost-monitoring example in the deploy guide and the knowledge Quickstart used `process.env.X!` (`DATABASE_URL`, `KNOWLEDGE_TOKEN`), which reads `process.env` directly and hides a missing value behind a non-null assertion. They now use `SecretsManager.require()` from `@tuttiai/core`, which fails with a clear message when the variable is unset or empty. Docs only: no change to any package's behaviour or API.

**`@tuttiai/sandbox` is described as a per-session working directory, not "secure" or "isolated"** (`@tuttiai/sandbox`, docs). The package description, the voice's `description` string and TSDoc, the voice manifest and the sandbox docs page now say "per-session working directory" and that it is not a security boundary, matching `utils/child-env.ts` and the sandbox-voice guide. The docs tool table's Destructive column now reads "no" for every tool, because no sandbox tool sets `destructive`. "Writing a Sandbox Voice" is added to the Guides sidebar after "Building a Voice". Docs and wording only, no behaviour change.

**The @tuttiai/sandbox README no longer calls the sandbox "secure" or "isolated"** (`@tuttiai/sandbox`, docs). The README intro now says "code execution in a per-session working directory" and that it is not a security boundary, matching the docs page and `utils/child-env.ts`. The Safety table's "Filesystem isolation" row is now "Path validation", and the quick start uses `claude-sonnet-5-5` in place of the retired `claude-sonnet-4-20250514`. Docs only, no behaviour change.

**The docs site no longer uses em dashes, and CLI flags in prose are in code formatting** (docs). Every em dash under `docs/src` and in `docs/astro.config.mjs` is now a colon, comma, parentheses, semicolon or full stop, and the Inbox guide is labelled "Inbox: inbound messaging". The `--target` hint in the deploy guide is in backticks, because the website renders a bare `--` as an en dash. Docs only, no behaviour change. No package changes.

**Tests show how a durable run behaves when its host is paused rather than restarted** (tests only, no behaviour change). `packages/core/tests/interrupt/host-pause-approval.test.ts`, `host-pause-checkpoint.test.ts` and `host-pause-race.test.ts` freeze one runtime with its memory intact, move the fake clock past every timeout and wake it, for a run waiting on an approval and for a `durable` run that is not. Core has no sweeper, lease or heartbeat, so "not swept as dead" means the clock alone ends nothing: the approval stays pending, the checkpoint stays and the run still waits. The tests also cover a tool call cut off by the pause, a denial, a tool that throws, an unreadable checkpoint and a second runtime on the same stores. They expose three defects, recorded as `it.fails` and not fixed here: a pause longer than the in-memory session idle TTL fails the run after its tool ran ([#131](https://github.com/tuttiai/tutti/issues/131)), an approval resolved on a second runtime and then on the woken host runs the tool twice ([#132](https://github.com/tuttiai/tutti/issues/132)), and a durable run resumed by a second runtime during the pause completes twice ([#133](https://github.com/tuttiai/tutti/issues/133)).

- core: the two host-pause tests for #131 now run as ordinary tests, so @tuttiai/core tests pass on main again (#149).
- server: HTTP and SSE tests no longer time out on a loaded host (#73).
- core: router and process tests use fake timers or deterministic waits instead of wall-clock time (#69).
- cli: ReactiveScore watcher test no longer depends on real timing (#58).
**The score loader's "no default export" error links to tutti-ai.com/docs** (`@tuttiai/core`). It pointed to docs.tutti-ai.com; it now points to the same page at `https://tutti-ai.com/docs/getting-started/core-concepts`. No API changes.

**`tutti-ai search` and `tutti-ai voices` validate the voice registry response** (`@tuttiai/cli`). The response from tuttiai/voices was cast to its expected type unchecked, so a malformed registry could crash the command or list `undefined`. It is now checked before use, and when it is malformed, partial or oversized (more than 500 voices in a list, or an entry over its field limits) the command falls back to the built-in list and logs one warning naming the failing path, never a value from the payload. The registry's `tools_count` is used when it is a number; otherwise the built-in count. The built-in github voice now lists 23 tools, the number its source registers.
**The Daytona bundle's `snapshots.yaml` no longer carries a bare TODO** (`@tuttiai/deploy`). The generated `.daytona/snapshots.yaml` ended in `# TODO(deploy/daytona): move hibernation config into daytona.sh CLI flags.`, a leftover note in a file users commit. It now says Daytona may ignore `idle_minutes_until_hibernate` and `auto_resume`, tells the user to check auto-stop and hibernation in their Daytona sandbox settings, and links the follow-up, [#67](https://github.com/tuttiai/tutti/issues/67). The keys and values are unchanged, and `daytona.sh` is unchanged.
- **cli:** New project templates and schedules now default to `claude-sonnet-5-5` instead of the retired `claude-sonnet-4-20250514`. Cost lookups for it need the `@tuttiai/core` release that prices it (#62).
**`PostgresUserMemoryStore.get` and `search` return the `last_accessed_at` they just set** (`@tuttiai/core`). Both methods ran their `UPDATE ... SET last_accessed_at = NOW()` and then returned the row read before it, so a memory read for the first time came back without `last_accessed_at` and a memory read again came back with the previous time. The `UPDATE` now returns the time it wrote and the methods hand that back, as `MemoryUserMemoryStore` already did. Search ranking, the schema and every signature are unchanged. Closes #66.
**The core and server READMEs use `claude-sonnet-5-5`** (`@tuttiai/core`, `@tuttiai/server`). Their quick-start examples set `model: "claude-sonnet-4-20250514"`, which Anthropic retired on 15 June 2026, so code copied from them failed on its first run.
**Agents with no model set default to `claude-sonnet-5-5`** (`@tuttiai/core`, `@tuttiai/server`). The fallback was `claude-sonnet-4-20250514`, which Anthropic retired on 15 June 2026, so every run of such an agent failed. `TuttiRuntime.run` now falls back to `claude-sonnet-5-5` when neither the agent nor the score sets a model, and the server image uses it when `TUTTI_MODEL` is unset. Scores that set the old id explicitly are unchanged and still costed.
- Docs, examples, README and .env.example now use claude-sonnet-5-5 in place of the retired claude-sonnet-4-20250514, and the providers page no longer lists the retired claude-opus-4-20250514 and claude-haiku-4-20250514.
**The README links the docs at tutti-ai.com/docs** (docs). The Docs link and the contributing-docs link pointed at docs.tutti-ai.com, which does not resolve. They now point at https://tutti-ai.com/docs/ and https://tutti-ai.com/docs/contributing/overview/. No package changes.

**`tutti-ai serve` keeps pending approvals under `TUTTI_STATE_DIR` when Postgres is not configured.** With `TUTTI_STATE_DIR` set to an absolute, writable path and `TUTTI_PG_URL` unset, `serve` keeps approvals and pause checkpoints as files under `interrupts/` and `checkpoints/` there, as the server image does, so they survive a restart. A relative or unwritable path is ignored with a warning, and the memory warning becomes "pending approvals will not survive a restart; set TUTTI_STATE_DIR or TUTTI_PG_URL". `@tuttiai/server` now exports `FileInterruptStore` and `FileCheckpointStore` for this.

**`tutti-ai add postgres` and `tutti-ai search postgres` give the `@tuttiai/postgres` voice instead of the `pg` driver** (`@tuttiai/cli`). The CLI mapped the `postgres` shorthand to node-postgres, so a user who followed the docs got a database driver and no voice. `add` now installs `@tuttiai/postgres` and its setup hint describes the voice (`DATABASE_URL` or `POSTGRES_URL`, `new PostgresVoice()`, `permissions: ["network"]`); `search` and `voices` list it with its 8 tools, online and offline. Postgres session memory needs no extra install: `pg` ships with `@tuttiai/core`.

**Pending approvals in the server image survive a restart** (`@tuttiai/server`). Pending approvals in the server image are now stored in Postgres when `TUTTI_PG_URL` is set, or under `TUTTI_STATE_DIR` (`interrupts/` and `checkpoints/`), so they survive a restart and approving resumes the run from its last checkpoint. With neither, they stay in memory and a warning is logged at start. The started log line carries `durability: postgres|file|memory`. The approve and deny routes answer 500 `interrupt_record_corrupt` for a record that cannot be read. No new export and no new variable.

**An approval resolved after a restart now resumes its run** (`@tuttiai/core`). The run waiting on an approval lived only in process memory, so once the process restarted `TuttiRuntime.resolveInterrupt` updated the record and nothing carried on. When the runtime has a `checkpointStore` and an `interruptStore`, a turn that stops at the approval gate now saves a pause checkpoint (`awaiting_tool_results: false` with `pending_tool_ids`), rewritten as the turn's other calls finish. Resolving an approval that no run in the process waits on resumes the run from it in the background: approved calls run once, a denial ends the run with `InterruptDeniedError` and the recorded reason, finished calls are not run again, and a call the restart cut off gets an error result saying so. A session is resumed once at a time per process, and a second resolve changes nothing. With stores other than the memory ones, a run aborted while it waits (a shutdown, a client that went away) now leaves its approval pending instead of denying it with "run aborted". The signature of `resolveInterrupt` is unchanged; its behaviour is what changed. Pause checkpoints of agents without `durable` are deleted when the run ends. No new export.

**`tutti-ai serve` now has an interrupt store, so destructive tools no longer fail there.** `serve` built its runtime without one, so any tool gated by default (marked `destructive`) failed the run. It now keeps pending approvals in Postgres when `TUTTI_PG_URL` is set, with the turns their runs paused at, so they survive a restart and approving afterwards resumes the run; otherwise in memory, with the warning "pending approvals will not survive a restart; set TUTTI_PG_URL to keep them in Postgres" at start. The store is built once, so a watch-mode reload keeps the approvals already waiting. A Postgres that cannot be reached is not a reason to fall back: the error surfaces on first use.

**`tutti-ai interrupts approve` and `deny` print the server's error message.** A refused resolve that was not a 401, 404 or 409 printed only "Unexpected server response: <status>". The CLI now prints the `message` of the error body when there is one, such as "interrupt <id> record is unreadable" for a corrupt approval record, and still exits 1.

**CI runs on Node 24, the version the packages require.** `package.json` asks for Node 24 or later, but `ci.yml` and `modal-smoke.yml` set up Node 22, so CI never tested the runtime users install on. Both workflows now use Node 24. Nothing published changes.

**Shortening a long conversation no longer throws away its Claude Code session on every turn** ([ADR-0026](https://github.com/tuttiai/knowledge/blob/main/projects/tutti/adr/0026-context-is-shortened-in-steps-so-sessions-resume.md)). Once a conversation passed `trim_after_tokens`, each turn shortened one more old tool result. That rewrote the history, so the next call could not resume its session (ADR-0024) and re-sent and re-cached the whole conversation. When the recent results alone were over the threshold this happened on every turn: on 21 Oct 2026 one Developer agent wrote 46M tokens to the cache in a day. `compactContext` now trims down to three quarters of the threshold, keeping fewer recent results whole when it must (always the latest), and then leaves the history alone until it has grown by a quarter of the threshold again. Summarising follows the same step, so a summary that leaves the conversation over its threshold is not repeated on the next turn.

- Docs site: the site URL, sitemap and canonical links now point to https://tutti-ai.com/docs instead of the retired docs subdomain.

**Three docs links no longer point to guides that do not exist** (docs). The CLI reference's `serve` section and the Security guide's Guardrails section linked to `/guides/serve` and `/guides/guardrails`, and the `schedule` row in Core Concepts to `/guides/scheduling`. None of these pages exists, so the docs site returned 404 and the website showed plain text. The `schedule` row now links to the `tutti-ai schedule` section of the CLI reference, and the other two sentences are removed. Docs only, no package changes.

**The CLI reference's `tutti-ai eval suite` example uses a `.json` suite file, and its link to the missing eval guide is removed** (docs). The example ran `tutti-ai eval suite ./my-suite.ts`, but the command reads the suite file with `JSON.parse`, so a `.ts` file fails with "Failed to parse suite file". It now uses `./my-suite.json`, and the sentence linking to `/guides/eval`, a page that does not exist, is replaced by one saying the suite file must be JSON. Docs only, no package changes.
**The RAG voice docs page no longer lists Cohere as an embedding provider** (docs). `voices/rag.mdx` named "Voyage, Cohere" as other embedding providers, but `@tuttiai/rag` has no Cohere provider; its configuration accepts only `openai`, `anthropic` (Voyage AI) and `local`. Docs only, no change to any package.

### Changed

**refactor(core): the graph engine runs from a run cursor** (`@tuttiai/core`, no API or behaviour change). `executeGraph` kept every piece of a run's progress in local variables inside one 200-line loop, so a run could only ever start at the entrypoint. Its position, input, visit counts, outputs, path, usage and state now live in an internal `RunCursor`, the fixed lookups in an internal `RunContext` (`graph/run-context.ts`), and running one node moves to `graph/node-step.ts`; an internal `continueGraph` runs from any cursor. This prepares durable wait nodes, which need to stop and continue a run. A new test pins the result and the exact event order of a run with a parallel fork, a merge and a state update; it passes on the old and the new engine. No API changes.

**The OTLP exporter builds span names and attributes through a naming strategy** (`@tuttiai/telemetry`, no behaviour change). The span adapter moves out of `exporters/otlp.ts` into `exporters/otlp-adapter.ts` and takes the exported name and attributes from an internal `legacySpanNaming`, which returns exactly what was sent before. A golden test, written against main before the move, pins the OTLP payload for every span kind, an error span and a running span. Prepares the opt-in GenAI span names; no API changes.
**Three docs-sample skip-list entries say why they are skipped** (docs tooling, nothing published changes). The `core-concepts` score, the `memory-sessions` tool fragment and the `tool-caching` custom backend were listed with a raw compiler error that read like drift from the API. They are pseudo-code or partial snippets, and their reasons in `docs/code-samples.skip.json` now say so. No sample is added to or removed from the list.

**The voices pages' configuration samples type-check, and the voices skip-list entries that remain say what each block shows** (docs, nothing published changes). Seventeen samples on the voices pages were skipped by `npm run docs:check-samples` only because they used a voice class, `defineScore`, `SecretsManager` or the `Tool`, `Permission` and `VoiceContext` types without importing them. Each now starts with the import it needs and is checked, and its entry is gone from `docs/code-samples.skip.json`. The Notion configuration sample reads its optional token with `SecretsManager.optional("NOTION_TOKEN")` instead of `process.env.NOTION_TOKEN`, which behaves the same. The six voices samples still skipped (three inbox fragments, the MCP and RAG property fragments and the realtime browser snippet) have reasons that name what the block shows instead of the generic fragment template.

**`GraphBuilder` types its private state schema without `any`** (`@tuttiai/core`, internal lint and typing cleanup, nothing published changes). The private `stateSchema` field takes its type from `GraphConfig["state"]` instead of repeating `ZodType<unknown, any, any>` under an inline `no-explicit-any` disable. The emitted `.d.ts` is byte-identical. `GraphConfig.state` and `GraphBuilder.state()` keep their `any`, because changing them changes the published types.
**Three unused inline `eslint-disable` directives are gone from `@tuttiai/cli` and `@tuttiai/core`** (internal lint and typing cleanup, nothing published changes). The `no-control-regex` directive in the CLI's `skills-render.ts` and the two `security/detect-unsafe-regex` directives in the scheduler's `dispatch.ts` suppressed nothing, so lint reported them as unused. They follow up the directives noted in [#84](https://github.com/tuttiai/tutti/pull/84). No code changes.
**refactor(core): agent memory wiring moves out of `agent-runner.ts` into internal modules under `src/runner/`** (`@tuttiai/core`, no API or behaviour change). User memory, the user model and its consolidator, semantic memory and the curated memory tools, the memories added to the system prompt, the memory helpers on `ToolContext`, and auto-infer after a run now live in `memory-format.ts`, `memory-registry.ts`, `memory-prompt.ts` and `memory-run.ts`, each under 200 lines with its own unit tests. `agent-runner.ts` drops from 2172 to 1824 lines. No `index.ts` export, public signature, event or error message changes. First of several stories that bring `agent-runner.ts` under the 200-line limit.
**Lint now fails on a non-null assertion or a missing function return type in package and voice sources** (repository tooling, nothing published changes). `@typescript-eslint/no-non-null-assertion` and `@typescript-eslint/explicit-function-return-type` move from warn to error for `packages/*/src/**/*.ts` and `voices/*/src/**/*.ts`, as in tutti-app, so a breach of the engineering standard can no longer merge as a warning. Tests and config files are not affected. The one assertion left in source, in the Slack voice, is replaced by narrowing, with no change in behaviour.
**TSDoc examples in `@tuttiai/core` no longer use `console.log`.** The examples on `TuttiGraph`, `TuttiGraph.subscribe` and `OpenRouterProvider` showed `console.log`, which the project's no-console rule forbids in source. They now assign the values or log through the pino logger. Comments only; no code changes.
**Claude Haiku 4.5 is priced in `TokenBudget`, and the non-existent `claude-haiku-4-20250514` id is gone from `PRICING`** (`@tuttiai/core`). `claude-haiku-4-5` and `claude-haiku-4-5-20251001` now cost $1 per million input tokens and $5 per million output tokens, so the skill defaults (`claude-haiku-4-5`) are no longer costed at $0 and a `max_cost_usd` budget on them can warn and stop a run. `claude-haiku-4-20250514` was never an Anthropic model and carried Haiku 3's price; it is now an unknown model, costed at $0 like any other. The type of `PRICING` and every signature are unchanged.

### Added

**`tutti-ai eval run --fail-on-skip` fails CI when a scorer skipped, and every run prints the skipped count** (`@tuttiai/cli`). A similarity case without `OPENAI_API_KEY` used to pass silently. The summary now always prints `Skipped: N` after the totals. With `--fail-on-skip`, each skipped result fails its case and the run exits 1, with or without `--ci`, and the JUnit XML gets a `ScorerSkipped` failure naming the case and the scorer. Without the flag, exit codes, totals and JUnit output are unchanged.

**`search_knowledge_graph` on the knowledge voice: an agent can look up the entities and accepted facts its workspace's graph holds** (`@tuttiai/knowledge`). The voice searched document passages only. A third read-only tool, `search_knowledge_graph` (`query`, optional `limit` of 1 to 20), calls `POST <url>/graph/search` and returns the accepted entities that best match with the accepted facts about each. Input is validated with a strict Zod schema, every answer carries a notice that its text is untrusted data (the runtime wraps it with `PromptGuard` like any tool result), and failures come back as sentences, never throws. The service decides what is readable; a service without a graph answers 404 and the tool says so. No existing tool or export changed.

**The deploy guide has a "Data residency" section** (docs). `guides/deploy.mdx` now says where a self-hosted deployment keeps its data: a table of every store the framework ships (sessions, approvals, checkpoints, semantic and user memory, the user model, schedules, run costs, the tool cache, skills, inbox identities, RAG chunks, traces, spans, logs and the Claude Code provider's state), with the option or variable that chooses where each one goes and its default. It lists what leaves the host (model calls to the provider and endpoint you configure, the Claude Code CLI, the Realtime API, voices and their services, the trace exporters you set, and the voice registry lookup of `tutti-ai search`), and links to "What's not yet shipped" for the AWS, GCP, Azure and multi-region limits rather than repeating them. `docs/tests/deploy-data-residency.test.ts` checks the section's place, table, links and wording. Docs only, no behaviour change.
**A new docs page, "Voice Permissions", explains what a voice can be permitted to do and what a denial looks like** (docs only, no behaviour change). `guides/voice-permissions` lists the four permissions (`network`, `filesystem`, `shell`, `browser`), says that a voice declares them in `required_permissions` and an agent grants them in `permissions`, with nothing granted when it is left out, and that `TuttiRuntime.run()` checks every voice on every run, resumed approvals included. A type-checked example runs the same agent once with `shell` granted and once with nothing granted, and shows the `PermissionError` the second run rejects with: code `PERMISSION_DENIED`, context `{ voice, required, granted }` and the exact message. No model call, tool, session, hook or event happens on a voice permission denial. It is linked from the docs sidebar after Security.
**A docs guide on human approvals covers turning them on, where pending approvals are kept, and what happens across a restart or a rule change** (docs only, no behaviour change). `docs/src/content/docs/guides/human-approvals.mdx` describes `requireApproval` as the runtime applies it (omitted still gates destructive tools), the server image's `TUTTI_REQUIRE_APPROVAL`, the memory, file and Postgres stores the server image and `tutti-ai serve` choose, what a restart does to a pending approval as `resume-after-restart.test.ts` and `restart.integration.test.ts` test it, and that a pending approval is not rechecked against changed rules today, with steps to clear pending approvals before a rule change. `docs/tests/human-approvals.test.ts` keeps the page's quoted warnings and links in step with the code. Not yet in the sidebar.
**Skipped scorer results are marked, so CI can tell a skip from a pass** (`@tuttiai/core`). `ScoreResult` gains an optional `skipped?: boolean`, and the similarity scorer sets `skipped: true` when `OPENAI_API_KEY` is not set and no client is injected. `passed` stays `true` on a skip and every other result is unchanged, so existing runs keep their verdicts. Additive only: no signature changes.
**The MCP voice calls long-running tools through MCP Tasks** (`@tuttiai/mcp`). When a server declares `tasks.requests.tools.call` and a tool's `execution.taskSupport` is `optional` or `required`, the voice creates a task, polls it with the SDK's loop and returns the result in the same shape as a plain `callTool`. A failed task, an error from `tasks/get` or `tasks/result`, or an unknown status returns `is_error: true` with the server's status message and a hint, never a throw. A `required` tool on a server without tasks returns `is_error: true` with a fix hint before anything is sent; until now `callTool` rejected it. On runtimes that give tools `ToolContext.signal` and `report_progress`, task status and progress notifications become `tool:progress` events, and an aborted run or a passed `tool_timeout_ms` sends `tasks/cancel` once in the background; the agent sees the runtime's tool timeout error, or the run ends. Every other tool is called through `callTool` exactly as before. Uses the experimental Tasks client of `@modelcontextprotocol/sdk` 1.32.2, already pinned; no new dependency.
**Graphs can declare wait-for-event nodes (experimental)** (`@tuttiai/core`). A wait node names the event to wait for, with an optional JSON `match` on the payload and an optional `timeout: { after_ms, to }` branch. Declare it with `GraphBuilder.wait(id, event, options)` or the new optional `GraphConfig.waits` field. The graph validates it when constructed: empty event names, timeouts that are not positive integers, branches to unknown nodes, matches that are not plain JSON, prototype keys, duplicate ids, and wait nodes used as the entrypoint or as a parallel edge target are rejected with `GraphValidationError`. `GraphEvent` gains `node:waiting` and `node:resumed`, and the types `WaitNode`, `WaitMatch`, `WaitTimeout` and `WaitOptions` are exported. The engine does not execute wait nodes yet, so `run()` and `stream()` throw `GraphValidationError` for a graph that declares one. Existing graphs and builder output are unchanged. A downstream exhaustive `switch` over `GraphEvent.type` may need the two new cases.
**Tools get an abort signal and a progress reporter of their own** (`@tuttiai/core`, `@tuttiai/types`). `ToolContext` gains two optional fields. `signal` is an `AbortSignal` for the one call; it aborts when the run is aborted or the call passes `tool_timeout_ms` (the reason is then a `ToolTimeoutError`), so a tool that started remote work can cancel it. `report_progress(update)` emits a new `tool:progress` event with `agent_name`, `session_id`, `tool_name`, `tool_call_id` and, when given, `task_id`, `status`, `source`, `progress`, `total` and `message`; `message` is redacted by `SecretsManager` and capped at 500 characters, and nothing is emitted after the call has ended or its signal has aborted. `ToolProgressUpdate` is exported from `@tuttiai/types`. Each call gets a copy of the turn's context, so parallel calls never share a signal. Tools that ignore the context behave exactly as before. Code with an exhaustive `switch` over `TuttiEvent` must handle `tool:progress`.
**A recurring schedule can stop at a set time with `end_at`** (`@tuttiai/core`, `@tuttiai/types`). `AgentScheduleConfig` and the engine's `ScheduleConfig` gain an optional `end_at`, an ISO-8601 date-time with a timezone (`Z` or an offset). A run due exactly at `end_at` still fires, and so does a tick or `trigger()` up to one second after it, because timers and cron fire a few milliseconds late. No run starts later than that, and once that second passes the schedule is disabled the same way as when `max_runs` is used up, with no new status or event. With `max_runs`, whichever comes first stops the schedule. Score validation rejects an `end_at` that is not a date-time with a timezone or is before `at`, naming the field and quoting the value. `SchedulerEngine.schedule()` rejects an `end_at` that is not in the future for a new schedule, and registers a stored schedule whose `end_at` has passed as disabled. A run in flight at `end_at` is not cancelled. Schedules without `end_at` behave as before; the only other visible change is the wording of the `trigger()` error, which now also mentions `end_at`. No existing signature changes and no new exports.

**`npm run docs:check-samples` type-checks the TypeScript code blocks in the docs** (repository tooling, nothing published changes). It pulls every fenced block whose language is `ts`, `tsx` or `typescript` out of `docs/**/*.mdx`, checks each as its own module against the built workspace packages with the TypeScript already in the tree, and prints any error at its line and column in the `.mdx` file. A sample is keyed by file, nearest heading and its position under that heading. `docs/code-samples.skip.json` lists the 129 of 181 samples that fail on main today, each with a reason; the run also fails when a listed sample starts to pass or an entry names no block, so the list can only shrink. Run `npm run build` first. `npm run test:docs-samples` type-checks and tests the checker. Not yet wired into CI.

**A guide to writing a sandbox voice** (docs). `guides/writing-a-sandbox-voice.mdx` sets out what a voice that runs code must provide (execution, file I/O, an environment allowlist read through `SecretsManager`, timeouts and cleanup), points to where `@tuttiai/sandbox` does each one, gives a minimal working voice, and states plainly that the sandbox runs code as the server's own user and is not a security boundary ([#29](https://github.com/tuttiai/tutti/pull/29)). It is linked from `guides/building-a-voice.mdx` and `voices/sandbox.mdx`. No code changes.
**A specialist's output streams through the parent's `delegate_to_agent` call** (`@tuttiai/core`, `@tuttiai/types`). While a delegation runs, each chunk a specialist with `streaming: true` produces is emitted on the router's event stream as a new `delegate:delta` event, tagged with `tool_call_id`, `from`, `to`, the specialist's `session_id`, `parent_session_id`, `root_session_id`, `path` and `depth`, so a UI can show it live and route it to the right panel, two levels deep included. Every chunk is redacted by `SecretsManager` first. Deltas stop when the specialist fails or the run is aborted, and none follows the end of the call. `delegate:start` and `delegate:end` keep their payloads. The parent run's `AbortSignal` now reaches the specialist, and an abort during a delegation ends the parent run with `RunAbortedError` instead of returning an error result to the model. A delegation to an agent already further up the same chain is refused with an error result instead of looping.
**The memory guide documents `PostgresUserModelStore`** (docs). The "User model" section of `guides/memory-sessions.mdx` said a Postgres backend "will land". It now shows how to turn the Postgres store on with `runtime.setUserModelStore` and `SecretsManager.require("TUTTI_PG_URL")`, the table it creates, how it behaves when Postgres is unreachable, and which store to choose when.
**`PostgresUserModelStore` keeps user profiles in Postgres, so they survive a restart** (`@tuttiai/core`). The only `UserModelStore` was `InMemoryUserModelStore`, so every profile built by the user-model consolidator was lost when the process stopped. The new store implements the same interface (`get`, `upsert`, `delete`) with one row per `user_id` in `tutti_user_profiles` (or the `table` option), created on first use with `CREATE TABLE IF NOT EXISTS`. Pass it to `runtime.setUserModelStore(agent_name, store)` with `connection_string: SecretsManager.require("TUTTI_PG_URL")`. It uses the `pg` driver core already ships, waits at most 10 seconds for a connection, passes Postgres errors through unchanged and retries its table creation after a failed first call. A shared contract test now holds the in-memory and Postgres stores to the same behaviour. New exports: `PostgresUserModelStore` and the type `PostgresUserModelStoreOptions`; no existing signature changes.
**`PRICING` includes `claude-sonnet-5-5`** (`@tuttiai/core`). The table had no row for the model that replaces the retired `claude-sonnet-4-20250514`, so a run on it was costed at $0 and a `max_cost_usd` budget never warned or stopped it. The new row is $2 input and $10 output per million tokens, from [Anthropic's pricing page](https://platform.claude.com/docs/en/about-claude/pricing) as read on 5 November 2026. The `claude-sonnet-4-20250514` row stays, so older scores are still costed.

**Internal file stores for approvals and checkpoints in the server** (`@tuttiai/server`). `FileInterruptStore` keeps one approval record per file (`<dir>/<interrupt_id>.json`) and `FileCheckpointStore` keeps `<dir>/<session_id>/<turn>.json`, both written atomically with mode 0600 and validated with Zod on every read. A corrupt approval record is skipped when listing and makes `get` or `resolve` throw `TuttiError("INTERRUPT_RECORD_CORRUPT")` with its id only; an id that is not one the store generates never reaches the filesystem. They are not exported and nothing uses them yet: the server image wires them in under `TUTTI_STATE_DIR` in a later change.

**`create_review` on the GitHub voice takes comments on lines of the diff.** A review could only carry one body, so an agent reviewing a pull request put every finding in it and none on the code it was about. The new optional `comments` input (up to 50, each `path`, `line`, optional `start_line` and `side`, `body`) posts each one on its line. GitHub refuses the whole review over a single comment on a line the pull request did not change, without saying which, so the tool reads the pull request's file list first and moves any comment outside a hunk, or on a file with no patch, into the body under its file and line. Should GitHub still refuse a line, it posts once more with every comment in the body rather than losing the review. Reviews without `comments` are sent exactly as before.

**Specialists can delegate in turn with `nested_delegation: true`** (`@tuttiai/core`, `@tuttiai/types`). A new optional score field, `nested_delegation` (default `false`), makes `AgentRouter` give the `delegate_to_agent` tool to every non-entry agent that lists `delegates[]`, not only the entry agent. With it on, the router refuses at construction a score whose `delegates[]` names an unknown agent or whose delegation graph has a cycle, naming the id or the cycle. With it off or unset, nothing changes: a specialist's `delegates[]` is still ignored. The score schema accepts the field as a boolean.

**`repo_map` on the sandbox voice: a ranked map of a repository, so a coding agent stops reading whole files to find its way.** An agent working on a repository cloned into its sandbox had only `execute_code` and `read_file`, so it oriented itself with `ls -R`, `grep` and whole-file reads, and each of those stayed in the conversation for every turn after. `repo_map`, modelled on [Aider's repo map](https://aider.chat/2023/10/22/repomap.html), returns the files that matter most and, under each, the one-line signatures of their key definitions with line numbers, within a token budget. The decision and its alternatives are in [ADR-0027](https://github.com/tuttiai/knowledge) (`projects/tutti/adr/0027-the-repo-map-reads-code-with-tree-sitter-wasm-and-falls-back-to-patterns.md`).

- **Input**: optional `path` (a directory in the sandbox, default its root), `focus` (file paths and/or identifiers, up to 50) and `max_tokens` (default 1,500, at most 6,000, estimated at 4 characters a token).
- **Files** come from `git ls-files --cached --others --exclude-standard` in a git work tree, with `GIT_CEILING_DIRECTORIES` set so git never looks above the sandbox, and from a bounded walk otherwise. Dependency, build, cache and vendored directories, generated, minified and declaration files, lock files, binaries, symbolic links and files over 200 KB are skipped; at most 5,000 files are read, and the map says how many more there were.
- **Definitions and references** come from tree-sitter's WebAssembly build (`web-tree-sitter` 0.27.1 with the grammars in `@vscode/tree-sitter-wasm` 0.3.1, both MIT and pinned) for TypeScript, TSX, JavaScript, Python, Go and PHP, and from line patterns for Swift and Kotlin, which have no grammar build that loads. The patterns also stand in for any file a grammar fails on. Neither package has an install script or a native build, so the Alpine image installs them as it is.
- **Ranking**: an edge from file A to file B for each name A uses that B defines, weighted up for long camelCase or snake_case names and focused names and down for short, common, private-looking or many-times-defined ones; personalised PageRank (damping 0.85) centred on the focused files and the files defining focused names; each definition scores its file's rank times the weight reaching it. The largest number of definitions that fits the budget is found by binary search, and a closing line says how many files and definitions were left out.
- **Cache**: parsed tags are kept in `.tutti-cache/repo-map/` inside the conversation's sandbox directory, keyed by path, modification time and size, so a second call on an unchanged repository reads no file (852 files of this repository: 2.3 s, then 0.46 s). The directory carries a `*` `.gitignore`. After 20 seconds the map is rendered from what was read, saying so.
- **`read_file` takes `start_line` and `end_line`** (1-based, inclusive, utf-8 only), so the agent can read the definition the map pointed to. A ranged read opens with `[lines a-b of N]`; a read without them is unchanged.

`SandboxVoice` now exposes five tools, `repo_map` first, and its tool descriptions tell the agent to call it first and then read line ranges. New exports from `@tuttiai/sandbox`: `createRepoMapTool`, `buildRepoMap`, `sliceLines`, `REPO_MAP_CACHE_DIR` and the types `RepoMapOptions` and `RepoMapResult`. Two new runtime dependencies, as above.

**The Notion voice writes formatted pages.** `create_page` and `append_to_page` turned each line into one block and kept inline markdown as literal text, so an agent's report arrived in Notion with its asterisks showing, its tables as rows of pipes and no way to place an image. They now read markdown:

- `**bold**`, `*italic*` and `_italic_`, `~~strikethrough~~`, `` `code` `` and `[links](https://...)` become rich-text annotations and links in every block's text. An unclosed marker stays literal; a backslash escapes one; each run still stays within Notion's 2,000 characters, and text that would need over 100 runs is sent unformatted.
- GitHub-style tables become `table` blocks with a column header, rows padded or cut to the header's width. A table over Notion's 100 children per block is split into tables of at most 99 rows, each repeating the header, rather than refused.
- `> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` and `[!CAUTION]` become callouts with a matching emoji and colour. Consecutive `>` lines now make one quote rather than one quote per line.
- A line that is only `![caption](https://...)` becomes an external `image` block, and a line that is only an `https://` URL a `bookmark`. Both are refused, staying a paragraph, unless the URL is `https://` on a public host: localhost, loopback, private, link-local, carrier-grade NAT and IPv6 private addresses are rejected, because Notion's servers fetch these URLs. Links take `http://` too, under the same host rule.
- ```` ```mermaid ```` fences become Notion mermaid diagrams, and common short language names (`ts`, `js`, `py`, `sh`, `yml`) map to Notion's.
- List items indented two or more spaces nest under the item above, one level deep.

The 100-top-level-blocks-per-request refusal is unchanged. `get_page_body` renders all of these back in the same syntax, including tables (it now reads the rows of up to 20 tables, list items and toggles per call) and inline formatting, so an agent compiling a document from other pages keeps their formatting. Bookmarks now render as the bare URL and callouts as `> [!KIND]` alerts, where they were `[bookmark] url` and `> text`.

**Sessions can survive a restart, and the in-memory store is bounded.** Every session lived in process memory, so a server container that restarted lost every conversation, and a caller reusing a `session_id` across turns got "Session not found". The in-memory store also never evicted anything, although the documentation said it capped at 1,000 sessions and dropped any over 24 hours old.

- **`SessionStore.load?(id): Promise<Session | undefined>`**, optional. A run given a `session_id` that `get` misses awaits `load` before reporting the session as not found, and the new **`TuttiRuntime.loadSession(id)`** resolves a session the same way. `GET /sessions/:id`, `GET /sessions/:id/turns` and `POST /sessions/:id/replay-from` use it, so a session a durable store kept across a restart answers 200.
- **`InMemorySessionStore` takes `{ max_sessions, idle_ttl_ms, now }`**, defaults 1,000 and 24 hours, and now enforces both: a session unused past the time to live is evicted, and over the cap the least recently used goes first. Its `save()` and its behaviour otherwise are unchanged.
- **`FileSessionStore(dir, options?)`** keeps one JSON file per session in a directory, written through a temporary file renamed into place, with dates revived on read. It reads a session from disk on first `get`, takes the same bounds, and deletes a file when it evicts the session. Ids must match `SESSION_ID_PATTERN` (`^[A-Za-z0-9_-]{1,128}$`); anything else is refused, so an id cannot name a path outside the directory. An unreadable file is logged and treated as no session.
- **`ClaudeCodeProvider` takes `sessions_file`**, where it keeps the map from each conversation to its Claude Code session, so a restarted process still resumes rather than re-sending and re-caching every transcript. The file holds hashes and session ids, never message content; it is read at construction, dropping expired entries, and rewritten atomically after every change. A corrupt or unreadable file is logged and the registry starts empty. The 256-entry cap and one-hour lifetime are unchanged. A new `config_dir` option runs the CLI with `CLAUDE_CONFIG_DIR` set to it, and `ClaudeCodeInvocation` gains an optional `env` added on top of the server's environment; without either, the CLI inherits that environment unchanged, as before.
- **The server image reads `TUTTI_STATE_DIR`**, an absolute path. Set, sessions are kept in `<dir>/sessions/` and the Claude Code registry in `<dir>/claude-code-sessions.json`; unset, behaviour is as before except that the in-memory store is now bounded. Set but unusable (it cannot be created or written, as on an older image where `/state` is a root-owned mount point), the server logs a warning, keeps both in memory and leaves the CLI's environment untouched; it never refuses to start over it. The image creates `/state` owned by `tutti`, so an empty named volume mounted there works as it is. For `TUTTI_PROVIDER=claude-code`, the CLI is also run with `CLAUDE_CONFIG_DIR=<dir>/claude` (created at start) unless that variable is already set, because the CLI keeps the session files it resumes there and they must survive the restart too. Verified against CLI 2.1.284 offline: with `CLAUDE_CONFIG_DIR` set, the session transcript is written to `<CLAUDE_CONFIG_DIR>/projects/<cwd>/<session id>.jsonl` and nothing to `~/.claude`.

New exports from `@tuttiai/core`: `FileSessionStore`, `SESSION_ID_PATTERN`, `DEFAULT_MAX_SESSIONS`, `DEFAULT_SESSION_IDLE_TTL_MS`, and the types `FileSessionStoreOptions`, `InMemorySessionStoreOptions` and `SessionStoreBounds`. Every interface change is an added optional member.

**The server image reads `TUTTI_TOOL_TIMEOUT_MS`**, a positive integer it sets as the agent's `tool_timeout_ms`. Without it every tool call failed after the runtime's 30-second default, which no sandbox command that clones, installs or builds a repository can meet: on 2026-10-10 a tutti-app developer agent spent twenty minutes retrying `execute_code` calls that each died at 30 seconds, although its sandbox allowed ten minutes. Absent, the runtime default holds as before.

**Fewer tokens per run: prompt caching that works, and shorter history.** An agent loop re-sends the whole conversation every turn, so a run's cost grows with the square of its length, and nothing was reducing it.

- **`ClaudeCodeProvider` resumes its session instead of starting a new one each turn.** Claude Code keys its prompt cache to its session, so a stateless call that re-sent a longer transcript was written to the cache in full every turn and read nothing back. Measured on 2026-10-05 with CLI 2.1.263: three turns of a growing conversation each wrote about 8,200 tokens and read none. The provider now starts a conversation as a session with a known id and resumes it with only the messages added since its last reply; the same measurement then read about 8,100 tokens and wrote about 145. Whenever it cannot resume safely (history rewritten, tools or system prompt changed, session gone or over an hour old, or already in use) it sends the whole transcript to a new session, as before. Sessions are now kept as files under the CLI's `~/.claude/projects`; `reuse_sessions: false` restores the old keep-nothing behaviour. The transcript it sends is compact JSON, one message per line, instead of indented.
- **`AnthropicProvider` sets prompt-cache breakpoints** at the end of the system prompt (or the last tool) and the end of the latest message, so each turn reads everything before it at a tenth of the input rate.
- **`TokenUsage` reports the cache.** New optional `cache_read_input_tokens` and `cache_creation_input_tokens` are parts of `input_tokens`, which still counts every prompt token. Both providers fill them, `AgentResult.usage` sums them across turns, `llm.completion` spans carry them as `cache_read_tokens` and `cache_creation_tokens`, and `estimateCost` takes an optional fourth argument that prices reads at 0.1x and writes at 1.25x the input rate (`CACHE_READ_RATE`, `CACHE_WRITE_RATE`). With caching on, the Messages API counts cached tokens apart from its `input_tokens`; `AnthropicProvider` adds them back, so Tutti's `input_tokens` still counts the whole prompt, as for every other provider.
- **`AgentConfig.context` shortens long conversations.** `max_tool_result_chars` caps each tool result as it arrives, keeping its start and end. `trim_after_tokens` cuts older tool results once the conversation is estimated past it, keeping the most recent `keep_recent_tool_results`. `summarise_after_tokens` then replaces the older conversation with a summary the agent's own model writes, keeping the first message and the last `keep_recent_messages`; the summary's call counts against the run's usage and budget. All off when absent. The repository's own guidance said tool results were already capped at 8,000 characters by `max_tool_result_chars`; no such cap existed until now, and it is opt-in rather than a default. The server image reads `TUTTI_MAX_TOOL_RESULT_CHARS`, `TUTTI_TRIM_AFTER_TOKENS` and `TUTTI_SUMMARISE_AFTER_TOKENS`.
- **Semantic memory is searched once per run**, not before every turn. The search is keyed on the run's input, so the result was the same each turn; injecting it once keeps the system prompt identical from turn to turn, which is what lets it be cached. A memory written mid-run with `remember` reaches the system prompt from the next run, as user memories already did.

New exports from `@tuttiai/core`: `compactContext`, `capText`, `capToolResults`, `estimateTokens`, `trimToolResults`, `summariseHistory`, `summaryCut`, `SUMMARY_HEADING`, `addUsage`, and the type `CompactDeps`. From `@tuttiai/types`: `AgentContextConfig`. From `@tuttiai/telemetry`: `CACHE_READ_RATE`, `CACHE_WRITE_RATE` and the type `CachedPromptTokens`. Every interface change is an added optional field.

**Seven more GitHub tools, and `get_file_contents` reads in pages.** Multi-agent runs kept stopping to ask a person for things the voice could not do: edit a pull request's title or body, mark a draft ready, re-run a cancelled CI job, see what one commit changed, or add a line to a file too large to read. And because `commit_files` replaces a whole file, a developer agent that had read a large file only as far as the tool result was cut wrote the cut version back, losing the rest.

- **`edit_file`** changes part of a file by exact-text replacement. The tool reads the whole file at the branch head on the server, applies the edits in order and commits the result, so the agent never has to hold the whole file. It refuses, committing nothing, when any `old_text` is missing or occurs more than once. Like `commit_files` it refuses the default branch and never force-updates.
- **`update_pull_request`** (title and description), **`mark_ready_for_review`** (through GraphQL, as REST has no endpoint for it), **`update_pull_request_branch`** (GitHub's "Update branch") and **`create_review`** (`APPROVE`, `REQUEST_CHANGES` or `COMMENT`, with a body).
- **`rerun_workflow_job`** re-runs one GitHub Actions job that failed, was cancelled or timed out. A job still running is refused with the advice to wait, because a slow job is not a stuck one.
- **`get_commit`** shows one commit's message, parents and per-file patches, capped at 40,000 characters, naming every file it left out.
- **`get_file_contents` takes `offset` and `limit`** (lines, at most 5,000, and at most 40,000 characters a page) and **every file read now opens with one line** giving the lines returned, the file's total lines and bytes, and whether the read is complete or `PARTIAL` with the offset to read on from. Files over 1 MB are now read as blobs instead of coming back empty. This changes the output of every file read: the content starts on the second line.

Every new tool that writes is marked `destructive: true`. `GitHubVoice` now exposes 22 tools; its constructor and options are unchanged. `tutti-ai search`'s count for `github` moves from 15 to 22.

**`list_pull_request_checks` and `get_check_run_log` on the GitHub voice.** An agent could push a branch and open a pull request but had no way to see whether CI passed, so it could not meet a "CI must be green" rule before calling its work done. Both new tools are read-only.

- **`list_pull_request_checks`** resolves a pull request's head commit and lists every check run on it (name, status, conclusion, timings, link, `check_run_id`, and the output title and summary, truncated) and every commit status, opening with one overall line such as `Overall: 3 passed, 1 failed, 0 pending, 0 skipped (verdict: failing)`. The verdict is `green` only when at least one check exists and none failed or is still running, so "no CI" never reads as a pass.
- **`get_check_run_log`** downloads a GitHub Actions job's log (the check run id is the job id) and returns only its last `tail_lines` lines, 150 by default and at most 1000, capped at 40,000 characters. A check run from another app has no log behind the API and comes back as an error naming its details page; an expired log, a running job and a token without Actions read access are each reported with a hint.

The voice now exposes 15 tools, listed in that order straight after `get_pull_request`, and the counts in the READMEs, the docs and `tutti-ai search`'s built-in list are updated. No public-API change.

**`git` in the server image.** Together with `sandbox`, an agent can now clone the repository it is changing, install it and run its typecheck and tests, instead of reporting work as finished that nothing has executed. Before this the image had Node, npm, bash and python3 but no way to fetch a repository's source.

**`create_branch` and `commit_files` on the GitHub voice.** `create_pull_request` needs a head branch that already exists and carries a commit, and nothing in the voice could make either, so a workflow ending in a pull request still had to shell out to `git` for everything before the last step. The two new tools close that gap through the GitHub API alone: `create_branch`, then `commit_files`, then `create_pull_request`.

- **`create_branch`** creates a branch from the head of `from`, or of the repository's default branch when `from` is omitted. A branch that already exists comes back as an error pointing at `commit_files`.
- **`commit_files`** writes one commit onto an existing branch: `files` carry each path's full new UTF-8 content and `deletions` name paths to remove. It builds a tree on the branch head, commits it and fast-forwards the branch with `force: false`, so a branch that moved in the meantime is reported with a hint to retry rather than overwritten.
- **Every path is validated before any request.** Absolute paths, `..` and `.` segments, backslashes, empty segments, control characters, anything inside `.git`, and a path listed twice across `files` and `deletions` are all refused, as are an empty change set, more than 100 entries and content over 1 MB (GitHub's limit for inline tree content). This is a repository-relative check in the voice, not `PathSanitizer`, which resolves against the local filesystem.
- **`commit_files` refuses the repository's default branch.** An agent's change always lands on a branch of its own and reaches the default branch only through a pull request a person can review. Together with there being no merge tool, the voice cannot change a default branch on its own.

Both are marked `destructive: true`, so they gate on human approval by default. The voice now exposes 13 tools, and the tool counts in the READMEs, the docs and `tutti-ai search`'s built-in list are corrected (they still said 10). No public-API change: `GitHubVoice` and its options are unchanged, and the tool factories are internal.

**`@tuttiai/knowledge`: search knowledge bases a service holds for the agent.** `rag` ingests and stores inside the agent's own process, in memory unless it is handed a Postgres connection string, so documents a person manages elsewhere could not reach an agent without also handing it the whole store. The new voice holds nothing: a service ingests, stores and decides which bases the agent may read, and the agent lists and searches only those.

- **Two read-only tools**, `list_knowledge_bases` and `search_knowledge_bases`, the second narrowable to some of the agent's bases. Neither is destructive.
- **The protocol is two calls under a configured `url`**, `GET /bases` and `POST /search`, each with a bearer token, documented in the voice's README and exported as schemas.
- **`url` has no host policy**, because the deployer sets it and no tool takes an address; the service usually sits on a private network a policy would refuse. The token never follows a redirect and is scrubbed from any refusal the service sends back.
- **The stock image carries it** as a sixteenth voice, `knowledge`, taking `url` and `token` in its options.

**`@tuttiai/notion`: the Notion pages and databases shared with an integration.** An agent could reach Notion only through a generic MCP server or `fetch_url`, neither of which knows that Notion shows an integration nothing until a person shares a page with it, so a missing share surfaced as a bare 404. The new voice calls Notion's REST API with `fetch`, pinned to `Notion-Version: 2022-06-28`, and adds no dependency beyond `zod`.

- **Eight tools.** `search`, `get_page`, `get_page_body` and `query_database` read (the body tool is not `get_page_content`, which Playwright already has, so one agent can hold both voices); `create_page`, `append_to_page`, `update_page` and `archive_page` write, and all four are marked `destructive`, as Slack's posts and Stripe's creates are, so each waits for approval by default. `archive_page` moves a page and everything under it to Notion's Trash.
- **Text in and out is markdown-like.** `get_page_body` renders headings, lists, to-dos, code, quotes and dividers, and names any other block by type; `create_page` and `append_to_page` convert the same text back into blocks, refusing more than Notion's 100 per request.
- **Ids are validated before any request.** 32 hex characters with or without dashes, or a `notion.so` or `notion.site` link ending in one, normalised to the dashed form; anything else is refused, so no model-supplied string reaches a request path.
- **Refusals carry the fix.** A 404 or `object_not_found` tells the agent the page must be shared with the integration through its Connections menu. The token is sent only to `api.notion.com`, never follows a redirect, and is scrubbed from anything Notion sends back.
- **The stock image carries it** as a seventeenth voice, `notion`, taking `token` in its options and falling back to `NOTION_TOKEN`.

**The stock server image carries every voice.** It could build four, `github`, `slack`, `email` and `web`, so a product configuring agents through `TUTTI_VOICES` could offer a quarter of what the framework ships. `src/voice-registry.ts` now holds all fifteen, and a test compares it with `voices/` so a new voice cannot be left out of the image by accident.

- **`only` works on a voice that builds its tools in `setup()`.** `mcp` discovers its server's tools and `sandbox` builds its own per session, so both have none at construction, and `narrowVoice()` refused every name. The allowlist is now applied after each `setup()`, and an unknown name fails that run rather than the start, because nothing can be checked sooner.
- **The image ships Chromium, bash and python3.** Playwright's own browser is built for glibc and does not start on Alpine, so the image installs Alpine's and names it in `TUTTI_CHROMIUM_PATH`. `PlaywrightVoice` takes an `executablePath` constructor option for it, kept out of `PlaywrightVoiceConfigSchema` on purpose: a stored document able to name the browser binary could name any binary. `sandbox` runs bash and Python, which Alpine did not have.
- **`/app` is owned by root and the agent works in `/work`.** The server ran as `tutti` over files `tutti` owned, so a `filesystem` or `sandbox` tool could rewrite the server it runs in. Everything under `/app` is now read-only to that user, and the process starts in `/work`, which it owns, so a relative path lands there. `CMD` names the start script by absolute path.
- **A voice that runs code can read the credentials beside it.** `sandbox` passes its environment to the code it runs, and an `mcp` server is a command the image executes, so either can read `TUTTI_VOICES` and the model key. The server README says so and says what to do about it: give those voices to an agent holding no other credential.

The image grows from 402 MB to 1.21 GB, most of it Chromium and the libraries it pulls in, and every agent's container pays for it whether or not it holds `playwright`.

**`ClaudeCodeProvider`: run your own agents on your Claude subscription.** Every provider billed per token through an API key, so trying agents out locally cost money on every turn even for someone already paying for Claude Pro or Max. The new provider answers through the locally installed Claude Code CLI, `claude -p`, using whatever login that CLI holds.

- **Tutti never touches the credential.** The CLI signs itself in, interactively or from `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`). If `ANTHROPIC_API_KEY` is set, Claude Code bills the API instead, and the provider warns at construction.
- **The CLI runs as a plain model.** Its built-in tools, MCP servers, hooks, plugins and `CLAUDE.md` are all off (`--tools "" --safe-mode --strict-mcp-config --no-session-persistence`), and it runs from the temp directory. Tutti's own tools travel through `--json-schema` structured output: the model either answers or lists tool calls, the tool names constrained to an enum of the ones offered, and Tutti's runner executes them as for any other provider. Tool call ids are minted by the provider, never taken from the model.
- **Each turn is one stateless process** carrying the whole conversation as JSON on stdin (not argv, which a long conversation outgrows). `max_tokens`, `temperature` and `stop_sequences` are ignored, and `stream()` yields the reply once complete.
- **Errors are typed:** 401 or 403 is `AuthenticationError`, 429 or a reached usage limit is `RateLimitError`, and a missing CLI, a timeout or anything else is `ProviderError`, with any output redacted before it reaches the message.
- **The server image selects it with `TUTTI_PROVIDER=claude-code`.** The choice moved out of `start.ts` into `src/start-provider.ts` so it can be tested. The stock image is unchanged; `--build-arg CLAUDE_CODE_VERSION=<version>` adds the pinned CLI, with the system ripgrep Alpine needs.

It is meant for your own agents on your own machine. Anthropic's terms do not permit serving other people through a personal subscription, which the providers guide says plainly.

**The stock server image pauses gated tool calls for a person, and `/run/stream` says so.** Three things stopped a product using the framework's approval gate through the Docker image. `start.ts` built its runtime with no `InterruptStore`, so any tool marked `destructive: true` (GitHub's `create_pull_request`, for one) threw "no InterruptStore is configured" when called, and the approve and deny routes answered 503. There was no variable for `requireApproval`. And `POST /run/stream` dropped `interrupt:requested`, so the caller never learned the run was waiting, while the silence of a paused run let undici's `fetch` abort the body after 300 seconds.

- **The image's runtime always carries a `MemoryInterruptStore`.** A gated call now pauses until `POST /interrupts/:id/approve` or `/deny`. Pending approvals live in memory and do not survive a restart.
- **`TUTTI_REQUIRE_APPROVAL` sets the agent's `requireApproval`.** Unset, empty or `destructive` keeps the framework default (destructive tools only); `none` gates nothing; `all` gates everything; anything else is a comma-separated list of tool names or globs, which gates those as well as the destructive ones. An item outside `[A-Za-z0-9_*.-]+` stops the start (`*` is the only wildcard, so `?` is refused), quoting only that item. The started log line reports the policy.
- **`/run/stream` sends `approval_requested`** with `interrupt_id`, `session_id`, `tool_name` and `tool_args`, and keeps the stream open. Approval resumes the run on the same stream; denial ends it with an `error` frame carrying the reason.
- **`/run/stream` writes a `: heartbeat` SSE comment every 15 seconds** while it is open, so a wait for a person is not cut by a client or proxy idle timeout. `ServerConfig.stream_heartbeat_ms` changes the interval, `0` turns it off, and `DEFAULT_STREAM_HEARTBEAT_MS` is exported.

The agent and runtime construction moved out of `start.ts` into `src/start-runtime.ts` so it can be tested without starting a process.

**The stock server image can give its agent voices.** `packages/server/src/start.ts` built a one-agent runtime from environment variables and hard-coded `voices: []`, so the Docker image could hold a conversation and do nothing else. Anything wanting tools had to mount a score file, which is code.

It now reads five more variables. `TUTTI_VOICES` is a JSON array of `{ voice, options, only? }`; `TUTTI_PERMISSIONS` grants the agent's permissions; `TUTTI_MAX_TURNS`, `TUTTI_MAX_TOOL_CALLS` and `TUTTI_MAX_COST_USD` set its limits. The image carries four voices, `github`, `slack`, `email` and `web`, chosen because each answers a call and returns rather than holding a listener open.

- **A voice key is looked up in a fixed table** (`src/voice-registry.ts`) and never used to build an import specifier. An unknown key is refused, listing what the image carries.
- **Options are validated by the voice's own config schema** from the manifest work below, so an unknown or misspelt option stops the start rather than producing a voice with no credential.
- **`only` narrows a voice to the named tools**, and a name the voice does not have is refused. A typo in an allowlist is a grant nobody meant.
- **`PermissionGuard.check()` runs at start** as well as on every run, so a voice needing `network` on an agent without it fails the container before it listens instead of failing the first message.
- **No refusal quotes a value.** `TUTTI_VOICES` carries credentials, so a JSON syntax error is reported without Node's snippet and every schema problem by path and code only.

The four voices are optional peer dependencies of `@tuttiai/server`, loaded with a dynamic `import()`, so a library user installs none of them. `zod` becomes a direct dependency of the server, at the version the rest of the repo pins. The root `Dockerfile` now builds and ships the four. `docker inspect` shows `TUTTI_VOICES` in full, credentials included, which the server README states rather than leaves to be found.

**A config schema on every voice, and a generated manifest describing all fifteen.** Until now no voice declared its configuration at runtime. `GitHubVoiceOptions` was a bare TypeScript interface, so a caller passing `{ tokenn: "..." }` got a voice with no credentials and no error, and anything outside this repo wanting to know what a voice accepts had to read its source.

Each voice now exports a `*VoiceConfigSchema` from its index: `GitHubVoiceConfigSchema`, `RagVoiceConfigSchema`, and so on for all fifteen. Every schema is `.strict()`, so an unknown key is refused rather than ignored, and every field carries `.describe()`.

**The schemas cover the serialisable configuration only.** Test seams and callbacks — `clientFactory`, `poolFactory`, `fetchFn`, `_imapFactory`, and the `llm` argument to `RagVoice` — are deliberately absent. They are functions, and a stored configuration document that could name a function would need that function to be evaluated. Passing one to a schema is now an error that names the field.

`npm run voice-manifest` writes `voice-manifest.json` at the repo root: for each voice its package, version, description, `required_permissions` and its configuration as JSON Schema. `npm run voice-manifest:check` exits non-zero when the file is stale. The manifest exists so a consumer that is not this runtime can enumerate the voices and validate an `options` object without importing fifteen packages or hand-copying their fields.

**The manifest states where it is lossy rather than hiding it.** JSON Schema cannot express a zod `.refine()`. A schema carrying one is emitted with `lossy: true` and the rule written out in `unexpressed_rules`. Today that is `twitter`, whose four OAuth 1.0a fields must be supplied together or not at all. The generator refuses to run if a schema gains a refinement whose rule is not stated, and equally if a stated rule no longer has a refinement behind it. A consumer validating only against this file will accept documents the runtime rejects, so it is a fast first pass and never the last one.

No behaviour changes. No voice reads its schema yet, no constructor validates, and nothing is removed: the existing options interfaces are untouched and every voice accepts exactly what it accepted before.

**A guide to writing a session, interrupt or checkpoint store** (docs). `docs/src/content/docs/guides/custom-stores.mdx` gives the `SessionStore` (with its optional `load`), `InterruptStore` and `CheckpointStore` contracts with their exact signatures, the built-in memory, file, Postgres and Redis stores, a minimal custom session store and a checklist of the behaviours every store must keep. It is linked from the Guides sidebar and from Memory & Sessions (docs only, no behaviour change).

### Security

**`undici` goes from 6.28.1 to 6.29.1 under the Discord voice.** `discord.js` 14.27.0 in `@tuttiai/discord` pulls in `undici`, and 6.28.1 carried three high advisories ([GHSA-xjj6-f33q-929c](https://github.com/advisories/GHSA-xjj6-f33q-929c), [GHSA-2m5v-pch6-74hx](https://github.com/advisories/GHSA-2m5v-pch6-74hx), [GHSA-qrxm-fqhp-jwvm](https://github.com/advisories/GHSA-qrxm-fqhp-jwvm)) and two moderate ones ([GHSA-4qv8-2p9j-2685](https://github.com/advisories/GHSA-4qv8-2p9j-2685), [GHSA-9fm3-97px-rjf6](https://github.com/advisories/GHSA-9fm3-97px-rjf6)). `discord.js` already asks for `^6.27.0`, so only the lockfile moves, and a fresh install of `@tuttiai/discord` already resolves the patched version. No public API changes.

**Transitive runtime dependencies patched within their current majors.** Every parent's range already allowed the fix, so only the lockfile moves:

- `proxy-addr` 2.0.7 to 2.0.8 (critical, [GHSA-jqcg-44mw-7w3h](https://github.com/advisories/GHSA-jqcg-44mw-7w3h)) and `body-parser` 2.3.0 to 2.4.0 (high, [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828)), both under `express` 5 in `@tuttiai/cli`. `body-parser` brings `qs` 6.16.1 and `iconv-lite` 0.7.3 with it.
- `follow-redirects` 1.16.0 to 1.16.2 (high, [GHSA-q3jh-wrc6-jgq8](https://github.com/advisories/GHSA-q3jh-wrc6-jgq8), [GHSA-8r9p-f939-6h3c](https://github.com/advisories/GHSA-8r9p-f939-6h3c)), under `axios` in `@slack/web-api` in `@tuttiai/slack`.
- `systeminformation` 5.33.8 to 5.33.19 (high, [GHSA-3f7j-7jwc-fxfj](https://github.com/advisories/GHSA-3f7j-7jwc-fxfj); moderate, [GHSA-7648-jmwf-vw7j](https://github.com/advisories/GHSA-7648-jmwf-vw7j); low, [GHSA-4vjg-vx72-qq4g](https://github.com/advisories/GHSA-4vjg-vx72-qq4g)), under `@opentelemetry/auto-instrumentations-node` in `@tuttiai/core`.

No public API changes.

**`@modelcontextprotocol/sdk` goes from 1.29.0 to 1.32.2 in `@tuttiai/mcp`.** 1.29.0 carried four high advisories ([GHSA-6qxp-vccf-f47h](https://github.com/advisories/GHSA-6qxp-vccf-f47h), [GHSA-22jm-h49p-29qw](https://github.com/advisories/GHSA-22jm-h49p-29qw), [GHSA-46jr-4wx8-v453](https://github.com/advisories/GHSA-46jr-4wx8-v453), [GHSA-f897-62hf-6gxq](https://github.com/advisories/GHSA-f897-62hf-6gxq)) and two moderate ones ([GHSA-6prh-2h8m-c8cw](https://github.com/advisories/GHSA-6prh-2h8m-c8cw), [GHSA-rvq5-wwqv-78pq](https://github.com/advisories/GHSA-rvq5-wwqv-78pq)). The pin stays exact and inside major 1. The voice uses only the SDK's `Client` and `StdioClientTransport`, and neither appears in its exported types. No public API changes.

**`vite` and `source-map-js` patched, development tooling only.** `vite` goes from 7.3.6 to 7.3.7 under `vitest`, and from 6.4.3 to 6.4.5 in `@tuttiai/studio`, whose range now starts at `^6.4.5`. That clears [GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm) (high) and [GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv), [GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw), [GHSA-rq7h-c2jc-7f22](https://github.com/advisories/GHSA-rq7h-c2jc-7f22) and [GHSA-9jrq-w75r-8gcw](https://github.com/advisories/GHSA-9jrq-w75r-8gcw) (moderate and low). `source-map-js` goes from 1.2.1 to 1.2.2 (high, [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q)) under `tsup`'s `postcss` and `@vitest/coverage-v8`. Neither package is a runtime dependency of any published package; `vite` only builds Studio's static bundle. No public API changes.

**`sandbox` no longer hands the agent's environment to the code it runs.** Every snippet and package install started with the whole of the server's `process.env`, which in the stock image holds the model credential (`CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`) and every voice's token inside `TUTTI_VOICES`. One `echo` was enough to print them into the conversation. A child process now inherits only an allowlist: `PATH`, `HOME`, user, shell, locale, `TZ`, `TMPDIR`, `TERM`, the proxy variables and the CA bundle variables. The voice's `env` option is unchanged and still wins over anything inherited.

- **This is not isolation.** Sandboxed code runs as the same user as the server, so it can still read the server's credentials from `/proc/1/environ`. What changed is that a snippet no longer receives them unasked, and so cannot print them by accident. Give `shell` only to an agent whose container holds nothing worth taking; tutti-app's deploy check already refuses it beside a connection.
- **Behaviour change.** A snippet that relied on reading some other variable from the agent's environment now has to be given it through the voice's `env` option.
- **`NODE_ENV` is no longer inherited.** The server image sets it to `production`, so `npm ci` in the sandbox skipped devDependencies and no TypeScript project could be built or tested there.

**High npm advisories cleared again.** `npm audit --audit-level=high` had been red on `main` since 30 September, failing CI's `security` job on every push and pull request, after advisories landed against packages already pinned here. `fastify` goes from 5.8.5 to 5.12.5 in `@tuttiai/server` and `@tuttiai/whatsapp` (schema validation bypass, `X-Forwarded-*` spoofing, a not-found handler authentication bypass, among seven). `@tuttiai/email` moves `mailparser` from 3.9.23 to 3.9.28 and `nodemailer` from 10.0.1 to 10.0.10 (cross-tenant SMTP credential disclosure through a shared DNS cache, and several parser denial-of-service bugs). `@grpc/grpc-js`, `brace-expansion`, `fast-uri` and `ip-address` move within their existing ranges in the lockfile. Each pin is the oldest release that clears its advisories rather than the newest, so nothing published in the last few days comes in. Four moderate findings and one low remain: `vitest` and `turbo` need releases from this week or a major bump, and `esbuild` affects only the Windows dev server.

**The RAG voice no longer ingests the process's own state.** `ingest_document` read any local path it was given, so an agent could ingest `/proc/self/environ`, which holds every credential the process started with. The text was then sent to the embeddings provider and returned by `search_knowledge`. The voice declares only `network`, so nothing in the permission model stopped it. `loadFromFile()` now refuses a path in `/proc`, `/sys` or `/dev`, and checks again after following symlinks, so a link into one is refused too. Every other readable file still ingests as before.

### Fixed

**`execute_code` keeps the end of long output, not just the start.** The sandbox voice cut stdout and stderr to their first 10 KB each, so a build or test run that printed more lost exactly what the agent needed: the error, the stack trace and the test summary all come last, and the agent re-ran the command piped through `tail` to see them. `truncateOutput` now keeps about the first 30% and the last 70% of the 10 KB budget, each cut moved to a nearby line break and never inside a UTF-8 character, with a `[… N characters left out …]` line where the middle was. The tool's closing note now reads "(output over 10 KB: its start and end are kept, the middle is left out)". `truncateOutput`'s signature is unchanged; `HEAD_FRACTION` is exported from its module.

**`PostgresSessionStore.get()` always returned `undefined`**, so a Postgres-backed runtime could never continue a session: every run given a `session_id` threw "Session not found". It now keeps a bounded write-through cache of the sessions it created, updated or loaded, and implements `load` by reading the table. The table is unchanged.

**`get_pull_request` lists reviews instead of miscounting them.** Its `Reviews:` figure was GitHub's `review_comments`, the count of inline review comments, so a review with only a body counted as none, and a QA agent stopped a run to ask the owner whether a review it could not see had been posted. It now lists every review with its state, author, commit and submission time, names the old figure "Inline review comments", and shows the head commit.

**A run stops when its caller goes away.** `POST /run/stream` stopped writing when the client disconnected but left `runtime.run()` going to the end, tools included. tutti-app's control plane gave up on a reply and aborted its fetch, and the agent carried on for another minute and asked for two more destructive approvals (`commit_files`, `create_pull_request`) that nobody was listening for. Nothing in the runner could be cancelled.

- **`AgentRunOptions.signal`** takes an `AbortSignal`. Once it aborts, the runner makes no further model call and runs no further tool: it checks before every turn and before every tool call, including the moment after an approval is granted. A pending approval wait ends at once, and its interrupt is resolved as denied with the reason `run aborted`, so a reviewer is not left a request nothing would act on. The run rejects with the new **`RunAbortedError`** (`code: "RUN_ABORTED"`, `reason`), and the session is not updated with the abandoned turns.
- **The provider is told too**, through the new optional `ChatRequest.signal`, added only to the request the provider receives, so hooks and `llm:request` events never carry it. `ClaudeCodeProvider` kills its `claude -p` process, and never starts one for a signal already aborted; `AnthropicProvider` and `OpenAIProvider` pass it to the SDK, which cancels the HTTP request. A call cancelled this way is never retried. The runner stops waiting on any provider the moment the signal aborts, so one that ignores the signal (Gemini, OpenRouter, a custom provider) still cannot hold the run open.
- **`POST /run/stream` and `POST /run` abort their run when the client disconnects**, and `POST /run` also when it answers `504`, which used to leave the run going behind the timeout. A graph run behind `POST /run` is not cancellable yet and carries on as before.

A tool already executing when the signal aborts is not interrupted: `ToolContext` carries no signal, so the guarantee is that nothing new starts. The `request_human_input` tool's wait is not tied to the signal either and ends on its own timeout.

**The sandbox no longer hands an agent an empty directory on every reply.** Its working directory was `/tmp/tutti-sandbox/{session_id}/`, and a caller that gives each reply a session of its own, as a team's run does, started every reply in a new one. A coding agent's files from one reply sat beside the next reply's directory, intact and unreachable, and the agent reported its work as lost: one tutti-app container held 215 such directories, one per reply. A run can now name its conversation:

- **`POST /run` and `POST /run/stream` take an optional `conversation_id`**, 1 to 128 characters of `A-Z a-z 0-9 _ -`, since a voice may build a path from it. Anything else is refused with `400`.
- **It reaches every voice's `setup()`** as the new optional `VoiceContext.conversation_id`, through `AgentRunOptions.conversation_id`. The runtime treats it as opaque.
- **The sandbox keys its directory by it**, and by `session_id` when it is absent, so every run of one conversation shares one directory and two conversations stay apart.

A request without the field behaves exactly as before. An older server drops the field rather than refusing it, as Fastify strips properties a body schema does not list, so a caller can send it before every server is upgraded. The directory still lives in the container's `/tmp`, so a container that is replaced starts with none.

**`main` passes CI again.** The server test that builds every voice timed out on each run since the image started carrying all fifteen: importing them all takes under a second locally but just past vitest's 5 s default on a cold CI runner with coverage on. That one test now has a 30 s ceiling. It opens no connection, so the longer limit hides nothing that could reach the network.

**Tool schemas Anthropic accepts.** `z.number().positive()` was sent as draft-04's `{ minimum: 0, exclusiveMinimum: true }`, and Anthropic, which validates against JSON Schema draft 2020-12, refused every request from an agent holding such a tool: the `web` voice's `fetch_url` made every agent with that voice unusable. Exclusive bounds are now written as numbers (`{ exclusiveMinimum: 0 }`); the `openApi3` target the Gemini provider relies on stays. One converter, `src/tool-schema.ts`, serves the agent runner and the skills executor.

**An agent stopped at a limit gives its answer.** Reaching `max_tool_calls` or `max_turns` ended the run right after a tool call, so its output was empty however much it had done. The runner now makes one more call asking it to answer from what it has and to say what it could not check (`src/final-answer.ts`), counted in the run's usage. A run that answered within its limits is unchanged.

**`POST /run/stream` delivers its frames over a real socket.** Every streamed run answered `200` with an empty body, success and failure alike. The route took the request's `close` event as the client leaving, and Node emits that as soon as the request body has been read, so the stream was ended before its first frame. Every stream test used `app.inject`, which never emits it, so all of them passed.

- `/run/stream`, `/traces/stream` and `/interrupts/stream` now listen for the response's `close`, and `/run/stream` treats a response that closed after finishing as a normal end rather than a departure.
- `/studio/events` listened on both; the request half is gone.
- `tests/stream-socket.test.ts` drives `/run/stream` through a loopback listener with `fetch`. It fails on the old route and passes on this one.

**The root `Dockerfile` builds again.** `docker build .` failed at the turbo step with `src/index.ts(97,8): error TS2307: Cannot find module '@tuttiai/telemetry'`. `@tuttiai/core` gained a dependency on the workspace package `@tuttiai/telemetry`, and the Dockerfile lists the workspace packages it copies by hand, so nothing told it.

Three packages were missing, each for a different reason:

- `@tuttiai/telemetry` is a runtime dependency of core. It is now copied, built and shipped in the image.
- `@tuttiai/realtime` is a peer of server, and `packages/server/src/routes/realtime.ts` imports it statically, so `dist/start.js` cannot load without it even when `realtime` is off. It is now copied, built and shipped too.
- `@tuttiai/skills` is imported by core with `import type` only, but core's declaration build still has to resolve those types. It is built in the builder stage and deliberately left out of the runtime image.

**The healthcheck also never passed.** It probed `http://localhost:3847`, which Alpine resolves to `::1`, while the server binds `0.0.0.0`. Every check was refused and the container went `unhealthy` after its retries. It now probes `127.0.0.1`.

A `docker` job in CI now builds the image on every pull request, so the next workspace dependency the Dockerfile does not know about fails there rather than on someone's machine.

**Streamed runs no longer leak into each other.** `POST /run/stream` subscribed to the runtime's event bus with `onAny` and forwarded every event it saw. The bus is shared by every request on the server, so two concurrent streamed runs each received the other's `content_delta`, `tool_call`, `tool_result`, `turn_start` and `turn_end` frames: one user's tokens and tool output in another user's response. `POST /run` had the same flaw in the `partial_output` it returns with a 504.

Filtering by session was not enough on its own. `token:stream`, `tool:start` and `tool:end` carry no `session_id`, and a request that does not supply one only learns its session from the result, after the run has ended. Creating the session in the route first is not an option either, because `PostgresSessionStore.get()` always returns `undefined`, so a pre-created id would fail the run with "Session not found".

Both routes now run the agent inside an `AsyncLocalStorage` scope, and their subscriber drops any event not emitted from within it. `EventBus.emit` calls handlers synchronously, so the handler always sees the async context of the run that emitted. This also scopes graph runs on `POST /run`, whose nodes each open a session of their own. `runtime.run`'s signature and the SSE frame shapes are unchanged. Proven by tests that run two interleaved requests on one server and assert that neither sees a single frame of the other's, plus one for a run started outside any request.

**`token:stream` carries `session_id`.** It was the only per-run event on the hot path with no session, so any subscriber serving concurrent runs, not only the server, could not attribute tokens. Additive for consumers of the event.

### Changed

**`printEvalTable` writes through `process.stdout.write` instead of `console.log`** (`@tuttiai/core`). The table is now built in one string and written to `process.stdout` in a single call. The output is unchanged byte for byte. Code that captured it by patching `console.log` must capture `process.stdout` instead. `printEvalTable`, `evalToJSON` and `evalToMarkdown` now have TSDoc. No export or signature changes.

## v0.26.3 - clear every high advisory, ship rag and github (2026-09-07)

Released as `@tuttiai/core` 0.23.3, `telemetry` 0.4.2, `discord` 0.1.2, `email` 0.1.1, `rag` 0.1.1 and `github` 0.2.0. This section was added with v0.27.0: the release itself wrote only the package changelogs.

### Security

`npm audit --audit-level=high` exits 0 again, from 58 advisories (22 high, 2 critical). OpenTelemetry moves to 0.222.0 / 0.80.0 in core and telemetry, clearing the propagator-jaeger, grpc-js and protobufjs chain that reached every package peer-depending on core; the exporter configuration is unchanged. Alongside it: discord.js 14.27.0 (undici header injection), nodemailer 10.0.1 (CRLF injection in `List-*` header comments), mailparser 3.9.23 (linkify-it quadratic scan), imapflow 1.7.8, and vitest 3.2.7 for both criticals.

### Added

**`create_pull_request` on the GitHub voice.** `@tuttiai/github` shipped ten tools, all of them reads plus `create_issue` and `comment_on_issue`. An agent could describe work it had done but could not submit it, so any workflow that ends in a pull request had to drop out of the voice and shell out to `gh`.

`create_pull_request` opens a PR from an existing branch: `owner`, `repo`, `title`, `head`, `base`, and optional `body`, `draft` and `maintainer_can_modify`. It does not create the branch and does not push commits: `head` must already exist with at least one commit not on `base`, or GitHub answers 422 and the tool returns the message with a fix hint rather than throwing.

Marked `destructive: true`, in line with every other tool in the catalogue that creates outward-facing state (`post_message`, `send_email`, `create_product`), so [ADR-0010](https://github.com/tuttiai/knowledge) gates it behind human approval by default. Operators who want unattended PR creation opt out with `requireApproval: false` on the agent.

**There is no merge tool, and this is deliberate.** Merging is the one step in the review loop that should stay with a person.

The voice now exposes 11 tools. No public-API change: `GitHubVoice` and its options are unchanged, and the new tool factory is internal.

### Fixed

**`allow_private` is now settable on the local embeddings provider.** `LocalEmbeddingProvider` has always accepted `allow_private` in its constructor, and `voices/rag/README.md` has always documented it, but the flag was not a field on `LocalEmbeddingConfig` and `createEmbeddingProvider` forwards the config as typed. No caller going through `RagConfig` could set it.

Since `assertSafeUrl` refuses `localhost`, `127.0.0.1`, `::1` and every private IPv4 range, that made `provider: "local"` unusable for its only purpose: an Ollama-compatible server on the machine. Documented behaviour that the type system made unreachable.

`allow_private?: boolean` is now declared on `LocalEmbeddingConfig`, so it flows through `RagConfig` to the provider, and the constructor's `LocalEmbeddingConfig & { allow_private?: boolean }` intersection is gone.

**The opt-out is also narrower than it was.** Previously setting it skipped `assertSafeUrl` entirely, so a `file:` URL would have been accepted. `assertSafeUrl` now takes `{ allow_private }` and always validates the scheme, relaxing only the loopback / private-range / link-local host checks. The flag now means what its name says. [ADR-0019](https://github.com/tuttiai/knowledge) records why the opt-out relaxes the whole host policy rather than loopback alone.

The default is unchanged and still refuses loopback, proven by tests at both the class and the `createEmbeddingProvider` level.

## v0.26.2 — Fix CI build cycle in scheduled-delivery dispatcher. (2026-05-18)

### Fixed

CI (`turbo run build typecheck`) failed on `chore(release): v0.26.1` ([run 26003875482](https://github.com/tuttiai/tutti/actions/runs/26003875482)) — and had been failing on every commit since v0.26.0 — with `TS2307: Cannot find module '@tuttiai/slack' …` against five voice packages (`@tuttiai/slack`, `@tuttiai/discord`, `@tuttiai/telegram`, `@tuttiai/email`, `@tuttiai/whatsapp`).

The scheduled-delivery dispatcher in [packages/core/src/scheduler/dispatch.ts](packages/core/src/scheduler/dispatch.ts) typed each voice's module shape with `typeof import("@tuttiai/<voice>")`. On a cold checkout (CI, fresh clone) the voice `.d.ts` files don't exist until their `build` task runs — but core didn't declare the voices as workspace dependencies, so turbo had no reason to build voices before typechecking core. Adding voices as devDeps would resolve the types but each voice already imports `SecretsManager` from `@tuttiai/core`, so the reverse edge closes a turbo build cycle (the same cycle [`0803dfe`](https://github.com/tuttiai/tutti/commit/0803dfe) broke for skills).

Fix: replace the five `typeof import(...)` annotations with file-local structural interfaces (`SlackVoice` / `SlackWrapper`, `DiscordVoice` / `DiscordWrapper`, `TelegramVoice` / `TelegramWrapper`, `EmailVoice` / `EmailWrapper`, `WhatsAppVoice` / `WhatsAppWrapper`) describing only the surface dispatch actually calls. Runtime is unchanged — still a dynamic `import(spec)` against the real voice module — and the existing `engine-delivery` integration tests still catch drift if a voice's wrapper shape ever diverges. No public-API change; no migration required.

### Dependency bumps

- **@tuttiai/core 0.23.1 → 0.23.2** (patch) — `dispatch.ts` source change only; no dependency changes.

## v0.26.1 — Security patch: clear OpenTelemetry / protobufjs advisories. (2026-05-17)

### Security

Clears all five GitHub Security Advisories acknowledged in `SECURITY-NOTES-v0.26.0.md` (four high, one moderate) plus a `devalue` DoS advisory surfaced in the docs site after v0.26.0 shipped — 14 open Dependabot alerts in total. `npm audit --audit-level=high` is clean across the root workspace and `docs/`.

| Package | Range | Severity | Advisory |
|---|---|---|---|
| `@opentelemetry/auto-instrumentations-node` | `<0.75.0` | high | [GHSA-q7rr-3cgh-j5r3](https://github.com/advisories/GHSA-q7rr-3cgh-j5r3) — Prometheus exporter process crash via malformed HTTP request |
| `@opentelemetry/sdk-node` | `<0.217.0` | high | transitive (Prometheus exporter crash) |
| `@opentelemetry/exporter-prometheus` | `<0.217.0` | high | transitive (Prometheus exporter crash) |
| `protobufjs` | `<=7.5.5` | high / moderate | [GHSA-66ff-xgx4-vchm](https://github.com/advisories/GHSA-66ff-xgx4-vchm), [GHSA-2pr8-phx7-x9h3](https://github.com/advisories/GHSA-2pr8-phx7-x9h3), [GHSA-fx83-v9x8-x52w](https://github.com/advisories/GHSA-fx83-v9x8-x52w), [GHSA-75px-5xx7-5xc7](https://github.com/advisories/GHSA-75px-5xx7-5xc7), [GHSA-685m-2w69-288q](https://github.com/advisories/GHSA-685m-2w69-288q), [GHSA-jvwf-75h9-cwgg](https://github.com/advisories/GHSA-jvwf-75h9-cwgg), [GHSA-2qrj-frcc-jp5g](https://github.com/advisories/GHSA-2qrj-frcc-jp5g) — code injection, DoS, prototype pollution |
| `@protobufjs/utf8` | `<=1.1.0` | moderate | [GHSA-q6x5-8v7m-xcrf](https://github.com/advisories/GHSA-q6x5-8v7m-xcrf) — overlong UTF-8 decoding |
| `devalue` | `>=5.6.3,<=5.8.0` | high | [GHSA-77vg-94rm-hx3p](https://github.com/advisories/GHSA-77vg-94rm-hx3p) — Svelte devalue DoS via sparse array deserialization (transitive in Astro under `docs/`) |

### Dependency bumps

- **@tuttiai/core 0.23.0 → 0.23.1** (patch)
  - `@opentelemetry/sdk-node` `^0.214.0` → `^0.218.0`
  - `@opentelemetry/auto-instrumentations-node` `^0.72.0` → `^0.76.0`
  - `@opentelemetry/exporter-trace-otlp-http` `^0.214.0` → `^0.218.0`
- **@tuttiai/telemetry 0.4.0 → 0.4.1** (patch)
  - `@opentelemetry/otlp-transformer` `^0.214.0` → `^0.218.0` (keeps the OpenTelemetry contrib set on a single coherent version after the core SDK upgrade)
- **docs/** lockfile-only — lifts `astro` → `devalue@5.8.1` via `npm audit fix`. No version bump.

### Compatibility

`SECURITY-NOTES-v0.26.0.md` forecast the OpenTelemetry SDK 0.214 → 0.218 upgrade as a breaking change to exporter-configuration shape. In practice, `packages/core/src/telemetry-setup.ts`'s use of `NodeSDK`, `getNodeAutoInstrumentations`, and `OTLPTraceExporter` continues to compile and pass the existing telemetry tests against 0.218.0 / 0.76.0 unchanged. No tutti public-API change; no migration required.

### Removed

`SECURITY-NOTES-v0.26.0.md` — the advisories it tracked are now cleared. As stated in that file: "This document will be deleted when v0.26.1 ships clean."

## v0.26.0 — Self-improving skills, serverless runtime, scheduled delivery. (2026-05-17)

### New

#### Self-improving skills

- **@tuttiai/skills** — new package (0.1.0). Storage and operator-review primitives for agent-callable skills synthesised from observed trajectories. Ships the `SkillStore` interface and `InMemorySkillStore` reference: trajectory recording (`recordTrajectory` / `listTrajectories`), candidate proposals (`proposeCandidate` / `listCandidates`), and operator review (`approveCandidate` / `rejectCandidate` / `listSkills`). On approval the candidate is removed from the candidate list and re-emerges as a `Skill` with the same id; rejected candidates are kept for audit with `status: "rejected"`. Optionally accepts a structural `SkillEventBus` and emits `skill:candidate_proposed`, `skill:approved`, `skill:rejected`. `SkillSignature` keeps input/output as Zod refs — JSON Schema export is a follow-up when a persistent backend lands.
- **@tuttiai/core** — closes the trajectory → proposal → review → invocation loop. `TrajectoryObserver` records every successful run's `(tool, input_hash, succeeded, duration_ms)` tuples and forwards eligible trajectories to the proposer. `SkillProposer` asks the score's LLM to synthesise a `SkillCandidate` from a trajectory window, deduplicates against prior candidates, and persists. `SkillExecutor` projects approved skills into callable `Tool`s so the agent invokes them like a voice tool; permissions for a skill are the union of constituent tools' permissions, checked at run start. `TuttiRuntime` constructs both helpers when `score.skills.enabled` is true and a `skillStore` is supplied — runtime cost is zero when off. `AgentRunner` gains a per-run trajectory audit and emits `skill:invoked` and the run-end `skill:trajectory_observed` event. New public exports: `TrajectoryObserver`, `SkillProposer`, `SkillExecutor`, `hashToolInput`, and the matching option types.
- **@tuttiai/types** — `SkillsConfig` added to `ScoreConfig` (`enabled`, `auto_propose_threshold`). Five new event variants: `skill:candidate_proposed`, `skill:approved`, `skill:rejected`, `skill:invoked`, `skill:trajectory_observed`. No behaviour change for existing event subscribers.
- **@tuttiai/cli** — new `tutti-ai skills` command group: `list` (approved skills, newest first), `proposed` (pending candidates), `review [candidate-id]` (interactive walk-through, prompts for approve / edit-then-approve / reject / skip via enquirer), and `reject <candidate-id> --reason "..."` (non-interactive). Constituent-tool resolution lives in the CLI: it loads the score, walks each agent's voices, computes the `is_destructive` and `required_permissions` unions, and passes both to `SkillStore.approveCandidate` via `ApproveCandidateOptions` — no public-interface change to `@tuttiai/skills`. Approval is blocked with an actionable error when a constituent tool no longer resolves; the message points at `skills reject` as the audit-trail-preserving fallback. Pure render functions live in `commands/skills-render.ts` (fully covered); the enquirer-driven REPL in `commands/skills.ts` is excluded from coverage as `commands/interrupts.ts` already is.
- **examples/self-improving-skills** — score with `skills.enabled: true` plus a README walkthrough of `tutti-ai skills review`.

```ts
skills: {
  enabled: true,
  auto_propose_threshold: 5,
}
```

#### Serverless runtime

- **@tuttiai/deploy / @tuttiai/types / @tuttiai/cli** — `DeployTarget` union extended to `"docker" | "cloudflare" | "railway" | "fly" | "modal" | "daytona"` (additive: existing targets unchanged). The Modal bundle (`generateModalBundle`) emits `modal_app.py`, a copy of the score at `tutti.score.ts`, `.env.modal.example`, and an executable `deploy.sh`. The generated `modal_app.py` runs the Tutti Node server inside `node:20-bookworm-slim` (Debian's apt `nodejs` is Node 18 and too old), installs `tutti-ai@latest` + `@tuttiai/cli@latest` (constant `CLI_VERSION` pinnable before `modal deploy`), declares each `manifest.secrets` entry as `modal.Secret.from_name("tutti-<lowercase>")`, surfaces `manifest.env` as the function's `env=` dict, and exposes via `@modal.web_server(port=3000, startup_timeout=120)`. `manifest.scale.memory` (`"512mb"` / `"2gb"`) is converted to the integer Modal expects on `memory=`, defaulting to 2048. The CLI's `deploy --target modal` is wired through `buildDeployPlan` (now accepts an optional `scoreContents` arg since Modal embeds the score); `deploy status / logs` dispatch to `modal app list` / `modal app logs <name>`; `deploy rollback` is reported as not applicable (Modal redeploys).
- **@tuttiai/deploy** — Daytona added as a target (`tutti-ai deploy --target daytona`). Generates a devcontainer bundle (`.devcontainer/devcontainer.json`, `.daytona/snapshots.yaml`, `.gitignore`, `daytona.sh`) for an always-warm agent dev environment. Forwards port 3000, pins `tutti-ai@latest`, runs `daytona create --no-ide` followed by `daytona ssh -- tutti-ai serve …`. The `.daytona/snapshots.yaml` field names (`idle_minutes_until_hibernate`, `auto_resume`) are not yet verified against the current Daytona schema — ships with a TODO banner; hibernation may need to move into `daytona sandbox create` flags in a follow-up.
- **@tuttiai/cli** — new `tutti-ai deploy verify-hibernate` subcommand. Checks a score against the serverless-hibernation contract (no long-lived in-memory stores, no background timers outside the scheduler) so a `--target modal` deploy doesn't silently lose state between invocations.
- **ci / examples/marketing-agent** — nightly + on-push Modal smoke test (`.github/workflows/modal-smoke.yml`). Generates the Modal bundle from the marketing-agent example, provisions the matching Modal secret with `--force`, runs `modal deploy modal_app.py`, resolves the `@modal.web_server` URL via `modal.Function.from_name("tutti-smoke", "serve").get_web_url()` (falls back to the legacy `.web_url`), polls `GET /health` for up to 240s — the blind 30s sleep in the original spec was a flake risk against `node:20-bookworm-slim` cold starts — and always runs `modal app stop tutti-smoke` so no app leaks into the next nightly window. Skips cleanly when `MODAL_TOKEN_ID` / `MODAL_TOKEN_SECRET` / `ANTHROPIC_API_KEY` are unset, so PRs from forks never fail this job. PRs touching `packages/deploy/src/targets/modal.ts` get auto-labelled `deploy-smoke` by `.github/workflows/deploy-smoke-label.yml` (uses `pull_request_target` for the write-scoped label token; intentionally does *not* check out the PR head — labelling only), which retriggers the smoke. `packages/deploy/README.md` documents the local setup, the three required repo secrets, and the CI flow.

#### Scheduled delivery

- **@tuttiai/types / @tuttiai/core** — `AgentScheduleConfig` gains optional `deliver` (slack / discord / telegram / email / whatsapp) and `deliver_format` (`text | markdown`). `ScheduleDeliveryTarget` exported as a discriminated union for downstream dispatch. After each successful `ScheduledAgentRunner` run, the engine dispatches the agent's text output to the configured `deliver` target via the new `scheduler/dispatch.ts` module (`deliverScheduleResult`). Per-platform paths: Slack `chat.postMessage`, Discord `channels.fetch(...).send(...)`, Telegram `sendMessage` (with `parse_mode: "MarkdownV2"` when `deliver_format === "markdown"`), email `EmailClientWrapper.send` (subject defaults to `<agent_name> run — <ISO date>` when `subject` is unset), WhatsApp `sendText` (markdown stripped before send because WhatsApp doesn't render it — emits a `logger.warn` so the loss is visible).
- **@tuttiai/core** — Voices stay optional peer deps — dynamic-imported at delivery time; a missing package throws a clear `Install @tuttiai/<platform> …` remediation error. Credentials are read from `SecretsManager` per the existing per-voice env-var convention (`SLACK_BOT_TOKEN`, `DISCORD_BOT_TOKEN`, `TELEGRAM_BOT_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `TUTTI_EMAIL_SMTP_*` / `TUTTI_EMAIL_FROM`) — `ScheduleDeliveryTarget` carries addressing only, no tokens. Each voice's shared `forToken` / `forKey` cache means a delivery reuses whichever wrapper the agent's matching voice already initialised. WhatsApp is the lone exception: its wrapper constructor allocates a Fastify webhook server, so the dispatcher only uses a cached wrapper and surfaces a precise "voice not active" error when one isn't present. Delivery failures are absorbed in `engine.executeRun` — never propagate up to crash the schedule timer — and surface as the `schedule:delivery_failed` event; success fires `schedule:delivered` with `chars` reporting the dispatched payload length. New public exports: `deliverScheduleResult`, `deliveryTargetSummary`, `stripMarkdown`, `DeliverOptions`.
- **examples/daily-standup-to-slack** and **examples/weekly-revenue-report-to-email** — two end-to-end examples demonstrating the slack and email delivery paths.

```ts
schedule: {
  cron: "0 9 * * 1-5",
  input: "Generate today's standup from the engineering channels.",
  deliver: { platform: "slack", channel: "#standup" },
  deliver_format: "markdown",
}
```

### Migration

Fully additive. No breaking changes. The `skills` block is opt-in; the `deliver` field on schedules is optional; new deploy targets sit alongside the existing four. Existing scores upgrade without edits.

### Known advisories

Five npm-audit advisories (4 high, 1 moderate) remain open in transitive dependencies of `@tuttiai/telemetry` (`@opentelemetry/sdk-node`, `@opentelemetry/exporter-prometheus`, `@opentelemetry/auto-instrumentations-node`, `protobufjs`, `@protobufjs/utf8`). They are not introduced by v0.26.0 — the OpenTelemetry chain was already in place. Clearing them requires a breaking-change upgrade of the OpenTelemetry SDK, scheduled for v0.26.1. See [SECURITY-NOTES-v0.26.0.md](SECURITY-NOTES-v0.26.0.md) for exposure analysis and mitigations.

## v0.25.0 — All channels. All memories. All models. (2026-05-10)

### Breaking
- **@tuttiai/types / @tuttiai/core** — `AgentConfig.semantic_memory` moved to `AgentConfig.memory.semantic`. Score files using the old top-level `semantic_memory` field must rename it. The `AgentMemoryConfig` shape itself is unchanged at its core (`enabled`, `max_memories`, `inject_system`); see "New" below for the additional fields.

### New
- **@tuttiai/core / @tuttiai/types** — dialectic user model (`AgentConfig.memory.user_model`). New `UserProfile` document — one rolling LLM-summarised profile per `user_id` (`summary`, `preferences`, `ongoing_projects`) — sits alongside the existing per-fact `user_memory` store rather than replacing it. Pluggable `UserModelStore` interface with `InMemoryUserModelStore` shipping in this release; the same factory pattern used for `UserMemoryStore` lets a Postgres-backed implementation land later behind the same surface. The new `UserModelConsolidator` runs an LLM consolidation pass every `every_n_turns` turns (default 20), reading recent entries from the agent's `UserMemoryStore` (NOT `SemanticMemoryStore`, which is agent-keyed) to produce a refreshed JSON profile. Output validated against `UserProfileWritableSchema`; parse failures or schema violations preserve the previous profile. Consolidation is fire-and-forget — failures are caught, logged, and never crash the run. Runtime injects the profile into the system prompt before the existing "What I remember about you:" block. New `user_model:consolidated` event for telemetry/sync. New `TuttiRuntime.setUserModelStore()` test seam mirrors `setUserMemoryStore`. Bootstrap-empty profiles do not inject (no dead weight on brand-new users) and are skipped by the consolidator (no LLM cost). Consolidation prompt explicitly forbids sensitive data (passwords, API keys, SSNs, payment-card numbers, government identifiers).
- **examples/user-model** — 25-turn end-to-end demonstration with a mock LLM provider. Shows the consolidator triggering at every-5-turn cadence, the profile evolving as the conversation progresses, and the final dump.
- **@tuttiai/core** — `OpenRouterProvider` for OpenAI-compatible access to 300+ models across providers (Anthropic, OpenAI, Google, Meta, Mistral, …) through one API key. Reuses the OpenAI SDK with a custom `baseURL` (default `https://openrouter.ai/api/v1`) plus optional `HTTP-Referer` / `X-Title` attribution headers, so streaming, tool calling and SSE parsing inherit the existing tested code paths. Cost is reported inline via OpenRouter's `usage: { include: true }` extension and surfaced on `ChatResponse.usage.cost_usd` and `StreamChunk.usage.cost_usd` — no second `/generation` round trip. Adds `route?: "fallback"` and `models?: string[]` for OpenRouter's cross-provider failover. API key resolves via `SecretsManager.optional("OPENROUTER_API_KEY")`. 401 → `AuthenticationError`, 429 → `RateLimitError` (with `Retry-After` parsing), other HTTP errors → `ProviderError` with `status` preserved on the error context. Per-provider unit tests landed for all four providers (anthropic / openai / gemini / openrouter) with the SDK mocked at module boundary; this also closes the prior gap where `src/providers/**` had zero unit coverage and was hidden behind the vitest coverage exclude.
- **@tuttiai/core** — agent-curated semantic memory. `remember` / `recall` / `forget` are exposed to the model itself (alongside the existing system-prompt injection) when `agent.memory.semantic.curated_tools !== false`. Both surfaces route through a shared `MemoryEnforcer` so per-agent cap, true-LRU eviction, and `memory:*` events fire exactly once per logical operation. Agent-written entries carry `source: "agent"` so consumers can distinguish them from system writes.
- **@tuttiai/core** — `MemoryEnforcer`, `createMemoryHelpers`, `createMemoryTools`, `DEFAULT_MAX_ENTRIES_PER_AGENT` exported from the package entry point. The factory accepts either a pre-built enforcer (used by the runtime to share state with `ToolContext.memory`) or a `{ store, agentName, ... }` config (for embedding in custom orchestration).
- **@tuttiai/types** — `MemoryEntry` gains `source?: "agent" | "system"`, `tags?: string[]`, and `last_accessed_at?: Date`. `SemanticMemoryStore` gains `listByAgent()` and `touch()` methods to support the LRU eviction path; `search()` accepts an optional `{ source, tags }` filter and updates `last_accessed_at` on hits.
- **@tuttiai/types** — `AgentMemoryConfig` gains `curated_tools?: boolean` (default `true`), `max_entries_per_agent?: number` (default `1000`), and `store?: SemanticMemoryStore` for per-agent store overrides.
- **@tuttiai/types** — `ToolMemoryHelpers.remember` now returns `{ id }` and accepts a `ToolRememberOptions` bag (`{ source, tags, metadata }`) alongside the legacy metadata-only call form.
- **@tuttiai/types** — three new memory event variants: `memory:write`, `memory:read`, and `memory:delete` (with `reason: "explicit" | "lru_eviction"`). Both the curated agent tools and `ToolContext.memory` helpers emit them.
- **examples/curated-memory.ts** — two-turn example showing the agent storing a user preference via `remember` and the next session picking it up via system-prompt injection.
- **@tuttiai/whatsapp** — new voice + first webhook-based inbox adapter. Two tools, both `destructive: true`: `send_text_message` (free-form, valid within the 24h customer-service window) and `send_template_message` (pre-approved Message Templates for re-engagement outside the window). The voice spins up its own Fastify server (default port 3848) hosting `GET /webhook` (Meta's verify handshake) and `POST /webhook` (signed inbound). Operationally, the operator must run a tunnel (Cloudflare Tunnel / ngrok / their own reverse proxy) and configure the Meta App Callback URL to point at it — documented as the main UX wart, not hidden. **Defence in depth on the webhook**: HMAC-SHA256 signature verification with constant-time comparison (`crypto.timingSafeEqual`); 200 ack BEFORE handler dispatch (Meta retries non-2xx within ~20s); 5 MB body cap; raw-body contentTypeParser registered explicitly because Fastify's default JSON parser would otherwise discard the buffer and silently break signature verification. Uses Meta's official Cloud API (Graph API v21.0+); does NOT use whatsapp-web.js or any unofficial WhatsApp Web automation (ToS violation, breaks on every WhatsApp update). Status updates (delivery receipts) are silently ignored. WhatsApp 24h-window error code 131047 surfaces with a plain hint pointing at `send_template_message`. Group chats and outbound media are explicitly out of scope for v0.25 (Cloud API doesn't support group webhooks; outbound media follows once the cross-platform InboxMessage attachment shape lands).
- **@tuttiai/inbox** — fifth platform adapter shipped: `WhatsAppInboxAdapter`. Same shared-wrapper pattern as the other four — `WhatsAppClientWrapper.forKey(phoneNumberId, …)` ensures the voice's outbound tools and the inbox adapter share one Fastify webhook server per phone number id. Inbound media types (image / audio / video / document) surface as a placeholder text (`[image]` / `[image] caption` / etc.) with the resolved Cloud API URL on `InboxMessage.raw`. WhatsApp's `platform_chat_id` equals the sender's E.164 phone number — Cloud API doesn't deliver group messages over webhooks, so every conversation is 1:1.
- **examples/marketing-agent** — added a fifth `support` agent that handles inbound across all five platforms (Telegram, Slack, Discord, email, WhatsApp). The `inbox` block wires every adapter through to it; the existing marketing orchestrator + twitter / discord / content specialists are unchanged. This is the dogfood: the marketing agent now reaches users on every channel.
- **@tuttiai/email** — new voice. Three tools: `send_email` and `send_reply` (both `destructive: true`) + `list_inbox` (read-only). Backed by `imapflow` 1.3.3 (IMAP IDLE — server pushes new mail, no polling), `nodemailer` 8.0.7 (SMTP), and `mailparser` 3.9.8 (RFC 5322 → structured) — versions chosen to clear the `npm audit --audit-level=high` gate on shipped CVEs in older nodemailer (`GHSA-mm7p-fcc7-pg87`, `GHSA-rcmh-qjqh-p98v`, `GHSA-c7w3-x93f-qmm8`, `GHSA-vvjj-xcjg-gr5g`) and mailparser (`GHSA-7gmj-h9xc-mcxc`). Exports `EmailClientWrapper` with a `forKey(host:port:user)` shared cache so the voice's outbound tools and the `@tuttiai/inbox` email adapter share one IMAP connection and one SMTP transporter. Passwords NEVER inline — resolved via `SecretsManager.optional` from `TUTTI_EMAIL_IMAP_PASSWORD` / `TUTTI_EMAIL_SMTP_PASSWORD` (or shared `TUTTI_EMAIL_PASSWORD`).
- **@tuttiai/inbox** — fourth platform adapter shipped: `EmailInboxAdapter` with proper RFC 5322 threading. On receive, the adapter caches the threading context (Message-ID + References + sender + subject) keyed by `platform_chat_id` (= the inbound Message-ID) in a bounded insertion-order LRU (default 1000 entries). On reply, it builds `Re: <subject>` (idempotent — no double prefix), sets `In-Reply-To` to the inbound Message-ID, and extends `References` with the inbound chain so Gmail / Outlook / Apple Mail thread the conversation correctly. Inbound text is prefixed with `Subject: …\\n\\n` so agents see the subject as conversation context. Defence-in-depth: oversized inbound (default > 1 MB plaintext) is dropped at the wrapper boundary by IMAP `SIZE` *before* parsing, and `SecretsManager.redact` runs on the dispatched body by default (opt-out via `inboxRedactRawText: false`).
- **@tuttiai/inbox** — Slack and Discord inbox adapters now ship alongside Telegram. Both follow the established "platform = voice" pattern: each adapter dynamic-imports its voice (`@tuttiai/slack` / `@tuttiai/discord`) and consumes the voice's shared `*ClientWrapper.forToken` cache, so a score that uses a voice for outbound tools AND the inbox adapter for inbound on the same token ends up with one platform connection — Discord's Gateway API rejects two simultaneous bot sessions per token, so this is a correctness requirement, not just an optimisation. New typed config branches in `ScoreConfig.inbox.adapters`: `{ platform: "slack", botToken?, appToken? }` and `{ platform: "discord", token? }`.
- **@tuttiai/slack** — gains inbound capability via `@slack/socket-mode` (pinned `2.0.4`). `SlackClientWrapper.forToken(botToken, factory?, { appToken, socketModeFactory? })` accepts an optional app-level token; when set, the wrapper opens one Socket Mode connection on first `subscribeMessage()` and routes `message` events (filtered to skip `bot_id` and any `subtype`) to subscribers. Outbound REST continues through the existing WebClient. New exports: `SlackMessageHandler`, `SlackInboundOptions`, `SlackEventLike`, `SlackEventEnvelope`, `SocketModeClientLike`, `SocketModeFactory`. Chose `@slack/socket-mode` over `@slack/bolt` — the lighter primitive (~30 KB) is the right fit for a single-concern listener; bolt's framework, signing-secret verification and routing are not needed here.
- **@tuttiai/discord** — gains a `subscribeMessage(handler)` method on `DiscordClientWrapper` plus a companion `whenSubscribed()` promise so callers can await dispatcher install. The wrapper installs a single `messageCreate` listener on the underlying Client and routes events to subscribers, filtering out any `msg.author.bot` for the standard loop guard. `DEFAULT_INTENTS` now includes `GatewayIntentBits.DirectMessages` — additive, no breaking change for outbound-only consumers.
- **@tuttiai/cli** — `tutti-ai inbox start` now accepts `slack` and `discord` adapter configs. The `buildAdapter` switch is exhaustively typed, so adding a new platform to the union without updating the CLI fails the typecheck.
- **@tuttiai/inbox** — new package: inbound messaging orchestrator. Wires platform adapters to a score-defined agent and applies allow-list, per-user token-bucket rate limit, per-chat serial queue with bounded depth, and uniform error handling that emits typed `inbox:*` events without crashing the inbox. Telegram, Slack and Discord adapters all ship in this release; Twitter follows once `voices/twitter` adopts the shared client wrapper pattern. The platform packages (`@tuttiai/telegram`, `@tuttiai/slack`, `@tuttiai/discord`, `@tuttiai/twitter`) are declared as optional `peerDependencies` so consumers only install what they use, and adapters dynamic-import their voice for graceful "missing peer" errors.
- **@tuttiai/telegram** — new voice: read, post and moderate Telegram messages via a bot token. Four outbound tools (`post_message`, `edit_message`, `delete_message`, `send_photo`) all marked `destructive: true`. Exports `TelegramClientWrapper` with a token-keyed shared cache (`forToken(token)`) so the voice's outbound API and the `@tuttiai/inbox` Telegram adapter share a single bot — Telegram's `getUpdates` polling does not allow two simultaneous sessions per bot token, so this is a correctness requirement.
- **@tuttiai/cli** — new `tutti-ai inbox start [score]` command. Loads the score, builds adapters from `score.inbox.adapters`, constructs `TuttiInbox`, and runs until SIGINT/SIGTERM with parallel adapter teardown.
- **@tuttiai/types** — `ScoreConfig` gains optional `inbox?: InboxConfig`. `InboxPlatform` widened to `"telegram" | "slack" | "discord" | "email" | "whatsapp"`. `InboxAdapterConfig` is now a discriminated union over `platform` with telegram (`token?`, `polling?`), slack (`botToken?`, `appToken?`) and discord (`token?`) variants. `TuttiEvent` extended with four new typed events: `inbox:message_received`, `inbox:message_replied`, `inbox:message_blocked` (`reason: not_allowlisted | rate_limited | queue_full | empty_text`), and `inbox:error`. The `inbox:message_received` event carries `text_length` instead of the message body — log-redaction-by-design.
- **@tuttiai/core** — `score-schema.ts` gains a strict `InboxSchema` Zod validator: `agent` is required and non-empty, `adapters` is a discriminated union over `platform` covering telegram, slack and discord, `rateLimit` accepts either `{ disabled: true }` or `{ messagesPerWindow, windowMs, burst? }`.

### Changed
- **@tuttiai/slack** — `SlackClientWrapper` gains a static `forToken(token, factory?)` cache + reference counting on `destroy()`. `createSlackClient(...)` now resolves through the cache so two callers using the same token share a single wrapper. Existing per-instance API is preserved for tests and one-off scripts. No behavioural change for single-caller usage.
- **@tuttiai/discord** — `DiscordClientWrapper.forToken(token, factory?)` with the same shape. **Fixes a latent dual-session bug** — Discord's Gateway API rejects two simultaneous sessions per bot token, so previously a score that loaded `voices/discord` for outbound tools and (eventually) the `@tuttiai/inbox` Discord adapter would have caused intermittent disconnects. Now they share one Gateway connection.

### Security
- Repo-wide `npm audit --audit-level=high` returns 0 vulnerabilities again. Added root `overrides` for `fast-uri ^3.1.2` (`GHSA-q3j6-qgpj-74h6` path traversal high, `GHSA-v39h-62p7-jpjc` host confusion), `hono ^4.12.18` (`GHSA-9vqf-7f2p-gf9v`, `GHSA-69xw-7hcm-h432`, `GHSA-qp7p-654g-cw7p`, `GHSA-hm8q-7f3q-5f36`, `GHSA-p77w-8qqv-26rm`), `ip-address ^10.2.0` (`GHSA-v2v4-37r5-5v8g`), and `express-rate-limit ^8.5.1`. All four are transitive deps of `@modelcontextprotocol/sdk` (via `@tuttiai/mcp`) and `fastify` (via `@tuttiai/server`); no public API change.
- **@tuttiai/whatsapp** — `buildWebhookServer` now applies a per-source-IP fixed-window rate limit on `/webhook` (default 100 req / 60s, capped at 10k tracked IPs) BEFORE signature verification. Closes a `Missing rate limiting` finding from CodeQL on the authenticated POST path: an attacker that obtained a valid App Secret could otherwise flood the webhook to amplify cost on the downstream `onPayload` dispatcher and starve real Meta deliveries. Configurable via `WhatsAppClientWrapperOptions.rateLimit` (`{ max, windowMs }`) or `false` to disable when fronted by a trusted upstream that already rate-limits.

### Docs
- **CLAUDE.md** — `voices/telegram` and `packages/inbox` added to the monorepo structure block; `voice/telegram` and `inbox` added to the Conventional-Commits scope list (Section 8); `packages/inbox` row added to the per-package coverage table (Section 4).

### Package versions
- @tuttiai/types 0.11.3 → 0.12.0 (curated-memory shape + user-model + inbox config union + memory event variants)
- @tuttiai/core 0.21.0 → 0.22.0 (curated-memory tools + `UserModelConsolidator` + `OpenRouterProvider` + `InboxSchema`)
- @tuttiai/cli 0.21.0 → 0.22.0 (`tutti-ai inbox start` + exhaustive `buildAdapter` union)
- @tuttiai/inbox 0.1.0 (new package — five-platform inbound orchestrator)
- @tuttiai/telegram 0.1.0 (new voice — Telegraf wrapper + 4 outbound tools + shared bot client for inbox)
- @tuttiai/email 0.1.0 (new voice — IMAP IDLE + SMTP threading + 3 tools + shared client for inbox)
- @tuttiai/whatsapp 0.1.0 (new voice — Cloud API + signed-webhook server + 2 tools + rate-limited webhook for inbox)
- @tuttiai/slack 0.1.0 → 0.1.1 (Socket Mode inbound + `forToken` cache + `subscribeMessage`)
- @tuttiai/discord 0.1.0 → 0.1.1 (`forToken` cache + `DirectMessages` intent + `subscribeMessage`)
- @tuttiai/postgres 0.1.0 → 0.1.1 (lint cleanup)
- @tuttiai/mcp 0.1.1 → 0.1.2 (lint cleanup)
- tutti-ai 0.18.0 → 0.25.0 (meta version aligned with release tag)

## v0.24.0 — Production Ship: Deploy, Studio, Realtime, Cost Optimisation

The four-headline release that takes Tutti from "great in dev" to "ready in prod":

- **`tutti-ai deploy`** — production deployment in one command. Bundles your score and ships to Docker, Railway, or Fly with `--target docker|railway|fly`. Plan-builder helpers, pre-flight secrets scanning, and `deploy status / logs / rollback` subcommands.
- **Tutti Studio** — first TypeScript-native visual agent IDE. Web SPA served by `@tuttiai/server`, live execution stream, replay, score graph at `localhost:4747` via `tutti-ai studio`.
- **Realtime voice** — OpenAI Realtime API integration with proper security (per-agent gating, `SecretsManager` redaction of tool args, `InterruptStore`-gated approval) and durable logging. New `@tuttiai/realtime` package + `--realtime` flag on `tutti-ai serve`.
- **Cost optimisation** — `model: 'auto'` agent-level smart routing, hard `costBudget` enforcement (run / day / month) via `BudgetExceededError`, Postgres-backed `RunCostStore` for multi-process deployments, and `tutti-ai analyze costs` / `report costs` / `budgets` CLI commands with optimisation hints.

### Security
- **@tuttiai/core** — bump `node-cron` 3.0.3 → 4.2.1 to clear `GHSA-w5hq-g745-h8pq` (uuid buffer-bounds-check moderate). API surface used (`schedule`, `validate`, `task.stop`) is unchanged. Will ship in the next `@tuttiai/core` patch release.
- Repo-wide `npm audit` now returns 0 vulnerabilities at the root and in `@tuttiai/core`. Two more advisories closed:
  - `postcss <8.5.10` (XSS via unescaped `</style>`, `GHSA-qx2v-qp2m-jg93`) — pinned via root `overrides` to `^8.5.10`.
  - `vitest 2.x` chain (esbuild dev-server `GHSA-67mh-4wv8-2f99`) — bumped `docs/devDependencies.vitest` to `3.2.4` (matches the rest of the monorepo).
- **docs** — closed the previously-deferred `astro <6.1.6` chain (`GHSA` define:vars `</script>` XSS, moderate). Bumped `astro` `^5.0.0 → ^6.1.6` (resolves to `6.2.2`) and `@astrojs/starlight` `^0.33.0 → ^0.38.0`; migrated `src/content.config.ts` to the `docsLoader()` API required by Starlight ≥ 0.34. `npm audit` in `docs/` now reports 0 vulnerabilities; site builds 33 pages on the new chain.
- **@tuttiai/server** — closed CodeQL `js/path-injection` (high) on the studio static file route. `resolveSafe()` in [packages/server/src/routes/studio.ts](packages/server/src/routes/studio.ts) now rejects request paths containing `..` segments or NUL bytes before resolving (in addition to the existing post-resolve `startsWith(root)` bound). New traversal coverage in [packages/server/tests/studio.test.ts](packages/server/tests/studio.test.ts).

### New
- **@tuttiai/core** — new `model: 'auto'` agent-level sentinel for per-agent smart routing. When set, the runtime delegates per-call model selection to the score's `SmartProvider` (from `@tuttiai/router`). Throws a clear error at run start when no SmartProvider is configured — no silent fallback. Mixed-mode scores (one agent on `'auto'`, another on a fixed model) work natively because both flow through the same provider. Cost budgets price each call at the SmartProvider's chosen tier (not `'auto'`), so `max_cost_usd` and the daily/monthly caps behave identically across fixed-model and auto-routed runs.
- **@tuttiai/telemetry** — `TuttiSpanAttributes` gains optional `auto_routed: boolean`, set on `llm.completion` spans for calls that originated from a `model: 'auto'` agent. Lets dashboards distinguish score-level `SmartProvider` use from per-agent `'auto'` opt-in.
- **@tuttiai/core** — `TokenBudget.add(input, output, model_override?)` accepts an optional per-call model whose pricing supersedes the construction-time model for that call's cost. Used internally by the runner so `model: 'auto'` runs price each turn at the resolved tier's rate. Existing call sites (no override) keep their current behaviour.
- **@tuttiai/cli** — new cost-analysis commands. All three talk to a running `tutti-ai serve` process (HTTP) and read from the runtime's `RunCostStore`:
  - `tutti-ai analyze costs [--last 7d|<N>h] [--agent <id>]` — top runs by cost, daily-spend unicode sparkline, and burn-rate optimisation hints (compares daily average against each agent's `max_cost_usd_per_month`).
  - `tutti-ai report costs [--last 7d|30d] [--agent <id>] [--format text|json|csv]` — exportable cost report.
  - `tutti-ai budgets [--agent <id>]` — per-agent budget config and current daily/monthly spend with percentage figures.
  Sparkline is hand-rolled unicode (`▁▂▃▄▅▆▇█`); no new runtime dep.
- **@tuttiai/server** — new `/cost/runs` and `/cost/budgets` routes backing the CLI cost commands. Returns `{ store_missing: true, runs: [] }` when no `RunCostStore` is configured so the CLI can render a friendly message instead of 500-ing.
- **@tuttiai/server** — additional `/cost/tools` route that aggregates `tool.call` spans from the in-memory tracer into per-tool call counts and proxy average tokens. Bounded by the tracer's ring buffer (default 1000 spans, lost on restart); response includes `window_started_at` + `window_span_count` so the CLI can render explicit live-window framing.
- **@tuttiai/cli** — `analyze costs` gains a "Top tools (live window)" section when `/cost/tools` returns data, plus two additional optimisation hints — a caching suggestion (tool called ≥10× in the live window) and a `model: 'auto'` suggestion (≥60% of tool-driven turns on small inputs).
- **@tuttiai/core** — `TuttiRuntime.runCostStore` exposed as a public readonly getter so the server's `/cost/*` routes can read totals without reaching into the runner.
- **@tuttiai/telemetry** — `RunCostStore` interface gains `list({ since?, until?, agent_name?, limit?, order? })` for cost-analysis aggregation, on both `InMemoryRunCostStore` and `PostgresRunCostStore` (parameterised SQL using the existing `started_at` index). Additive interface change.
- **@tuttiai/telemetry** — new `RunCostStore` interface, `InMemoryRunCostStore`, and the `getDailyCost(store, now?)` / `getMonthlyCost(store, now?)` aggregation helpers (UTC calendar buckets). Pairs with the new daily/monthly budget enforcement in `@tuttiai/core`. Exported alongside the existing `getRunCost`. The interface stays here (zero infra deps); the Postgres backend lives in `@tuttiai/core` for the same reason `PostgresCheckpointStore` does.
- **@tuttiai/core** — new `PostgresRunCostStore` backend (mirrors `PostgresCheckpointStore`): idempotent `tutti_run_costs` schema with `(started_at)` index, 90-day default retention swept on every write. Wire into `TuttiRuntime` via `new TuttiRuntime(score, { runCostStore })`. Use Postgres for multi-process deployments so every worker shares one daily/monthly total; `InMemoryRunCostStore` is fine for dev/tests/single-process.
- **@tuttiai/core** — hard cost-budget enforcement in the agent runtime. Per-run, daily, and monthly USD ceilings now throw `BudgetExceededError` instead of soft-stopping. Pre-call check throws when the previous turn already pushed the run past any cap; post-call check throws on breach and emits `budget:exceeded` with `scope` + `limit`. The configured `warn_at_percent` (default 80) now fires `budget:warning` per-scope so consumers can distinguish run from day from month. Token-based `max_tokens` keeps its original soft-break-and-return semantics for back-compat.
- **@tuttiai/types** — `BudgetConfig` gains `max_cost_usd_per_day?: number` and `max_cost_usd_per_month?: number`. `budget:warning` and `budget:exceeded` events gain optional `scope: 'run' | 'day' | 'month'` and numeric `limit`. All additions are non-breaking.
- **@tuttiai/core** — `BudgetExceededError` accepts a structured `{ scope, limit, current, tokens? }` payload and exposes `.scope`, `.limit`, `.current`, `.tokens` as typed fields. The legacy positional constructor (`tokens, costUsd, limit: string`) still works and defaults `scope` to `'run'`.
- **@tuttiai/server** — new realtime voice/audio surface gated behind `tutti-ai serve --realtime` (or `ServerConfig.realtime: true`).
  - `GET /realtime` — WebSocket endpoint that proxies the OpenAI Realtime API to a browser. Auth is inline against `?api_key=...` because browsers can't set `Authorization` on `new WebSocket(url)`. Connections are rejected with `4404 / realtime_disabled_for_agent` when the agent's `realtime` config is `undefined` or `false`, and `4500 / missing_openai_api_key` when `OPENAI_API_KEY` is unset. `RealtimeVoice(config).tools` auto-load alongside the agent's existing voices' tools.
  - `GET /realtime-demo` — public HTML page (mic capture via `AudioWorklet`, base64 PCM round-trip, Web Audio playback, transcript log).
  - Frame protocol JSON-encoded both ways: inbound `audio`/`audio_commit`/`text`/`interrupt:resolve`, outbound `ready`/`audio`/`transcript`/`tool:call`/`tool:result`/`interrupt`/`error`/`end`.
  - New `--realtime` CLI flag on `tutti-ai serve`; `ServerConfig` gains `realtime?: boolean` and `score?: ScoreConfig`. New peer-dep on `@tuttiai/realtime`; new direct dep on `@fastify/websocket`.
- **@tuttiai/types** — `AgentConfig` gains `realtime?: RealtimeAgentConfig | false`. `RealtimeAgentConfig` is exported as a structural mirror of `@tuttiai/realtime`'s `RealtimeConfig` (same pattern as `DeployConfig`) so `@tuttiai/types` keeps its zero-runtime-dep invariant. `false` explicitly disables realtime for an agent.
- **@tuttiai/realtime** (0.1.0) — initial release of the realtime voice/audio surface for Tutti.
  - `RealtimeClient` — thin authenticated WebSocket wrapper over the OpenAI Realtime protocol (Node ≥ 22 global `WebSocket` or browser); exposes `connect`/`disconnect`/`sendAudio`/`commitAudio`/`sendText`/`send`/`on`/`isConnected`/`getState`.
  - `registerTools(client, tools, config, options)` — wires Tutti `Tool[]` into a realtime session: advertises function definitions via `session.update`, intercepts `response.function_call_arguments.done`, redacts arguments through `SecretsManager.redactObject`, gates `requireApproval` via the configured `InterruptStore` (emitting `interrupt:requested` / `interrupt:resolved`), executes the tool, and writes the result back as `conversation.item.create` + `response.create`. Throws `PermissionError` when `network` is not granted.
  - `RealtimeSession` — bundles client + bridge and emits typed events: `audio`, `text`, `transcript`, `tool:call`, `tool:result`, `interrupt`, `error`, `end`.
  - `RealtimeVoice(config)` — voice factory returning a `Voice` with `required_permissions: ["network"]` and a `start_realtime_session` tool.
  - Public types: `RealtimeConfig`, `RealtimeEvent`, `RealtimeEventHandler`, `RealtimeConnectionState`, `RealtimeVoiceName`, `ServerVadConfig`, `RealtimeFunctionCall`, `RealtimeToolBridge`, `RegisterToolsOptions`, `RealtimeSessionOptions`, `RealtimeSessionEvents`, `RealtimeSessionEventName`. Codec helpers: `parseFunctionCallDone`, `buildToolsSessionUpdate`, `buildFunctionCallOutput`, `buildResponseCreate`, `toolToFunctionDefinition`. Transport helpers: `REALTIME_URL`, `SUBPROTOCOL_BETA`, `SUBPROTOCOL_PREFIX_API_KEY`, `buildAuthSubprotocols`, `resolveGlobalWebSocket`, `WebSocketLike`, `WebSocketCtor`. Wire helpers: `parseEvent`, `buildSessionUpdate`, `toError`.
  - Workspace deps: `@tuttiai/core`, `@tuttiai/types`, `zod`, `zod-to-json-schema`.
- **@tuttiai/deploy** (0.1.0) — initial scaffold of the deploy package.
  - Public types: `DeployTarget`, `DeployConfig`, `DeployManifest`, `DEPLOY_TARGETS`, plus the canonical `DeployConfigSchema` Zod schema.
  - `buildDeployManifest(scoreFilePath)` loads and validates a Tutti score, picks the single agent that declares a `deploy` block, validates that block, applies defaults (`name` ← agent name, `region` ← `auto`, scale `0..3`, health `/health`/30s), and returns a normalised manifest. Cross-validates env / secrets to reject duplicate names and plaintext API keys. Manifest's `services` block is populated from `score.memory.provider` and per-agent `durable.store` so bundlers don't re-parse the score.
  - `generateDockerBundle(manifest, outDir)` — emits `Dockerfile`, `.dockerignore`, `docker-compose.yml`, and an executable `deploy.sh`, customised per manifest (port 3000, health-check path/interval, env vars, `NODE_OPTIONS --max-old-space-size` from `scale.memory`, conditional postgres/redis services).
  - `generateFlyConfig(manifest, outDir)` / `buildFlyConfig(manifest)` — emits a `fly.toml` driven by the manifest (app name, primary region, `[[vm]] memory`, `[env]`, `[[http_service.checks]]`, and a comment block listing `fly secrets set` invocations).
- **@tuttiai/cli** — new `tutti-ai deploy [--target docker|railway|fly] [--dry-run]` command. Bundles the score and deploys via the matching platform CLI; subcommands `deploy status`, `deploy logs [--tail]`, `deploy rollback` dispatch to the platform's equivalent. Pure plan-builder helpers (`buildDeployPlan`, `formatDryRunPlan`) are exported and unit-tested. Runs `scanForSecrets` + `validateSecrets` before any I/O so missing env-var declarations block the deploy fail-fast; writes `.env.deploy.example` next to the score in real-run mode.
- **@tuttiai/deploy** — new `scanForSecrets(scoreFilePath)`, `validateSecrets(manifest, required)`, `buildEnvExample(required)`, and `SecretsValidationResult`. Static-scans the score and every imported package's entry file for `process.env.X` reads, filters Node runtime built-ins, and emits errors for undeclared required vars + warnings for secret-shaped names in plaintext `deploy.env`.
- **@tuttiai/types** — new `DeployTarget` and `DeployConfig` interfaces; `AgentConfig` gains an optional `deploy` field.

### Package versions
- @tuttiai/core 0.20.0 → 0.21.0 (cost-budget enforcement + `model: 'auto'`)
- @tuttiai/cli 0.20.0 → 0.21.0 (deploy + cost-analysis commands)
- @tuttiai/server 0.4.0 → 0.5.0 (cost routes + studio SPA + realtime WebSocket)
- @tuttiai/telemetry 0.3.0 → 0.4.0 (`RunCostStore`, `getDailyCost` / `getMonthlyCost`)
- @tuttiai/types 0.11.2 → 0.11.3 (additive `BudgetConfig` / event-scope fields)
- @tuttiai/deploy 0.1.0 (new package — Docker / Railway / Fly bundlers, secrets scanner)
- @tuttiai/studio 0.1.0 (new package — visual agent IDE SPA)
- @tuttiai/realtime 0.1.0 (new package — OpenAI Realtime API client + tool bridge)

## v0.23.0 — Smart Model Routing

### New
- **@tuttiai/router** (0.1.0) — meta-provider that picks the cheapest model per turn
  - Three classifier strategies: heuristic (free), llm (Haiku-judged), embedding (placeholder)
  - Three policies: cost-optimised, quality-first, balanced
  - Destructive-tool aware: agents with destructive tools (twitter, stripe, postgres write, etc.) automatically bias toward larger tiers
  - Auto-fallback to a backup provider on errors
  - Budget-aware downgrade — respects existing TokenBudget max_cost_usd
  - Decisions emitted as router:decision EventBus events and OTel spans

### Changed
- @tuttiai/types 0.11.0 — new router:decision and router:fallback event types
- @tuttiai/core 0.20.0 — AgentRunner integrates SmartProvider, TokenBudget gains canAfford()
- @tuttiai/telemetry 0.3.0 — TuttiTracer.routerDecision span helper
- @tuttiai/cli 0.18.0 / tutti-ai 0.18.0 — `tutti-ai init` template includes a commented-out SmartProvider example

### Fixed
- @tuttiai/playwright 0.1.2 — integration tests now serve the test fixture from a localhost http server instead of a `data:` URL. The 8 browser-driving tests had been silently broken since `UrlSanitizer` started rejecting `data:` URLs; switching the fixture to `http://127.0.0.1:<port>/` restores them without weakening the sanitizer.

---

### Full release detail

#### Added — `@tuttiai/router` package (smart model router, v0.23.0 headline feature)
- New first-party package at `packages/router/`, published as `@tuttiai/router@0.1.0`. Built on `@tuttiai/types` and `@tuttiai/core`; runtime additions are `zod`.
- `SmartProvider` is an `LLMProvider` implementation that wraps several configured `ModelTier`s (small / medium / large / fallback) and dispatches each `chat` and `stream` call to whichever tier the active classifier picks. Drops in anywhere a provider is accepted (including `defineScore`).
- Two classifier strategies ship in 0.1.0:
  - `HeuristicClassifier` — zero-cost regex + length + tool-count rules, with a destructive-tool premium so agents holding tools marked `destructive: true` (added in v0.22.0) pay a small quality bias.
  - `LLMClassifier` — asks a small/cheap LLM (configurable via `classifier_provider`, falling back to the configured `small` tier) for a one-word difficulty label per turn.
- Routing policies — `cost-optimised` (default), `balanced`, and `quality-first` — bias the heuristic's tier thresholds without changing the API surface.
- Per-call surface for the runtime: `previewDecision(req)` returns a `RoutingDecision` without dispatching; `chat(req, { force_tier, force_reason })` skips classification entirely; `getLastDecision()` exposes the last decision for tests, EventBus emission, and OTel spans. `on_decision` and `on_fallback` callbacks let `AgentRunner` forward router events into the standard event surface.
- Fallback chain: when the chosen tier's `chat` throws and the config includes a `fallback` tier, `SmartProvider` retries on the fallback, emits `on_fallback`, and records a second `RoutingDecision` with `reason: "fallback after error: …"`. Streaming has no fallback path because chunks may already have been yielded.
- 19 unit tests covering happy path under every policy, fallback behaviour, decision/preview semantics, force-tier overrides, empty-tier guard, and LLM-classifier wiring.

#### Changed — `@tuttiai/core`
- `PRICING` (per-million USD per-model rate table previously file-private to `src/token-budget.ts`) is now exported from `@tuttiai/core`'s public surface so `@tuttiai/router` can estimate per-decision cost without duplicating the table. No change to the existing `TokenBudget` behaviour.
- `AgentRunner` now duck-types `SmartProvider` (via `provider.name === "smart-router"`) and chains wrappers around its `config.on_decision` / `config.on_fallback` callbacks so router events surface on the standard `EventBus`. The user's existing callbacks keep firing — we wrap, never replace. Per-call `agent_name` is threaded through `AsyncLocalStorage` so events stay correctly attributed even when parallel agents share one runner instance.
- `TokenBudget.canAfford(estimated_cost_usd)` (new public method) decides whether a future call with the given projected cost would push cumulative `estimated_cost_usd` over `max_cost_usd`. Returns `true` when no `max_cost_usd` ceiling is configured. `AgentRunner` calls this against the cost reported by `SmartProvider.previewDecision` before dispatching: if the budget would be breached, the call is forced onto the `small` tier with `reason: "budget-forced"` rather than letting `check()` flip to `"exceeded"` post-hoc.
- `AgentRunner`'s router ALS scope is now an object (`{ agent_name, destructive_tool_count }`) rather than a bare `agent_name` string, so `router:decision` events can attribute the agent's blast radius alongside the routing choice. The destructive count is computed once per run from the loaded tools — neither voices nor the HITL tool toggle mid-loop. 5 new tests in `packages/core/tests/agent-runner-router.test.ts` cover destructive-count emission (with and without destructive tools), budget-forced downgrade, the no-`max_cost_usd` skip path, and the back-compat path for non-`smart-router` providers.

#### Added — `@tuttiai/cli` router-aware traces commands
- `tutti-ai traces router <trace-id>` — one-shot summary that fetches a trace from `tutti-ai serve` and prints only its `@tuttiai/router` decisions: tier (colour-coded), classifier, model, per-call cost estimate, and reason. Fallback decisions render with a `↩ from-model → to-model` arrow plus the error message that triggered the swap. Footer reports total decisions and aggregate routing cost. Friendly empty-state when the trace pre-dates v0.23.0 or the agent ran on a plain provider.
- `tutti-ai traces tail --router-only` — adds a client-side filter to the existing live-tail SSE stream that suppresses every span that doesn't carry a `router_*` attribute. Useful for "watch routing decisions live" without the surrounding agent-loop noise.
- New exported renderer `renderRouterSummary(spans)` and predicate `isRouterSpan(span)` in `packages/cli/src/commands/traces-render.ts` so future surfaces (Studio dashboard, web reports) can reuse the formatting. 7 new unit tests covering empty-state, multi-decision happy path, fallback annotation, and the predicate's tier/fallback branches.

#### Added — OTel + in-process span attributes for router decisions
- Router decisions now mirror onto the active `llm.completion` span (in-process tracer) and `llm.call` OTel span. New `TuttiSpanAttributes` fields: `router_tier`, `router_model`, `router_classifier`, `router_reason`, `router_cost_estimate`, `router_fallback_from`, `router_fallback_to`, `router_fallback_error`. OTel keys use the dotted convention (`tutti.router.tier`, `tutti.router.cost_estimate`, `tutti.router.fallback.from_model`, …) and are kept in sync with the in-process keys via a single mapping table in `core/src/telemetry.ts`.
- `TuttiTracer.setAttributes(span_id, attrs)` is a new public method on `@tuttiai/telemetry` for merging attributes into a still-running span. Used by `core/src/telemetry.ts:setActiveLlmAttributes` to thread router metadata onto the LLM span mid-flight, alongside `trace.getActiveSpan()?.setAttributes(...)` for the parallel OTel span.
- Two extra tests in `packages/core/tests/agent-runner-router.test.ts` verify the router decision and the post-fallback decision both land on the right `llm.completion` span via the existing tracer subscriber API.

#### Added — new event types in `@tuttiai/types`
- `router:decision` — emitted whenever a `SmartProvider` makes a routing decision. Carries `agent_name`, `tier`, `model`, `reason`, `classifier`, `estimated_input_tokens`, `estimated_cost_usd`, plus the optional `destructive_tool_count` populated by `AgentRunner` from the loaded tools. Mirrors the `RoutingDecision` shape inline so `@tuttiai/types` does not need to depend on `@tuttiai/router`.
- `router:fallback` — emitted when a `SmartProvider`'s primary tier throws and the configured `fallback` tier handles the call instead. Carries `agent_name`, `from_model`, `to_model`, `error`. Followed by a second `router:decision` event with a `fallback after error: …` reason so consumers see both the primary attempt and the eventual dispatch.

#### Added — `@tuttiai/stripe` voice (27 tools)
- New official voice at `voices/stripe/`, published as `@tuttiai/stripe@0.1.0`. Built on `stripe@18.5.0` with API version pinned to `2025-08-27.basil`; runtime additions are `zod` + `@tuttiai/types`.
- Broad Stripe API surface — 27 tools across customers, products, prices, payment links, payment intents, charges, refunds, subscriptions, invoices, disputes, balance:
  - **Read (18)**: `list_customers`, `get_customer`, `list_products`, `list_prices`, `list_payment_intents`, `get_payment_intent`, `list_charges`, `get_charge`, `list_refunds`, `get_refund`, `list_subscriptions`, `get_subscription`, `list_invoices`, `get_invoice`, `list_disputes`, `get_dispute`, `get_balance`, `list_balance_transactions`.
  - **Write (9, all `destructive: true`)**: `create_customer`, `create_product`, `create_price`, `create_payment_link`, `cancel_payment_intent`, `create_refund`, `cancel_subscription`, `finalize_invoice`, `void_invoice`. Critical here because a `create_refund` or `void_invoice` against a `sk_live_` key moves real money — HITL-enabled runtimes pause every one for operator approval.
- Auth resolution is lazy and fail-soft: missing `STRIPE_SECRET_KEY` returns a `kind: "missing"` client; tool calls short-circuit with `is_error` and a hint pointing at dashboard.stripe.com/apikeys plus the test-mode recommendation. The voice detects the `sk_live_` prefix and stamps `[test]` on every output line for test-mode keys, giving operators a visual cue while reviewing.
- Amount formatting via `Intl.NumberFormat` per ISO currency, with explicit handling of zero-decimal currencies (`JPY`, `KRW`, `BIF`, etc.) so `1500 JPY` renders as `1,500 JPY` and not `15.00 JPY`. Unknown 3-letter codes fall through to `Intl` (which renders sensibly on modern Node) with a `<amount>.toFixed(2) <CODE>` defensive fallback for older runtimes.
- Error mapping covers every Stripe error class: `StripeAuthenticationError` → "check key + mode", `StripePermissionError` → "restricted key needs grant", `StripeRateLimitError` → "slow down", `StripeIdempotencyError`, `StripeInvalidRequestError` (with `param` surfaced), `StripeCardError` (with `decline_code`), `StripeAPIError` → "Stripe-side, retry with backoff", `StripeConnectionError`. Every formatted message includes status code, request id, and `doc_url` when present.
- `create_refund` validates that at least one of `charge`/`payment_intent` is provided via a Zod refinement, so the agent never reaches Stripe with an ambiguous request.
- 111 unit tests covering happy path, auth gating, lazy-init wrapper semantics (no double init, retry-after-throw, destroy-clears-cache), every list tool's pagination + filter forwarding, every write tool's destructive marking, every error-class branch in the error formatter, and per-tool error-path tests so every tool's catch handler is exercised. Line coverage 99.25 %, function coverage 98.75 %, branch coverage 76.01 % — all voice thresholds met.

#### Added — `@tuttiai/postgres` voice (8 tools)
- New official voice at `voices/postgres/`, published as `@tuttiai/postgres@0.1.0`. Built on `pg@8.20.0` (already a workspace dep via `voices/rag`), so no new transitive surface; runtime additions are `zod` + `@tuttiai/types`.
- Read-only by default with one destructive escape hatch:
  - `query { sql, params, max_rows }` — runs every statement inside `BEGIN READ ONLY ... ROLLBACK`. Postgres rejects writes with SQLSTATE `25006` even if the connecting role has write privileges, and the error is mapped to a clear "use the 'execute' tool" hint.
  - `execute { sql, params }` — only writable surface. Marked `destructive: true`, so HITL-enabled runtimes gate it behind operator approval automatically. Returns `<COMMAND> — N rows affected`.
  - 6 introspection tools — `list_schemas`, `list_tables` (with `pg_class.reltuples` row estimates), `describe_table` (columns + types + nullability + defaults + PK membership), `list_indexes` (with full `CREATE INDEX` DDL), `explain` (`EXPLAIN VERBOSE` or `EXPLAIN (ANALYZE, BUFFERS, VERBOSE)` inside the same read-only transaction), and `get_database_info` (version, db, user, on-disk size, schema/table counts).
- Pool lifecycle is lazy and fail-soft: missing `DATABASE_URL` (or `POSTGRES_URL`) returns a `kind: "missing"` client; tool calls short-circuit with `is_error` and a hint pointing at the connection-string format and the recommended read-only role grant. Construction never throws.
- `statement_timeout` is configured pool-wide (default 30 s) — even direct `pool.query()` calls cannot hang the agent loop. SQLSTATE `57014` is mapped to "raise statement_timeout_ms or simplify the query" so the cause is obvious. `max_connections` defaults to 5, low enough to coexist with a small managed Postgres without exhausting its limit.
- Identifier safety helpers in `src/utils/identifiers.ts` (`assertIdentifier`, `quoteIdent`, `quoteQualified`) keep schema/table interpolation bounded to ASCII identifiers; everywhere else, schema/table strings travel as bind parameters into `information_schema` and `pg_indexes` queries instead of being concatenated into SQL.
- Result rendering: rows formatted as a fixed-width text grid via `formatTable()`, cells truncated at 200 chars, full text capped at 8 KB with a "[result truncated]" footer so a wide SELECT can never blow up the agent's context window.
- 57 unit tests covering happy path, auth gating, read-only enforcement (the 25006-rejection path *plus* the cleanup path where `ROLLBACK` itself fails after a query error and the connection is still released), `statement_timeout`-cancelled (57014), every documented SQLSTATE branch (`28P01`/`28000`/`3D000`/`42P01`/`42703`/`42501`/`42601`/`23505`/`23503`/`23502`/`53300`/`57014`/`25006`), `formatCell` for every pg row type (null, number, boolean, string, Date, Buffer, BigInt, plain object, cyclic), pool lazy-init wrapper semantics (no double init, retry-after-throw, destroy-clears-cache), and identifier-helper rejection of `'a";DROP'` / `'a.b.c'` / leading-digit / spaces. Line coverage 95.48 %, function coverage 96.96 %, branch coverage 81.58 % — all voice thresholds met.

#### Added — `@tuttiai/slack` voice (11 tools)
- New official voice at `voices/slack/`, published as `@tuttiai/slack@0.1.0`. Built on `@slack/web-api@7.10.0`; zero-dep at runtime beyond that + `zod` + `@tuttiai/types`.
- 11 tools — 5 write (destructive) + 6 read:
  - `post_message { channel, text, thread_ts? }`, `update_message { channel, ts, text }`, `delete_message { channel, ts }`, `add_reaction { channel, ts, name }`, `send_dm { user, text }` — all marked `destructive: true` so HITL-enabled runtimes gate them behind operator approval automatically.
  - `list_messages`, `get_message`, `list_channels`, `list_members`, `search_messages`, `get_workspace_info` — read-only.
- Auth resolution is lazy and fail-soft: missing `SLACK_BOT_TOKEN` returns a `kind: "missing"` client; tool calls short-circuit with `is_error` and a hint pointing at api.slack.com plus the OAuth scopes the bot needs (`chat:write`, `channels:read`, `channels:history`, `reactions:write`, `users:read`, `team:read`, optional `groups:read` / `groups:history` / `im:write`). Construction never throws.
- `add_reaction` accepts emoji names with or without surrounding `:` and normalises them before calling `reactions.add`.
- `send_dm` is a single tool that opens (or reuses) the IM channel via `conversations.open` and posts a message in one step — agents do not need to reason about Slack's two-step DM flow.
- `search_messages` does a local case-insensitive substring scan over the last 200 messages of one channel via `conversations.history`. The workspace-wide `search.messages` endpoint requires a user token (`xoxp-`) which standard bot installs do not have, so we never reach for it — same approach as the discord voice.
- 66 unit tests covering happy path, auth gating for every write tool, lazy-init wrapper semantics (no double init, retry-after-throw, destroy-clears-cache), and every documented Slack error code branch (`not_authed`, `invalid_auth`, `missing_scope`, `channel_not_found`, `user_not_found`, `not_in_channel`, `message_not_found`, `cant_update_message`, `cant_delete_message`, `ratelimited`, `msg_too_long`, `is_archived`, `no_text`). Line coverage 97.79 %, function coverage 97.22 %, branch coverage 82.70 % — all voice thresholds met.

## v0.22.0 — Destructive-Tool HITL by Default + Twitter / Discord voices

The release that closes the most-requested safety hole: any tool whose voice author marks `destructive: true` now pauses for operator approval automatically, with no per-agent wiring. Plus two messaging voices (Twitter / Discord), one-shot CLI mode, and four Dependabot advisories cleared.

### New
- **`Tool.destructive`** + automatic HITL gating — see "destructive flag" section below.
- **`@tuttiai/twitter`** (0.1.0) — 9 tools (3 destructive write + 6 read), OAuth 1.0a or bearer-token auth.
- **`@tuttiai/discord`** (0.1.0) — 11 tools (5 destructive write + 6 read), bot-token auth, Server Members + Message Content intent guidance in the README.
- **`tutti-ai run -p "<prompt>"`** — one-shot non-interactive mode for scripts, CI smoke tests, shell pipelines.
- **`tutti-ai info`** — now resolves *installed* package versions from `node_modules/<name>/package.json` instead of echoing back `*` / `^x.y.z` / `workspace:*`.

### Security
- `fastify` → `5.8.5` (body-schema validation bypass via leading-space `Content-Type`, high).
- `protobufjs` → `7.5.5` via lockfile (arbitrary code execution, critical, transitive through `@opentelemetry/auto-instrumentations-node`).
- `hono` → `4.12.14` via lockfile (JSX attribute HTML-injection in `hono/jsx` SSR, moderate, transitive through `@modelcontextprotocol/sdk`).
- `npm audit --audit-level=high` clean across the monorepo.

### Fixed
- Typing `exit` / `quit` in `tutti-ai run` no longer leaves the terminal in raw mode — single `shutdown()` path explicitly calls `setRawMode(false)` + `pause()` before `process.exit(0)`. Idempotent on re-entry from SIGINT.

---

### Full release detail

#### Added — `@tuttiai/discord` voice (11 tools)
- New official voice at `voices/discord/`, published as `@tuttiai/discord@0.1.0`. Built on `discord.js@14.16.3`; zero-dep at runtime beyond that + `zod` + `@tuttiai/types`.
- 11 tools — 5 write (destructive) + 6 read:
  - `post_message { channel_id, content, reply_to_message_id? }`, `edit_message { channel_id, message_id, content }`, `delete_message { channel_id, message_id }`, `add_reaction { channel_id, message_id, emoji }`, `send_dm { user_id, content }` — all marked `destructive: true` so HITL-enabled runtimes gate them behind operator approval automatically.
  - `list_messages`, `get_message`, `list_channels`, `list_members`, `search_messages`, `get_guild_info` — read-only.
- Auth resolution is lazy and fail-soft: missing `DISCORD_BOT_TOKEN` returns a `kind: "missing"` client; tool calls short-circuit with `is_error` and a hint pointing at the Developer Portal plus the privileged-intent toggles needed (`Server Members`, `Message Content`). Construction never throws.
- `search_messages` does a local case-insensitive substring scan over the last 100 messages in one channel — the workspace-wide search endpoint Discord exposes is not available to bot tokens, so we don't reach for it (same approach as the slack voice).
- `add_reaction` accepts unicode emoji or `name:id` custom-emoji shorthand and normalises before calling the API.
- README ships with full bot-setup walkthrough (Developer Portal → bot creation → privileged intents → OAuth2 URL generator → invite to server) so the first run after `tutti-ai add discord` is a fifteen-minute path, not a Discord-API research project.

#### Added — `@tuttiai/twitter` voice (9 tools)
- New official voice at `voices/twitter/`, published as `@tuttiai/twitter@0.1.0`. Built on `twitter-api-v2@1.29.0`; zero-dep at runtime beyond that + `zod` + `@tuttiai/types`.
- 9 tools — 3 write (destructive) + 6 read:
  - `post_tweet { text, reply_to?, quote_url? }`, `post_thread { tweets[] }`, `delete_tweet { tweet_id }` — all marked `destructive: true` so HITL-enabled runtimes gate them behind operator approval automatically.
  - `search_tweets`, `get_tweet`, `list_mentions`, `list_replies`, `get_user`, `get_timeline` — read-only.
- Auth resolution is lazy and fail-soft: OAuth 1.0a credentials (`TWITTER_API_KEY` + `TWITTER_API_SECRET` + `TWITTER_ACCESS_TOKEN` + `TWITTER_ACCESS_TOKEN_SECRET`) give full read + write; `TWITTER_BEARER_TOKEN` alone gives read-only and write tools short-circuit with a helpful `is_error` message rather than throwing. Missing-auth cases return `is_error` with a link to developer.x.com.
- Quote tweet URLs (`https://x.com/<user>/status/<id>` or twitter.com equivalent) are parsed locally and the `quote_tweet_id` is forwarded to the v2 API; malformed URLs are rejected before hitting the network.
- 54 unit tests covering happy path, auth gating for every write tool, read-only fallback, search/timeline/user rendering, zero-result branches, and every HTTP-status branch (401/403/404/429/generic) of the error formatter. Line coverage 99.18 %, function coverage 100 %, branch coverage 75.15 % — all voice thresholds met.

#### Added — `Tool.destructive?: boolean` + automatic HITL gating
- New optional field on the `Tool` interface in `@tuttiai/types` (`packages/types/src/voice.ts`). Marks tools whose side effects are hard to undo — posting, deleting, sending, paying. Optional, defaults to `false`; existing voices are unaffected.
- `needsApproval(config, tool_name, destructive?)` in `packages/core/src/interrupt/index.ts` now consults the flag. Precedence: (1) `requireApproval: false` is an explicit operator opt-out — nothing gates, not even destructive tools; (2) `destructive: true` on the tool → always gate; (3) otherwise fall back to the existing `"all"` / glob-list / undefined behaviour.
- `AgentRunner.executeTool` forwards `tool.destructive` to `needsApproval` at the existing gate site — no change to the `InterruptStore` contract, the `interrupt:requested` / `interrupt:resolved` event shape, or the `tutti-ai interrupts` TUI.
- Practical effect: an agent using `@tuttiai/twitter` with no `requireApproval` config will still pause on `post_tweet` / `post_thread` / `delete_tweet` until an operator approves via `TuttiRuntime.resolveInterrupt`. Agents that need the old "never pause" behaviour set `requireApproval: false` explicitly.
- 5 new unit tests on `needsApproval` covering every branch + 3 end-to-end tests through `AgentRunner` proving (a) destructive tools gate with no config, (b) `requireApproval: false` still opts out, (c) non-destructive tools remain ungated without config.

#### Fixed — close open GitHub Code Quality findings
- `packages/core/tests/eval/golden/runner.test.ts`: drop unused `afterEach` / `beforeEach` vitest imports.
- `packages/core/tests/interrupt/runner-interrupt.test.ts`: drop unused `InterruptDeniedError` import.
- `packages/cli/src/logger.ts`: attach a TSDoc comment directly to the `logger` singleton export so TypeScript tooling surfaces the "import this, don't call `createLogger()`" rule (and the `MaxListenersExceededWarning` rationale behind it) on hover / completions, not just as a file-header comment.
- `voices/rag/vitest.config.ts`: stop excluding `src/stores/pgvector.ts` from coverage — the tests in `tests/stores/pgvector.test.ts` already exercise it conditionally (skipping when no Postgres is reachable), so tracking real coverage is the more accurate signal. Overall coverage remains above all `voices/*` thresholds (82.79 % lines).
- `packages/telemetry/src/exporters/otlp.ts`: replace the two `ms - seconds * 1000` subtractions with `ms % 1000` in `dateToHrTime` and in the `tuttiSpanToReadableSpan` duration split. Avoids floating-point drift when the input approaches the 53-bit safe-integer range and is marginally cheaper.

#### Security — patch four Dependabot advisories
- `fastify` → `5.8.5` in `packages/server/package.json` (direct dep). Fixes [GHSA](https://github.com/advisories) body-schema validation bypass via leading space in the `Content-Type` header (high).
- `protobufjs` → `7.5.5` via lockfile update (transitive through `@opentelemetry/auto-instrumentations-node` → `@grpc/grpc-js` → `@grpc/proto-loader`). Fixes arbitrary code execution advisory (critical).
- `hono` → `4.12.14` via lockfile update (transitive through `@modelcontextprotocol/sdk` → `@hono/node-server`). Fixes JSX attribute HTML-injection in the `hono/jsx` SSR path (moderate).
- `npm audit --audit-level=high` now reports `found 0 vulnerabilities`.

#### Fixed — typing `exit` in the REPL leaves the terminal stuck
- Typing `exit` / `quit` in `tutti-ai run` appeared to hang the shell even after the process had terminated. Root cause: readline + ora leave stdin in raw mode on exit, so the next shell prompt never draws. Fixed by routing `exit`, `quit`, SIGINT, and normal loop termination through a single `shutdown()` path that explicitly calls `process.stdin.setRawMode(false)` and `process.stdin.pause()` before `process.exit(0)`.
- Shutdown is idempotent (guarded by a `shuttingDown` flag) — a second SIGINT while the first is still cleaning up is a no-op instead of a double `Goodbye!` banner or a crash from closing an already-closed readline.

#### Added — `tutti-ai run -p "<prompt>"` one-shot non-interactive mode
- `tutti-ai run -p "hello"` (also `--prompt`) runs a single turn against the default `assistant` agent, prints the final output to stdout, and exits. Useful for scripts, CI smoke tests, and shell pipelines. Non-zero exit on error.
- Streaming is forced off in one-shot mode so only the final result reaches stdout; pino loggers are silenced so the output is clean.
- REPL setup (readline, spinner, file watcher) is entirely skipped on the one-shot path — no stdin interaction, safe to pipe.

#### Fixed — `tutti-ai info` resolves installed package versions
- `tutti-ai info` now reads `node_modules/<name>/package.json` to show the actual installed version of each `@tuttiai/*` dependency instead of echoing back the spec string (e.g. `0.18.3` instead of `*`, `^1.0.0`, or `workspace:*`). Falls back to the spec when the package isn't installed or its manifest is unreadable.
- `resolveInstalledVersion(name, spec, cwd?)` exported from `packages/cli/src/commands/info.ts` — pure helper with 4 unit tests covering installed / missing / malformed manifest / missing-version cases.

### Package versions
- @tuttiai/types — gains optional `Tool.destructive` field (additive)
- @tuttiai/core — `needsApproval` consults the `destructive` flag; `AgentRunner` forwards it at the existing gate site
- @tuttiai/cli — `tutti-ai run -p` one-shot mode; `tutti-ai info` resolves installed versions
- @tuttiai/twitter 0.1.0 (new package — 9 tools)
- @tuttiai/discord 0.1.0 (new package — 11 tools)
- @tuttiai/server — fastify 5.8.5 (security)

## [0.21.0] - 2026-04-15

Four major features landed in this milestone — each one closes a specific gap Tutti had versus the broader agent-framework ecosystem:

1. **Built-in OpenTelemetry tracing + local TUI** — every agent run, LLM call, and tool invocation is traced out of the box (no setup required), with a `tutti-ai traces` CLI and a `/traces` SSE stream for live tailing. Closes the observability gap against LangSmith / Langfuse without requiring a hosted backend.
2. **User-scoped persistent memory** — `AgentConfig.memory.user_memory` gives agents cross-session facts about an end user, auto-injected into the system prompt and optionally auto-extracted from conversation. Backed by Postgres or in-memory with a `tutti-ai memory` CLI. Unique in the TypeScript agent ecosystem.
3. **Human-in-the-loop approval flows** — `AgentConfig.requireApproval` gates specific tool calls behind operator approval via an `InterruptStore`. Server endpoints + SSE stream + `tutti-ai interrupts` TUI unblock enterprise rollouts where every outbound action must be reviewed.
4. **Golden-dataset CI regression detection (eval v2)** — `tutti-ai eval record` promotes a production session to a pinned case; `tutti-ai eval run --ci` replays every case through the agent, scores with built-in or custom scorers (exact / similarity via OpenAI embeddings / tool-sequence / custom modules), emits JUnit XML, and fails the build on drift. Unique across every agent framework we're aware of.

675 tests across the monorepo, 0 high-severity vulnerabilities, zero lint errors.

### Added — `tutti-ai eval run` CLI + CI integration
- `tutti-ai eval run [--case <id>] [--tag <tag>] [--ci] [-s <path>]` — drives every golden case through `GoldenRunner`, prints per-case verdicts, and emits a summary footer (`N passed, M failed out of X cases | avg tokens: N | total cost: $X.XX`). Subcommand of the existing `eval` group (coexists with `eval record` / `eval list` / the positional suite runner).
- `--case <id>` — filter by full id or any prefix (8-char prefixes from `eval list` work); `--tag <tag>` — filter by tag membership. Both ANDed when combined.
- Interactive rendering: green `✓ <name> — scorer:0.95, ...` on pass; red `✗ <name> — <scorer>: <detail>` on fail, optionally followed by a dim-colored 20-line unified-diff preview with a `… (N more lines)` truncation notice.
- `--ci` mode: plain one-liners `PASS|FAIL <id8> <name> [scorer:score, ...] tokens=N cost=$X.XXXX [why=<scorer>]`, no ANSI. Writes JUnit XML to `.tutti/eval-results.xml` — `<testsuites>` / `<testsuite>` / `<testcase classname="<agent_id>" name="<case name>" time="<seconds>">` with a self-closing form on pass and a `<failure message="<scorer>: <detail>" type="ScorerFailed"><![CDATA[...]]></failure>` body (scorer detail + unified diff + agent output) on fail. Attributes are XML-escaped, newlines in attributes collapse to `&#10;`, and any literal `]]>` sequence in the output is split so CDATA stays well-formed. Process exits 1 when any case fails (0 on a clean run).
- Empty-filter path short-circuits before loading the score file — so `tutti-ai eval run --case nope` doesn't explode when there's no `tutti.score.ts` yet.
- Pure logic split into `eval-run-render.ts` (case lines + summary + diff truncation + filters) and `eval-run-junit.ts` (JUnit XML builder); orchestration in `eval-run.ts` accepts optional `{ score, store, junitPath }` dependency overrides so integration tests can inject a mock provider + tmpdir store without chdir'ing or writing a score file.
- 39 unit tests total: 24 render tests (filter ANDing + id prefix matching, 20-line diff truncation with custom limits, colored interactive + plain CI line rendering, first-failing-scorer detection, summary footer with and without ANSI, avg-tokens edge case), 9 JUnit XML tests (document structure, tests/failures/time counts, passing vs failing `<testcase>` shape, attribute escaping for quote / `&` / `<` / `>` / newline, `]]>` splitting inside CDATA, empty-suite rendering), and 6 integration tests driving a real `JsonFileGoldenStore` on a tmpdir with a mock provider (stat aggregation, full JUnit XML round-trip, exit-0-signal when all pass, filter plumbing for `--case` and `--tag`, early-return when the filter matches nothing).
- `docs/examples/eval-ci.yml` — drop-in GitHub Actions workflow. Runs `tutti-ai eval run --ci` on every pull_request, uploads `.tutti/eval-results.xml` as an artifact with `if: always()` so failed runs still publish the report for the built-in reporter. Comments walk the reader through required repo secrets (`TUTTI_PG_URL` optional, `OPENAI_API_KEY` optional — similarity scorer skips cleanly when absent).

### Added — Golden eval runner + built-in scorers in `@tuttiai/core` (eval v2)
- `GoldenRunner` at `packages/core/src/eval/golden/runner.ts` — executes a `GoldenCase` against the score's provider, records the output / token count / ordered tool sequence, invokes every attached scorer, computes overall `passed` as `every(s => s.passed)`, and (optionally) persists the resulting `GoldenRun` via a `GoldenStore`. Accepts a full `ScoreConfig` rather than a standalone `AgentConfig` because running the agent needs the provider + agents map — the spec's `AgentConfig` would have been insufficient, and this is called out in the TSDoc. Also ships a functional-sugar `runGoldenCase(case, options)` wrapper.
- `ExactScorer` (`scorers/exact.ts`) — normalizes both sides (trim + lowercase + whitespace collapse) then compares. Score is `1.0` on match / `0.0` otherwise; `passed === (score === 1)`. Missing `expected_output` surfaces as `passed: false` with a detail rather than throwing.
- `SimilarityScorer` (`scorers/similarity.ts`) — cosine similarity on OpenAI embeddings (default model `text-embedding-3-small`, default threshold `0.85`). Threshold is plumbed from `ScorerRef.threshold`. When `OPENAI_API_KEY` is unset and no client is injected, the scorer returns `{ score: 0, passed: true, detail: 'skipped: OPENAI_API_KEY not set' }` so CI without OpenAI credentials doesn't fail the run. Embedding call failures surface as `passed: false` with the error in the detail. Accepts an `EmbeddingsClient` override for tests. Bundled helpers: `cosineSimilarity(a, b)`, `DEFAULT_SIMILARITY_THRESHOLD`, `DEFAULT_EMBEDDING_MODEL`.
- `ToolSequenceScorer` (`scorers/tool-sequence.ts`) — `score = matched / expected.length` where `matched` is the number of expected tools that appear in the actual sequence in the correct relative order. Extra tools between / around the expected ones are allowed (subsequence check); missing any expected tool fails. Empty expected sequence → pass. Exported `countOrderedMatches(expected, actual)` helper.
- `CustomScorer` (`scorers/custom.ts`) — dynamic-imports a user-provided `.ts` / `.js` / `.mjs` module (resolved against CWD via `pathToFileURL`) whose default export is `async function score(input, output, expected): Promise<ScoreResult>`. Load + execution errors are surfaced as `passed: false` with a detail so a broken custom scorer only fails itself, not the whole run. The module is cached after the first successful load to avoid thrashing the ESM graph.
- `resolveScorer(ref, options?)` registry — central dispatch from `ScorerRef.type` to a concrete `Scorer` instance. Plumbs `threshold` into `SimilarityScorer` only, requires non-blank `path` for `custom`, and throws loudly for unknown types rather than silently dropping the scorer.
- Unified-format text diff via the `diff` package: `computeDiff(case, actual)` produces a `createTwoFilesPatch`-style unified diff labelled `expected` / `actual` when the case has an `expected_output` that differs from the run. Exposed on `GoldenRun.diff`.
- New dep: `diff@^9.0.0` (bundled TypeScript types — no `@types/diff` needed; `9.x` carries the fix for the `parsePatch` / `applyPatch` advisory, neither of which we use). `npm audit --audit-level=high` clean.
- Re-exported from `@tuttiai/core`: `GoldenRunner`, `runGoldenCase`, `computeDiff`, `ExactScorer`, `SimilarityScorer`, `ToolSequenceScorer`, `CustomScorer`, `resolveScorer`, `normalizeForExactMatch`, `cosineSimilarity`, `countOrderedMatches`, `DEFAULT_SIMILARITY_THRESHOLD`, `DEFAULT_EMBEDDING_MODEL`, plus the option types.
- 66 unit tests across the five areas: `ExactScorer` (9 — normalization, whitespace + case handling, missing expected, empty-vs-empty), `ToolSequenceScorer` (14 including `countOrderedMatches` behaviour across identical / subsequence / out-of-order / duplicates / empty-expected), `SimilarityScorer` (14 — cosine maths, threshold plumbing, API-key skip path, custom client injection, embedding-failure handling), `CustomScorer` (6 — happy path, no-default-export, load-time throw, runtime throw, module caching, name namespacing), `resolveScorer` registry (6), and `GoldenRunner` + `computeDiff` (15 — passing + failing exact runs, diff content, tool-sequence capture, multi-scorer AND aggregation for `passed`, token accounting, persistence via the JSON file store, embeddings-client plumbing, agent-error handling, and the `runGoldenCase` sugar function).

### Added — `tutti-ai eval record` and `tutti-ai eval list` CLI commands
- `tutti-ai eval record <session-id>` — promotes a past session run to a golden eval case. Loads the session from `PostgresSessionStore` (when `TUTTI_PG_URL` is set) or from a local `.tutti/sessions/<session-id>.json` log as a forward-looking fallback; either way a clean 1-exit + hint is printed on miss. Prints a summary (id / agent / created-at / tokens / 200-char-truncated input + output / tool sequence with `→` separator), then walks enquirer prompts for case name (pre-filled with first 40 chars of input), expected output (three-way select: use actual / custom input / skip), expected tool sequence (pre-filled with the actual sequence, comma/arrow-separated editing), scorers (multiselect over `exact` / `similarity` / `tool-sequence` / `custom` — defaults are inferred from the other answers, and picking `custom` prompts for a module path), and optional comma-separated tags. Saves via `JsonFileGoldenStore` and prints `✓ Golden case saved: <name> (<id>). Run \`tutti-ai eval run\` to test against it.`.
- `tutti-ai eval list` — prints every golden case as a table: 8-char ID prefix, NAME (truncated to 36 chars), AGENT (cyan), SCORERS (comma-joined types), STATUS (`pass` green / `FAIL` red / `never` dim — derived from `latestRun(case_id)`), CREATED (`YYYY-MM-DD HH:MM` UTC). Empty state points operators at `tutti-ai eval record <session-id>`.
- Existing `tutti-ai eval <suite-file>` stays as-is; the subcommands coexist because commander's keyword dispatch wins over a positional arg whose value happens to match `record` or `list` — in practice suite files are paths (`./suites/foo.json`) so there's no collision.
- Pure rendering + extraction logic split into `eval-record-render.ts` and `eval-list-render.ts` (both under coverage); orchestration in `eval-record.ts` and `eval-list.ts` (excluded from coverage like other I/O-heavy commands).
- 42 unit tests cover session → draft extraction (first user / last assistant / tool-use ordering across assistant messages / text-block concatenation / empty session), `truncate200`, summary rendering (with and without token count, tool-sequence arrow format), default case-name derivation (including whitespace compacting), comma + arrow tool-sequence parsing, tag parsing, `buildGoldenCase` (`actual` / `custom` / `skip` expected-output modes + optional field omission for empty tags / tool-sequence, scorer passthrough including `custom` with a `path`), the confirmation line, and the list table (empty state, header layout, id truncation, scorer cell collapsing, colour-coded pass / FAIL / never statuses, timestamp format, long-name truncation).

### Added — Golden dataset storage layer in `@tuttiai/core` (eval v2)
- New `packages/core/src/eval/golden/` module — the persistence layer that eval v2 regression checks will build on. Lets teams pin production-like cases and record a scored run history so CI can detect when an agent's behaviour drifts.
- `GoldenCase` captures the input, optional `expected_output` / `expected_tool_sequence` / `expected_structured` targets, the list of `ScorerRef`s to apply, free-form `tags`, and the session the case was `promoted_from_session` (when applicable).
- `GoldenRun` captures one recorded execution of a case: `output`, `tool_sequence`, `tokens`, optional `cost_usd`, a map of per-scorer `ScoreResult` verdicts, overall `passed`, and an optional text `diff` vs `expected_output`.
- `ScorerRef` supports the built-in `exact`, `similarity`, `tool-sequence` scorer kinds plus `custom` (with a module `path`); `threshold` is interpreted per scorer.
- `GoldenStore` interface — `saveCase` / `getCase` / `listCases` / `deleteCase` + `saveRun` / `getRun` / `listRuns(case_id)` / `latestRun(case_id)`. `saveCase` and `saveRun` assign a fresh id when the caller leaves it blank; `saveCase` preserves the original `created_at` across updates; `deleteCase` cascades to the case's recorded runs. Ids follow the existing `randomUUID` convention (the spec mentioned nanoid; docstring calls out the deviation like the interrupt store does).
- `JsonFileGoldenStore` — default on-disk driver. Layout: `<basePath>/cases.json` + `<basePath>/runs/<case-id>.json`. Default `basePath` is `.tutti/golden` (resolved against CWD). Writes are atomic (staged `*.tmp` + `rename`), dates are ISO-serialised and revived on read, and a missing file reads as an empty list (no uninitialised-directory error).
- Re-exports from `@tuttiai/core`: `JsonFileGoldenStore`, `DEFAULT_GOLDEN_BASE_PATH`, and the `GoldenCase` / `GoldenRun` / `ScorerRef` / `ScoreResult` / `GoldenStore` types.
- `.gitignore` now excludes `.tutti/` by default, with an inline note that teams wanting CI regression detection must force-add `.tutti/golden/` (or un-ignore the subtree) so the pinned dataset is versioned.
- 17 unit tests cover id assignment, update-in-place, date revival across a fresh-store read, `listCases` oldest-first ordering, cascade delete, optional-field round-trips (`expected_output` / `expected_tool_sequence` / `tags` / `promoted_from_session`), `getRun` cross-case lookup, `listRuns` ordering, `latestRun` tie-breaking, and `scores` + `diff` persistence.

### Added — `tutti-ai interrupts` CLI commands
- `tutti-ai interrupts` (with no subcommand) — interactive approval TUI. Clears the screen and prints the pending table, then races keypresses against a 2-second poll timer: digit keys (1-9) open the detail view for that row, `r` forces a refresh, `q` or Ctrl+C quit. Detail view shows full metadata + pretty-printed `tool_args` and accepts `a` (approve), `d` (deny with optional enquirer-prompted reason), or `q` to go back. Raw mode is restored on every exit path including SIGINT so the user's shell is never left in a broken state. Non-TTY invocations (piped / redirected / captured in tests) fall through to the one-shot `list` view automatically.
- `tutti-ai interrupts list` — one-shot table print for scripting / CI. Columns: id (8-char prefix), session (12-char prefix), tool (cyan), args (JSON-truncated to 50 chars), age (relative time). Empty state renders "No pending interrupts.".
- `tutti-ai interrupts approve <id> [--by <name>]` — direct approve by id. 404 / 409 / 401 produce specific error messages and exit 1.
- `tutti-ai interrupts deny <id> [--reason <text>] [--by <name>]` — direct deny. Same error handling.
- `tutti-ai approve` — alias for `tutti-ai interrupts` (interactive TUI).
- All commands accept `-u, --url` (default `http://127.0.0.1:3847`, falls back to `TUTTI_SERVER_URL` env) and `-k, --api-key` (falls back to `TUTTI_API_KEY` env). Matches the existing `tutti-ai traces` CLI convention.
- Pure rendering logic split into `interrupts-render.ts` (under coverage; 98.51% lines); orchestration in `interrupts.ts` (excluded from coverage like other I/O-heavy commands).
- 27 unit tests cover the render functions plus the `list` command end-to-end against a mocked `fetch` (correct URL / method, bearer auth when `--api-key` is set, empty-state, ISO→Date revival for `requested_at`, 401 / 503 error paths).

### Added — Interrupt approval endpoints in `@tuttiai/server`
- `GET /sessions/:sessionId/interrupts` — every interrupt request for a session regardless of status, oldest first.
- `GET /interrupts/pending` — every pending request across every session. Powers monitoring dashboards.
- `POST /interrupts/:interruptId/approve` — body `{ resolved_by?: string }`. 404 on unknown id; 409 with current record in body on already-resolved; 200 with the resolved request on success. Wakes the suspended tool call in the runtime.
- `POST /interrupts/:interruptId/deny` — body `{ reason?: string; resolved_by?: string }`. Same 404/409 handling. Throws `InterruptDeniedError` into the waiting run, which the server's error handler maps to a 4xx/5xx on the original `/run` request with the denial reason in the body.
- `GET /interrupts/stream` — Server-Sent Events. Forwards every `interrupt:requested` and `interrupt:resolved` event as a JSON frame of `{ type, data: InterruptRequest }`. Fetches the full record from the store on each event so the wire shape is authoritative and matches the REST endpoints. (SSE chosen over WebSocket to match the existing `/run/stream` + `/traces/stream` transport — no new dep.)
- Every non-stream route returns 503 with a clear `interrupt_store_not_configured` error when the runtime has no store, rather than silently 404-ing forever.
- `TuttiRuntime.interruptStore` exposed as a readonly public getter so server routes and dashboards can reach it without a second injection surface.
- `InterruptStore.listBySession(session_id)` added to the interface — returns every request for a session regardless of status. Implemented by both `MemoryInterruptStore` and `PostgresInterruptStore`.
- 13 server integration tests (cross-session listing, per-session listing with mixed statuses, full end-to-end approval + denial through a real agent loop, 404 / 409 / 503 / 401 error paths, empty-body deny) plus 4 new core tests for `listBySession`.

### Added — Human-in-the-loop interrupt system in `@tuttiai/core`
- `AgentConfig.requireApproval?: string[] | "all" | false` — gate specific tool calls behind operator approval. Glob patterns (`*` is the only wildcard), `"all"` to gate every call, or `false` (default) to opt out.
- New `InterruptStore` interface with `create` / `get` / `resolve` / `listPending`. `resolve` is idempotent on already-resolved ids; `listPending` is oldest-first and optionally filtered by `session_id`.
- `MemoryInterruptStore` for dev / tests; `PostgresInterruptStore` for production on the `tutti_interrupts` table (auto-created; partial index on the pending set keeps review-queue polls fast).
- Runtime integration: when a tool call matches an agent's `requireApproval` patterns, `AgentRunner` creates an `InterruptRequest`, emits `interrupt:requested`, and suspends execution until `TuttiRuntime.resolveInterrupt(id, "approved" | "denied", options?)` is called. Approval resumes the call with the validated args (bypasses the tool-result cache so repeat calls still prompt); denial throws `InterruptDeniedError` which aborts the run with the operator's `denial_reason`.
- Approval check runs *after* Zod validation (so stored `tool_args` are the parsed shape reviewers see) and *before* cache lookup. The resolver is registered synchronously before the `interrupt:requested` event fires, so a handler that calls `resolveInterrupt` immediately still lands on a waiter.
- New `interrupt:requested` and `interrupt:resolved` events.
- New `InterruptDeniedError` in the error hierarchy (code `INTERRUPT_DENIED`; `tool_name` / `reason` / `interrupt_id` as public fields).
- 32 new tests: 13 for glob matching, 11 for `MemoryInterruptStore`, 8 end-to-end through `AgentRunner` (approval + denial + `"all"` + non-matching pass-through + `false` + missing-store error + idempotent resolve), plus 10 Postgres integration tests gated by `TUTTI_PG_URL`.

### Added — `tutti-ai memory` CLI commands
- `tutti-ai memory list --user <id>` — table of every memory for a user, sorted by `(importance DESC, created_at DESC)`. Columns: id (8-char prefix), content (truncated to 60 chars), source (green=explicit / yellow=inferred), importance (★☆☆ / ★★☆ / ★★★), created.
- `tutti-ai memory search --user <id> <query>` — query the user's memories; preserves the store's relevance ranking; header reproduces the query and pluralised result count.
- `tutti-ai memory add --user <id> <content> [--importance 1|2|3]` — manually store a memory with `source: "explicit"`. Default importance is 2.
- `tutti-ai memory delete --user <id> <memory-id>` — delete a single memory. `--user` is required for symmetry / accident-prevention even though the store keys on id alone.
- `tutti-ai memory clear --user <id>` — counts first, then prompts via Enquirer ("Delete all N memories for user <id>?"); cancels on no.
- `tutti-ai memory export --user <id> [--format json|csv] [-o <path>]` — JSON (pretty-printed) or RFC-4180-ish CSV (tags joined with `;`). Streams to stdout when `--out` is omitted so output can be piped to `jq` / `xsv`.
- All commands resolve the store the same way as the runtime: `TUTTI_PG_URL` → `PostgresUserMemoryStore`; otherwise warn loudly ("memories are ephemeral; this command will appear to do nothing useful") and fall back to `MemoryUserMemoryStore`.
- Pure rendering logic split into `memory-render.ts` (under coverage); orchestration in `memory.ts` (excluded from coverage like other I/O-heavy commands).
- 21 unit tests cover star bars, list table (header / empty state / sort order / truncation / source colours / star bars), search rendering (query header / pluralisation / order preservation / empty state), confirmation lines, JSON export, and CSV export (RFC-4180 escaping / tag joining / empty fields / header-only).

### Added — User memory wired into the agent runtime
- `AgentRunner.run()` and `TuttiRuntime.run()` accept a 4th `options?: AgentRunOptions` argument carrying `user_id` (and `session_id` as the design-time migration target). Positional `session_id` still accepted for back-compat; positional wins on conflict.
- **Injection:** when `user_id` is set AND the agent has `memory.user_memory` configured, `UserMemoryStore.search(user_id, input, inject_limit)` runs once before the first turn and the results are appended to the system prompt as a `What I remember about you:\n- ... [importance: high|normal|low]` section. Search failures are logged and non-fatal — the run continues with no injected memories.
- **Tool-context binding:** `ToolContext.user_memory.remember(content, options?)` is exposed to tool code with `user_id` bound implicitly. Stores with `source: "explicit"` and `importance: 3` by default (deliberate intent), overridable via the options bag. `ToolContext.user_id` also surfaces the active end-user id for tools that need it directly.
- **Auto-infer:** when `agent.memory.user_memory.auto_infer === true`, after the run completes the runtime sends the last 10 messages with the spec's extraction prompt, parses the response (tolerates code-fenced JSON / leading prose), and stores each fact with `source: "inferred"`, `importance: 2`. Failures at every layer (LLM call, JSON parse, individual store write) are logged and swallowed — auto-infer is best-effort.
- `TuttiRuntime.setUserMemoryStore(agent_name, store)` lets callers inject a custom store (e.g. a metrics-wrapped backend) without going through the per-agent `createUserMemoryStore` factory.
- `ToolContext` extended with optional `user_memory?: UserMemoryToolHelpers` and `user_id?: string`. New `UserMemoryToolHelpers` interface in `@tuttiai/types`.
- 15 integration tests cover injection (presence + format + position + limit + the off-paths), the tool-context `remember` helper (defaults + every option + absence when `user_id` is unset), and auto-infer (extraction prompt + storage attributes + JSON tolerance + every failure mode).

### Added — User memory backends in `@tuttiai/core`
- `MemoryUserMemoryStore` — `Map<user_id, UserMemory[]>` backend for dev / tests / ephemeral demos. Substring search ranked by `importance DESC, created_at DESC`; bumps `last_accessed_at` on every hit; per-user cap (default 200) evicts the worst memories first (lowest `importance`, then oldest within that band — including just-stored memories that rank lowest). **Documented as dev-only — no encryption, no persistence, no access control beyond `user_id` keying.**
- `PostgresUserMemoryStore` — production backend on the `tutti_user_memories` table (created on first use, idempotent, table name validated against `^[a-z_][a-z0-9_]*$`). Trigram detection runs once at bootstrap via `pg_extension WHERE extname = 'pg_trgm'`; if available, search uses the `%` operator + `similarity()` ranking; falls back to `ILIKE`. Every `store()` call fires (and does not await) a sweep that deletes globally-expired rows + an `enforceCap` pass that trims back to `max_memories_per_user`. In-band expiry filtering on `search` / `list` / `get` so reads stay correct even when sweeps lag.
- `createUserMemoryStore(config)` factory dispatches on `config.store` (`"memory"` / `"postgres"`); reads `TUTTI_PG_URL` for the Postgres backend with a friendly error when missing.
- New exports from `@tuttiai/core`: `MemoryUserMemoryStore`, `PostgresUserMemoryStore`, `createUserMemoryStore`, `DEFAULT_MAX_MEMORIES_PER_USER`, plus the option types and the design types from the previous commit.
- 28 unit tests cover the in-memory backend end-to-end. 16 integration tests cover the Postgres backend, gated by `TUTTI_PG_URL` (skip cleanly without it, exactly like the existing checkpoint integration suite).

### Added — Span exporter pipeline in `@tuttiai/telemetry`
- New `packages/telemetry/src/exporters/` module — pluggable `SpanExporter` interface (`export(span)` / `flush()` / `shutdown()`). Contract: never throws, fire-and-forget; concrete exporters buffer + flush asynchronously.
- `OTLPExporter` — buffered, retry-aware OTLP/HTTP JSON exporter for Jaeger, Datadog, Honeycomb, and any OTLP collector. Flushes on size (default 100 spans) or interval (default 5 s); 3 retries with 1s/2s/4s exponential backoff on network errors and 5xx; 4xx is permanent and dropped. Concurrent flush coalescing prevents double-POST. `unref()` on the timer so the exporter never keeps the process alive. Uses `JsonTraceSerializer` from `@opentelemetry/otlp-transformer` via a `TuttiSpan → ReadableSpan` adapter (UUID → 32-char trace id, first 16 hex chars → span id).
- `JsonFileExporter` — newline-delimited JSON file exporter. Single append-mode `WriteStream` opened lazily on first write; one JSON object per line with `Date` fields serialised as ISO strings. Useful for offline analysis (`jq`, DuckDB) and CI eval artefacts.
- `configureExporter(exporter | undefined)` — hooks the singleton tracer's subscribe API and forwards every emitted span. Returns a teardown function. Calling with a new exporter when one is attached shuts the prior one down cleanly. `getActiveExporter()` for diagnostics.
- New deps in `@tuttiai/telemetry`: `@opentelemetry/api`, `@opentelemetry/core`, `@opentelemetry/resources`, `@opentelemetry/sdk-trace-base`, `@opentelemetry/otlp-transformer`. Previously zero-dep.

### Added — Score-level exporter configuration
- `TelemetryConfig.otlp?: { endpoint: string; headers?: Record<string,string> }` — auto-installs an `OTLPExporter` at runtime construction.
- `TelemetryConfig.jsonFile?: string` — auto-installs a `JsonFileExporter` writing to the given path.
- `TelemetryConfig.disabled?: boolean` — short-circuits the exporter pipeline entirely; wins over score-file `otlp` / `jsonFile` and the env vars below.
- `TUTTI_OTLP_ENDPOINT` env var → installs `OTLPExporter`. Beats score-file config so operators can override without editing the score.
- `TUTTI_TRACE_FILE` env var → installs `JsonFileExporter`. Same precedence rules.
- `TuttiRuntime.shutdown()` — drains buffered spans before process exit. Long-running processes (servers, schedulers) should call this on SIGTERM.
- The new fields are independent of the existing `enabled`/`endpoint`/`headers` (those still gate the OpenTelemetry SDK auto-instrumentation; the new fields gate the in-process `TuttiSpan` exporter pipeline).

### Added — `tutti-ai traces` CLI commands
- `tutti-ai traces list` — table of the last 20 traces (most recent first) with columns: trace id (8-char prefix), agent id, started at, duration, status, total tokens, cost.
- `tutti-ai traces show <trace-id>` — full span tree as an indented hierarchy with kind icons (▶ agent, ◆ llm, ⚙ tool, 🛡 guardrail, 💾 checkpoint), chalk colors (green=ok, red=error, yellow=running), and a summary footer (token total, cost, root-span wall time).
- `tutti-ai traces tail` — live SSE tail; each span prints as it opens and as it closes. Ctrl+C to exit.
- All three subcommands accept `--url` (default `http://127.0.0.1:3847`, falls back to `TUTTI_SERVER_URL`) and `--api-key` (falls back to `TUTTI_API_KEY`). Friendly errors on 401, 404, and connection failures.
- Pure rendering logic split into `traces-render.ts` (under coverage); orchestration in `traces.ts` (excluded from coverage like other I/O-heavy commands).
- 13 unit tests covering empty state, table headers, ordering, 20-row limit, status colors, em-dashes for missing fields, indented tree, transitive nesting, footer summary, error surfacing, running-state rendering, span-kind icons, indent math.

### Added — `/traces` route family in `@tuttiai/server`
- `GET /traces` — last 20 trace summaries from the in-process `getTuttiTracer()` singleton.
- `GET /traces/:id` — every span belonging to one trace; 404 when unknown. `Date` fields serialise as ISO strings for stable JSON round-trips.
- `GET /traces/stream` — Server-Sent Events; subscribes to `getTuttiTracer().subscribe()` on connect, unsubscribes on socket close. Each span pushed twice (once on open with `status: "running"`, once on close with `ok` / `error`).
- All three endpoints inherit the existing bearer-token auth middleware.

### Added — Span retrieval helpers in `@tuttiai/telemetry`
- `TuttiTracer.getAllSpans(): TuttiSpan[]` — defensive copy of every span in the ring buffer, in insertion order. Lets exporters / UIs render a list of recent traces without having to know trace ids in advance.
- `buildTraceSummaries(spans, limit?): TraceSummary[]` — groups raw spans by `trace_id`, derives root-span metadata (agent id, status, duration, started_at), aggregates `llm.completion` token + cost data. Skips orphan fragments where the root has been evicted from the ring buffer. Sorts most-recent-first; trims to `limit` (default 20).
- `TraceSummary` type re-exported from `@tuttiai/core`.

### Added — Per-run cost estimation in `@tuttiai/telemetry`
- `MODEL_PRICES` table seeded with public USD-per-1M-token rates for `gpt-4o`, `gpt-4o-mini`, `claude-opus-4`, `claude-sonnet-4`, `claude-haiku-3-5`, `gemini-2-0-flash`. Frozen — mutate via `registerModelPrice(model, inputPer1M, outputPer1M)`.
- `estimateCost(model, promptTokens, completionTokens): number | null` — model-aware cost calculator. Returns `null` for unregistered models so callers can detect missing pricing rather than silently falling back to zero.
- `getRunCost(traceId, tracer?): RunCost` — aggregates every `llm.completion` span in a trace. Returns `{ prompt_tokens, completion_tokens, total_tokens, cost_usd }`. `cost_usd` is `null` only when *no* span had a known cost; mixed runs return the partial sum of known costs. Defaults to the singleton tracer.
- `getTuttiTracer()` singleton accessor moved into `@tuttiai/telemetry` (was in core). Core now re-exports — same instance is shared across packages.
- Per-call `cost_usd` is automatically recorded on every `llm.completion` span by the runtime's instrumentation.
- Per-run `cost_usd` is automatically attached to `AgentResult.usage` so consumers get cost data without importing `@tuttiai/telemetry` directly.
- `TokenUsage.cost_usd?: number` (optional addition, non-breaking).
- `MODEL_PRICES`, `estimateCost`, `getRunCost`, `registerModelPrice`, `ModelPrice`, `RunCost` re-exported from `@tuttiai/core`.
- 15 new unit tests in `cost.test.ts`, 3 new integration tests in `telemetry-integration.test.ts`.

### Added — `@tuttiai/telemetry@0.1.0` (in-process span tracer)
- New `packages/telemetry` package — zero runtime deps beyond Node built-ins. Exports `TuttiTracer`, `TuttiSpan`, `TuttiSpanAttributes`, `SpanKind`, `SpanStatus`, `GuardrailAction`.
- `TuttiTracer` class: `startSpan(name, kind, attributes?, parent_span_id?)`, `endSpan(span_id, status, extra_attributes?, error?)`, `getTrace(trace_id)`, `subscribe(cb)`. Bounded ring buffer (default 1000 spans, configurable via `max_spans`).
- Span tree: child spans inherit `trace_id` from a known parent; orphan parents get a fresh trace id. Subscriber exceptions are isolated so a noisy listener can't break the agent loop.
- 19 unit tests, 100% coverage on `tracer.ts`.

### Added — Automatic agent runtime tracing in `@tuttiai/core`
- New `@tuttiai/telemetry` workspace dep. Every agent run now emits a span tree with zero user configuration.
- Spans emitted: `agent.run` (root, with `agent_id` / `session_id` / `model`), `llm.completion` (per provider call, with `prompt_tokens` / `completion_tokens` / `total_tokens`), `tool.call` (with `tool_name` / `tool_input` / `tool_output`), `guardrail` (around `beforeRun` and `afterRun` with `guardrail_action`: `pass` / `redact` / `block`), `checkpoint` (around durable save/restore).
- Parent span propagation via `AsyncLocalStorage` — concurrent runs stay isolated, every nested span has the correct `parent_span_id`.
- Existing OpenTelemetry spans are preserved alongside the new in-process tracer (dual emission for back-compat).
- New exports: `getTuttiTracer()` (singleton accessor), `getCurrentTraceId()`, `getCurrentSpanId()`. The canonical `TuttiTracer` class and span types are re-exported from `@tuttiai/telemetry`.
- `AgentResult.trace_id` (optional) — set on every successful run, lets callers retrieve the full trace via `getTuttiTracer().getTrace(trace_id)`.
- 12 new integration tests covering span emission, nesting, attributes, trace propagation, guardrail action recording, concurrent-run isolation, and subscriber error isolation.

### Breaking
- The `TuttiTracer` re-export from `@tuttiai/core` is now the `TuttiTracer` *class* from `@tuttiai/telemetry`, not the previous OpenTelemetry-wrapper *object*. Callers using `TuttiTracer.agentRun(...)` / `.llmCall(...)` / `.toolCall(...)` directly should switch to `getTuttiTracer()` for the singleton instance, or rely on the automatic tracing now built into `AgentRunner`.

### Package versions
- `@tuttiai/types` 0.9.0
- `@tuttiai/telemetry` 0.2.0
- `@tuttiai/core` 0.18.0
- `@tuttiai/server` 0.2.0
- `@tuttiai/cli` 0.17.0

## [0.20.0] - 2026-04-14

Four major features: graph-based routing, input/output guardrails, native scheduling, and time-travel debugging. 398 tests across the monorepo.

### Added — TuttiGraph (graph-based agent routing)
- `TuttiGraph` execution engine with `run()` and `stream()` — linear chains, conditional branching (first-match edge evaluation), loop edges with per-node visit cap (`max_node_visits`, default 5, throws `GraphCycleError`), and parallel forks via `GraphEdge.parallel` with `GraphNode.merge` join points. Shared Zod-validated state with `state_update` shallow-merge.
- `defineGraph(entrypoint)` fluent DSL builder — `.node()`, `.edge()`, `.state()`, `.build()` chain for constructing `GraphConfig` in score files.
- `renderGraph(config)` — self-contained HTML page with D3-force interactive SVG and static `<noscript>` fallback. `graphToJSON(config)` for API serialisation.
- Server `GET /graph` endpoint on `@tuttiai/server` when `ServerConfig.graph` is provided.
- Graph events: `node:start`, `node:end`, `edge:traverse`, `state:update`, `graph:start`, `graph:end`.
- Graph errors: `GraphValidationError`, `GraphCycleError`, `GraphStateError`, `GraphDeadEndError`.

### Added — Guardrails (input/output safety)
- `AgentConfig.beforeRun` and `AgentConfig.afterRun` hooks — modify text, pass through, or throw `GuardrailError` to abort.
- Three built-in factories: `profanityFilter()` (word-list replacement), `piiDetector("redact" | "block")` (email, phone, SSN, credit card regex), `topicBlocker(topics)` (cosine-similarity blocking).
- `GuardrailError` error class with `GUARDRAIL_BLOCKED` code.

### Added — Structured output
- `AgentConfig.outputSchema` (Zod schema) + `AgentConfig.maxRetries` (default 3). Appends JSON-schema instruction to system prompt, validates final output, retries on parse failure.
- `AgentResult.structured` populated on success. `StructuredOutputError` thrown after exhausted retries.

### Added — Scheduled agents
- `SchedulerEngine` with `schedule()`, `trigger()`, `start()`, `stop()`. Cron expressions (via `node-cron`), interval shorthand (`"1h"`, `"30m"`), and one-shot ISO datetime triggers.
- `max_runs` auto-disables after N runs. Store backends: `MemoryScheduleStore` (dev), `PostgresScheduleStore` (production, table: `tutti_schedules`).
- Events: `schedule:triggered`, `schedule:completed`, `schedule:error`.
- `AgentConfig.schedule` field and `AgentScheduleConfig` type.
- CLI: `tutti-ai schedule [score]` daemon, `tutti-ai schedules list|enable|disable|trigger|runs` management.

### Added — Time-travel debugging
- `tutti-ai replay <session-id>` — interactive REPL for navigating session history from PostgreSQL.
- Commands: `list`, `show <n>`, `next`/`prev`, `inspect`, `replay-from <n>` (re-run with original or new input), `export json|md`.

### Package versions
- `@tuttiai/types` 0.9.0
- `@tuttiai/core` 0.14.0
- `@tuttiai/cli` 0.13.0

## [0.19.0] - 2026-04-14

Three new packages: REST API server, web search voice, and code execution sandbox.
172 new tests. Docker deployment support. `tutti-ai serve` CLI command.

### Added — `@tuttiai/sandbox@0.1.0` (code execution voice)
- New `voices/sandbox` package — 4 tools: `execute_code`, `read_file`, `write_file`, `install_package`.
- `SandboxConfig`: `{ allowed_languages?, allowed_packages?, timeout_ms?, max_file_size_bytes?, env?, install_timeout_ms? }`.
- `allowed_languages` restricts the `execute_code` Zod enum at construction time — disallowed languages are rejected by schema validation before execution.
- `max_file_size_bytes` (default 1 MB) — `write_file` rejects content exceeding the limit.
- Per-session filesystem sandbox: creates `/tmp/tutti-sandbox/{session_id}/` on `setup()`, deletes on `teardown()`. `SandboxEscapeError` for `../../` traversal; error message never leaks host paths.
- `install_package(name, manager?)`: `npm --prefix` or `pip --target` into sandbox. Optional `allowed_packages` allowlist. Shell metachar validation.
- Core executor: `child_process.spawn` with `detached: false`, SIGKILL on timeout, `.mts` extension for TypeScript ESM, ANSI stripping, 10 KB truncation, path redaction.
- E2E test: write → execute TypeScript Fibonacci → read output file → assert contains 55.
- 67 unit tests across 6 files covering all languages, timeout, truncation, path traversal, file size limits, language restrictions, sandbox lifecycle, and end-to-end Fibonacci.

### Added — `@tuttiai/web@0.1.0` (web voice)
- New `voices/web` package — gives agents 3 tools: `web_search`, `fetch_url`, `fetch_sitemap`.
- `WebVoiceConfig` — `{ provider?, cache?, max_results?, rate_limit?, timeout_ms? }`. Provider accepts `"brave" | "serper" | "duckduckgo"` string or a custom `SearchProvider` instance. `max_results` sets the default result count for `web_search` (1–20, default 5).
- `web_search` tool: three provider backends (Brave, Serper, DuckDuckGo) with auto-selection, normalised `SearchResult[]` output, graceful error handling, configurable `timeout_ms` (default 5s).
- `fetch_url` tool: fetches a URL with 10s timeout, detects content type. HTML → readable text via `@mozilla/readability` + `linkedom`. JSON → pretty-printed. Text/markdown → as-is. Truncated to ~8 000 tokens.
- `fetch_sitemap` tool: fetches sitemap.xml, parses `<loc>` entries from both `<urlset>` and `<sitemapindex>` formats. Appends `/sitemap.xml` to bare URLs.
- In-memory LRU cache: 500 entries max, 10 min TTL search, 30 min TTL fetch/sitemap. All three tools cache results by SHA-256 key.
- Per-tool rate limiting via sliding-window counter: `rate_limit: { per_minute: N }` returns `is_error: true` when budget exceeded.
- SSRF guard: rejects loopback, private-range, non-http(s) URLs.
- 63 unit tests across 5 files covering all providers, factory, all three tools, caching, truncation, rate limiting, error handling, and SSRF protection.

### Added — `@tuttiai/cli@0.11.0` `tutti-ai serve` command
- New `tutti-ai serve [score]` command starts the HTTP server from a score file.
- Options: `--port` (default 3847), `--host` (default 0.0.0.0), `--api-key`, `--agent`, `--watch`.
- Prints startup banner with server version, score name, agent, and endpoint list.
- `--watch` mode: ReactiveScore hot-reloads the score on file changes; the server is closed and restarted with the new config while preserving the in-memory session store.
- Graceful shutdown on SIGINT/SIGTERM: Fastify connection draining finishes in-flight requests before exit.
- CLI README updated with full usage guide, environment variable reference, and example curl commands for every endpoint.

### Added — Docker & deployment
- Multi-stage `Dockerfile` (Node 20 Alpine): builder → deps → runner. Runs as non-root user `tutti` (uid 1001). HEALTHCHECK via `wget` every 30s against `/health`. ~333MB final image.
- `packages/server/src/start.ts` — standalone entry point for Docker; reads all config from env vars (`TUTTI_PROVIDER`, `TUTTI_MODEL`, `TUTTI_SYSTEM_PROMPT`, `TUTTI_AGENT_NAME`, `TUTTI_PORT`, `TUTTI_HOST`). Built as `dist/start.js` alongside the library.
- `docker-compose.yml` — three services (`tutti`, `postgres` via pgvector/pgvector:pg16, `redis:7-alpine`) on a shared `tutti-net` network with persistent volumes.
- `.env.example` — documents all environment variables.
- `.dockerignore` — excludes node_modules, dist, .git, docs, examples, coverage.
- `scripts/deploy/railway.json` — one-click Railway deploy config.
- `scripts/deploy/render.yaml` — one-click Render deploy config.
- README "Deploy in 60 Seconds" section with docker-compose quick-start.

### Added — `@tuttiai/server@0.1.0` (REST API)
- New `packages/server` package — the HTTP surface for `tutti-ai serve`.
- `createServer(config: ServerConfig): FastifyInstance` builds a Fastify 5 app with bearer-token auth, four REST endpoints, and Fastify-native JSON Schema validation.
- `ServerConfig` accepts a pre-built `TuttiRuntime` + `agent_name` (was `agent_config`), plus `port` (default 3847), `host` (127.0.0.1), optional `api_key` (falls back to `TUTTI_API_KEY`), optional `rate_limit`, and `timeout_ms` (default 120s).
- **`POST /run`** — run agent to completion; returns `{ output, session_id, turns, usage, cost_usd, duration_ms }`. Returns 504 with partial output on timeout.
- **`POST /run/stream`** — SSE endpoint emitting `turn_start`, `tool_call`, `tool_result`, `content_delta`, `turn_end`, `run_complete`, and `error` events. Uses PassThrough stream for inject()-compatible testing.
- **`GET /sessions/:id`** — returns session conversation history with timestamps.
- **`GET /health`** — returns `{ status, version, uptime_s }`.
- `src/middleware/auth.ts` — constant-time bearer-token verification; `/health` on public-paths allowlist; fail-closed when no key is configured.
- `src/middleware/rate-limit.ts` — `@fastify/rate-limit` wrapper; 60 req/min per API key by default; configurable via `ServerConfig.rate_limit: { max, timeWindow }`; `/health` exempted; 429 with `{ error, retry_after_ms, request_id }`.
- `src/middleware/cors.ts` — `@fastify/cors` wrapper; origins from `ServerConfig.cors_origins` → `TUTTI_ALLOWED_ORIGINS` env → `"*"` fallback; allows `Authorization` + `Content-Type` headers.
- `src/middleware/errors.ts` — global Fastify error handler; maps TuttiError subtypes to HTTP status codes (`AuthenticationError→401`, `AgentNotFoundError→404`, `PermissionError→403`, `ToolTimeoutError→504`, `BudgetExceededError→402`); hides stack traces in production; logs 5xx with request ID.
- `src/middleware/request-id.ts` — attaches `x-request-id` header to every response; echoes client-provided ID or generates UUID v4.
- `src/cost.ts` — Sonnet-class fallback cost estimator matching `agent-router.ts`.
- `createServer` is now async (required for Fastify plugin `register()` awaiting).
- 42 integration tests across 8 files covering all endpoints, middleware layers, auth, validation, timeout, SSE parsing, error mapping, CORS, rate limiting, and request ID propagation.

## [0.18.0] - 2026-04-13

### Added — `@tuttiai/cli@0.10.0` (hot reload)
- Add `--watch` / `-w` flag to `tutti-ai run` for hot reload on score file changes.
- New `ReactiveScore` wrapper (chokidar-backed, 200ms debounce) watches the score file plus its parent directory tree (excluding `node_modules`, `dist`, dotfiles). ESM cache is bypassed per reload via `?t=<timestamp>` cache-busting.
- Turn-boundary guarantee: reloads never interrupt a mid-tool-call. The REPL checks `reactive.pendingReload` at the top of each loop iteration and swaps the runtime only between turns.
- Session continuity: conversation `session_id` survives reloads — the REPL builds an `InMemorySessionStore` up front and reuses it across runtime swaps via the new `TuttiRuntimeOptions.sessionStore` override.
- Syntax-error recovery: a failed reload leaves `reactive.current` pointing at the last-known-good score, logs the error, and the REPL keeps running.
- Scope trade-offs documented in the README: directory-tree watch (not a resolved import graph — follow-up), full runtime rebuild on any change (in-runtime caches reset; conversation history survives via the shared session store).
- Adds `chokidar@5.0.0` as an exact-pinned CLI dependency.

### Added — `@tuttiai/core@0.11.0` and `@tuttiai/cli@0.9.0` (durable execution)

**Core**
- Add durable execution with checkpoint persistence via Redis and PostgreSQL.
- `CheckpointStore` interface with `save` / `loadLatest` / `load` / `delete` / `list`, plus three implementations:
  - `MemoryCheckpointStore` (test-only — nested Map with structuredClone on save/load).
  - `RedisCheckpointStore` (ioredis 5.10.1; `tutti:checkpoint:{session_id}:{turn}` + `:latest` pointer; pipeline-based save with `EX` TTL; `SCAN` for list/delete; per-command error checking on `pipeline.exec`).
  - `PostgresCheckpointStore` (pg 8.20.0; lazy `CREATE EXTENSION` not needed — uses a plain JSONB column; auto-creates `tutti_checkpoints` + session/expires indexes on first use; transactional UPSERT with global-expiry sweep and per-session trim to the 10 most-recent turns).
- `createCheckpointStore(config: AgentDurableConfig)` factory dispatching on `config.store`, reading `TUTTI_REDIS_URL` / `TUTTI_PG_URL` via `SecretsManager.optional`.
- `AgentConfig.durable?: boolean | AgentDurableConfig` — per-agent opt-in. `AgentDurableConfig` carries `{ store: "redis" | "postgres" | "memory", ttl?: number }` (default 604800 s = 7 days). Exported from `@tuttiai/types`.
- `AgentRunner` integration: on entry, if `durable` is truthy and `loadLatest` returns a mid-cycle checkpoint (`state.awaiting_tool_results === true`), restore messages + turn counter + token usage and emit `checkpoint:restored`. At the bottom of the tool-use branch, build a `Checkpoint` and `save()` it; emit `checkpoint:saved`. Save failures log at error but don't abort the run — durability is best-effort per turn. A narrow try/catch around the agentic loop logs the last checkpointed turn on crash, then rethrows.
- `TuttiRuntime` constructor now accepts an optional `TuttiRuntimeOptions { checkpointStore? }` as a second argument (backwards-compatible — `new TuttiRuntime(score)` still works). New `runtime.sessions` getter for id-specific session seeding. `InMemorySessionStore` gains a non-interface `save(session)` method for the same reason.
- Two new `TuttiEvent` variants: `checkpoint:saved` and `checkpoint:restored`, both `{ session_id, turn }`.
- Tests: 18 unit tests for `MemoryCheckpointStore`, 6 factory unit tests, 7 Redis integration + 9 Postgres integration (`describe.skip` without `TUTTI_REDIS_URL` / `TUTTI_PG_URL`), plus constructor-level unit tests that always run. 1 new end-to-end integration test exercising crash-and-resume through the `AgentRunner`. Full core suite: 285 passing / 14 skipped.

**CLI**
- Add `tutti-ai resume <session-id>` command for resuming crashed sessions.
- Options: `--store redis|postgres` (default `redis`), `-s/--score`, `-a/--agent`, `-y/--yes`.
- Flow: load the score, validate API keys, resolve the target agent (explicit → `score.entry` → first key), load the checkpoint via `createCheckpointStore`, print a summary (session_id, last turn, timestamp, first 3 messages), prompt `Resume from turn N? (y/n)`, then hand off to `TuttiRuntime` (with the checkpoint store attached and the session pre-seeded) which triggers the `AgentRunner` resume path.
- Progress UX mirrors `run` plus two new lines on `checkpoint:restored` and `checkpoint:saved` events.
- README updated with env setup, full flag table, and a crash-and-resume walkthrough.

**Dependencies**
- New: `ioredis@5.10.1` (exact-pinned as a DB client per the security policy).

### Added — `@tuttiai/rag@0.1.0` (new voice)
- Add RAG voice with document ingestion, semantic search, hybrid search, and HyDE query expansion.
- Document ingestion from local paths, HTTP(S) URLs, and GitHub blob URLs (with PDF, Markdown, and plain-text parsers; SSRF-guarded network I/O).
- Three chunking strategies: `fixed` (tokens + overlap), `sentence`, `paragraph`.
- Three embedding providers — `OpenAIEmbeddingProvider` (`text-embedding-3-small`, batched ≤2048), `AnthropicEmbeddingProvider` (Voyage AI `voyage-3-lite`), `LocalEmbeddingProvider` (Ollama-compatible `/api/embeddings`). Every provider retries on 408/429/5xx with exponential backoff and returns L2-normalised vectors.
- Two vector stores — `MemoryVectorStore` (brute-force cosine, event-loop yielding every 1000 chunks) and `PgVectorStore` (pgvector; auto `CREATE EXTENSION vector` + table on first use; `<=>` ranking, JSONB `@>` filters).
- `SearchEngine` composing semantic search, optional HyDE query rewriting (via an injected `LlmFn`), BM25 keyword retrieval (`wink-bm25-text-search`), and Reciprocal Rank Fusion at k=60 for hybrid ranking.
- Four tools: `ingest_document`, `search_knowledge`, `list_sources`, `delete_source`.
- 90 unit/integration tests + 1 end-to-end test (pg integration skips when `RAG_PG_URL` is unset).

### Security
- **Cache poisoning prevention** — `ToolCache` keys are now scoped by `agent_name`, so a tool result cached by Agent A can no longer be consumed by Agent B. Agents sharing a name still share the cache (same trust domain).
- **EventBus handler isolation** — a throwing or rejecting event subscriber no longer crashes the agent run. Exceptions are logged at `warn` and sibling handlers keep firing.
- **Tool-call timer leak fixed** — `executeWithTimeout` now clears its watchdog `setTimeout` on the happy path instead of leaking a handle for the full `tool_timeout_ms` window after each successful tool call.

### Added
- 11 new tests — cache agent-scoping, `ttl_ms: 0`, `runParallel` with a single input, all-agents-fail, `parallel:complete` excludes failed agents, non-Error rejection, empty `agents[]` at construction time, EventBus handler-isolation (3 tests), and a regression guard for the timer leak.

### Docs
- Registered `guides/tool-caching` in the Starlight sidebar (was unreachable via nav).
- `api/overview.mdx` — `AgentRouter.runParallel` / `runParallelWithSummary` signatures, `ParallelAgentResult` / `ToolCache` / `AgentCacheConfig` / `ParallelEntryConfig` types, and the `TuttiRuntime.toolCache` field.
- `getting-started/core-concepts.mdx` — all v0.17 events (`cache:*`, `parallel:*`, `hitl:*`), a Tool Result Caching section, and a Parallel Execution section.

### Published
- `@tuttiai/core@0.11.0` — durable execution (Redis + Postgres checkpoint stores, `AgentRunner` integration, `TuttiRuntimeOptions`, checkpoint events).
- `@tuttiai/cli@0.10.0` — `tutti-ai resume <session-id>` + `--watch` / `-w` hot reload.
- `@tuttiai/rag@0.1.0` — new voice: ingestion, semantic + BM25 hybrid search with RRF fusion, optional HyDE, pgvector backend.

### Not republished
- `@tuttiai/types` — `AgentDurableConfig`, `AgentConfig.durable`, and the `checkpoint:saved` / `checkpoint:restored` event variants were added to the types package but no new version was cut. `@tuttiai/core@0.11.0` bundles these declarations inline via `tsup`'s DTS pipeline, so consumers importing from `@tuttiai/core` see the new shape correctly. Users importing directly from `@tuttiai/types` will see the v0.7.0 shape until a `0.8.0` republish lands.

## [0.17.0] - 2026-04-13

### Added
- Tool result caching: `ToolCache` interface + `InMemoryToolCache` (sha256 keys, 5-minute default TTL, 1000-entry LRU eviction); per-agent opt-in via `AgentConfig.cache` (`{ enabled, ttl_ms?, excluded_tools? }`); `TuttiRuntime` attaches an `InMemoryToolCache` by default, exposed as `runtime.toolCache`
- Built-in write-tool exclusion — `write_file`, `delete_file`, `move_file`, `create_issue`, `comment_on_issue` are never cached regardless of config (exported as `DEFAULT_WRITE_TOOLS`)
- New events: `cache:hit` and `cache:miss` (`{ agent_name, tool }`)
- `AgentRouter.runParallel(inputs, options?)` — fan out to multiple agents simultaneously with `Promise.all`; each agent gets its own session; failures are surfaced as synthetic `[error]` results so one failure never blocks the others; `options.timeout_ms` races each agent and cancels stragglers
- `AgentRouter.runParallelWithSummary(inputs, options?)` — same, but returns a full `ParallelAgentResult` (per-agent map + merged output + `total_usage`, `total_cost_usd`, `duration_ms`)
- `ParallelEntryConfig` (`{ type: 'parallel'; agents: string[] }`) accepted as `ScoreConfig.entry` — declarative fan-out; `router.run(input)` dispatches the input to every listed agent simultaneously and returns a merged `AgentResult`
- `ParallelAgentResult` type in `@tuttiai/types`
- New events: `parallel:start` (`{ agents }`) and `parallel:complete` (`{ results }`)
- Example: `examples/parallel-test.ts` — two analysts running simultaneously
- Docs: `docs/guides/tool-caching.mdx` + updated `docs/guides/multi-agent.mdx`

### Changed
- `ScoreConfig.entry` type widened to `string | ParallelEntryConfig` (backwards compatible — string form behaves identically)

### Published
- `@tuttiai/types@0.7.0`
- `@tuttiai/core@0.10.0`
- `tutti-ai@0.11.0`

## [0.16.0] - 2026-04-12

### Added
- 5 project templates: `minimal`, `coding-agent`, `research-agent`, `qa-pipeline`, `dev-team`
- `tutti-ai init --template <id>` flag for direct template selection
- Interactive template picker when no `--template` flag provided
- `tutti-ai templates` command listing all templates with descriptions
- Evaluation framework: `EvalCase`, `EvalAssertion`, `EvalResult`, `EvalReport` types
- 7 assertion types: `contains`, `not_contains`, `matches_regex`, `tool_called`, `tool_not_called`, `turns_lte`, `cost_lte`
- `EvalRunner` — runs suites against a score, checks all assertions, tracks cost
- Report formatters: `printTable` (stdout), `toJSON` (CI), `toMarkdown` (PR comments)
- `tutti-ai eval <suite.json>` command with `--ci` flag (exits 1 on failure)

### Published
- `@tuttiai/core@0.9.0`
- `@tuttiai/cli@0.8.0`
- `tutti-ai@0.10.0`

## [0.15.0] - 2026-04-12

### Added
- Human-in-the-loop: `request_human_input` built-in tool
- `allow_human_input` field on `AgentConfig` (default: false)
- HITL events: `hitl:requested`, `hitl:answered`, `hitl:timeout`
- `TuttiRuntime.answer(sessionId, answer)` API for non-CLI integrations
- CLI REPL shows yellow HITL prompt with numbered options
- `TuttiHooks` lifecycle interface with 6 hook points
- `HookContext` with agent_name, session_id, turn, metadata
- Global hooks on `ScoreConfig.hooks`, per-agent hooks on `AgentConfig.hooks`
- Hook errors caught and logged — never crash the agent
- Built-in factory: `createLoggingHook(logger)` — log all LLM/tool calls
- Built-in factory: `createCacheHook(store)` — cache tool results by hash
- Built-in factory: `createBlocklistHook(tools)` — block specific tools
- Built-in factory: `createMaxCostHook(usd)` — enforce cost limit
- ESLint setup with typescript-eslint + security plugin (0 errors)
- Test coverage thresholds enforced in CI via vitest v8 provider
- Typed error hierarchy: 13 error classes extending `TuttiError`
- Retry logic for `ProviderError` (exponential backoff, max 3 attempts)
- `RateLimitError` respects `retryAfter` header

### Published
- `@tuttiai/types@0.6.0`
- `@tuttiai/core@0.8.0`
- `tutti-ai@0.9.0`

## [0.14.0] - 2026-04-12

### Added
- `tutti-ai search <query>` — search the voice registry by name, description, or tags
- `tutti-ai voices` — list all official voices with install status
- `tutti-ai publish` — automated voice publishing (pre-flight checks, npm publish, registry PR)
- `tutti-ai publish --dry-run` — validate without publishing
- `@tuttiai/mcp` voice — MCP bridge wraps any MCP server as a Tutti voice
- `McpVoice` with stdio transport, dynamic tool discovery, and JSON Schema to Zod conversion
- `AgentRunner` now calls `voice.setup()` before collecting tools (enables runtime tool discovery)
- Voice registry integration with `tuttiai/voices` on GitHub

### Published
- `@tuttiai/cli@0.7.0`
- `tutti-ai@0.8.0`
- `@tuttiai/mcp@0.1.0`

## [0.13.0] - 2026-04-12

### Added
- `stream()` method on the `LLMProvider` interface (`AsyncIterable<StreamChunk>`)
- `StreamChunk` type — `text`, `tool_use`, and `usage` chunk types
- Token-by-token streaming in `AnthropicProvider` (message stream events)
- Token-by-token streaming in `OpenAIProvider` (delta chunks with usage)
- Token-by-token streaming in `GeminiProvider` (content stream)
- `token:stream` event on `EventBus` for real-time token delivery
- `streaming` field on `AgentConfig` (default `false`)
- `AgentRunner.streamToResponse()` — consumes stream, emits events, builds `ChatResponse`
- Streaming REPL in `tutti-ai run` — spinner until first token, then live output
- Tool call display during streaming: `[using: name]` / `[done: name]`
- Graceful Ctrl+C during mid-stream responses

### Changed
- `tutti-ai run` enables `streaming: true` on all agents automatically
- Non-streaming fallback if no `token:stream` events received

### Published
- `@tuttiai/types@0.5.0`
- `@tuttiai/core@0.7.0`
- `@tuttiai/cli@0.6.0`
- `tutti-ai@0.7.0`

## [0.12.0] - 2026-04-12

### Added
- Structured logging with pino (`debug` / `info` / `warn` / `error` levels)
- `createLogger(name)` factory and default `logger` export
- `TUTTI_LOG_LEVEL` env var support (default: `info`)
- pino-pretty for colorized dev output, raw JSON in production
- OpenTelemetry tracing — `TuttiTracer` with `agentRun`, `llmCall`, `toolCall` spans
- `TelemetryConfig` on `ScoreConfig` (`enabled`, `endpoint?`, `headers?`)
- `initTelemetry()` / `shutdownTelemetry()` for OTel SDK lifecycle
- OTLP HTTP exporter with configurable endpoint (default `localhost:4318`)
- **Tutti Studio** — local web UI at `localhost:4747`
- `tutti-ai studio [score]` command with auto browser-open
- Studio: SVG agent graph (purple orchestrators, teal specialists, delegate arrows)
- Studio: live SSE event stream, color-coded by event type
- Studio: session browser with message history viewer
- Studio: token usage bar (input / output / estimated cost)
- Studio: REST API (`/api/score`, `/api/sessions`, `/api/run`)

### Changed
- All `console.log/warn/error` in core replaced with structured pino logging
- CLI error handlers and event traces migrated to structured logger
- Agent runner, providers, and runtime emit structured log context
- `.env.example` template now includes `TUTTI_LOG_LEVEL` and OTEL vars

### Published
- `@tuttiai/types@0.4.0`
- `@tuttiai/core@0.6.0`
- `@tuttiai/cli@0.5.0`
- `tutti-ai@0.6.0`

## [0.11.0] - 2026-04-11

### Added
- `PostgresSessionStore` — sessions persist to PostgreSQL across restarts
- `InMemorySemanticStore` — cross-session semantic (long-term) memory
- `SemanticMemoryStore` interface for custom memory backends
- `MemoryEntry` type for semantic memory records
- `memory.remember()` / `recall()` / `forget()` helpers on `ToolContext`
- `AgentMemoryConfig` — per-agent `semantic_memory` configuration
- `MemoryConfig` on `ScoreConfig` — `provider: 'in-memory' | 'postgres'`
- `TuttiRuntime.create()` async factory for database-backed stores
- `tutti-ai add postgres` with setup instructions
- `ToolMemoryHelpers` type for tool-level memory access

### Published
- `@tuttiai/types@0.3.0`
- `@tuttiai/core@0.5.0`
- `tutti-ai@0.5.0`

## [0.10.0] - 2026-04-11

### Added
- Unit test coverage 80%+ across all packages (96% lines on core)
- Integration test suite with 8 end-to-end scenarios
- `score-schema.test.ts` — 17 tests for Zod score validation
- `score-loader.test.ts` — 4 tests for dynamic score loading
- `security.test.ts` — 13 tests across all security layers
- `tutti-ai doctor` command (alias for `check`)
- v8 coverage thresholds: 80% lines, 80% functions, 70% branches
- `test:coverage` script in root package.json

### Improved
- All error messages now answer: what went wrong, where, and how to fix it
- Provider SDK errors caught and re-thrown with API key hints
- Filesystem voice errors include the path and remediation steps
- GitHub voice errors include owner/repo context
- Playwright voice errors include selector/URL context
- CLI REPL errors suggest running `tutti-ai check`
- Score loader errors include `export default defineScore(...)` example

### Published
- `@tuttiai/core@0.4.0`
- `@tuttiai/cli@0.4.0`
- `tutti-ai@0.4.0`

## [0.9.0] - 2026-04-11

### Added
- Comprehensive documentation site (22 MDX pages, Astro Starlight)
- Score file Zod validation in `ScoreLoader`
- Tool execution timeout (`tool_timeout_ms`, default 30s)
- `tutti-ai check` command for score validation without running
- Global `unhandledRejection` / `uncaughtException` handlers in CLI

## [0.8.0] - 2026-04-11

### Added
- `SecretsManager` for API key redaction and env var access
- `PermissionGuard` enforcing voice permission declarations
- `PathSanitizer` blocking system path access in filesystem voice
- `UrlSanitizer` blocking dangerous URL schemes in playwright voice
- `PromptGuard` detecting prompt injection in tool results
- `TokenBudget` with per-model pricing and budget enforcement
- Tool call rate limiting (`max_tool_calls`, default 20)
- Security test suite and GitHub Actions CI pipeline
- Pinned all external dependencies to exact versions
- `SECURITY.md` documenting all security layers

## [0.7.0] - 2026-04-11

### Added
- `OpenAIProvider` — LLMProvider for OpenAI/GPT models
- `GeminiProvider` — LLMProvider for Google Gemini models
- `tutti-ai add` command for installing voices
- Multi-agent delegation via `AgentRouter`

## [0.6.0] - 2026-04-10

### Added
- `@tuttiai/playwright` voice — 12 browser automation tools
- `@tuttiai/github` voice — 10 GitHub API tools
- `@tuttiai/filesystem` voice — 7 file system tools
- `TuttiRuntime`, `AgentRunner`, `EventBus`, `SessionStore`
- `defineScore()` typed configuration
- `tutti-ai init` and `tutti-ai run` CLI commands
