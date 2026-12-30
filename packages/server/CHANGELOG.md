# @tuttiai/server

## 0.6.0

### Minor Changes

- f8075cd: Add `ClaudeCodeProvider`, which answers through the locally installed Claude Code CLI (`claude -p`) and its own login, so you can run your own agents on your Claude subscription instead of an API key. Tutti's tools travel through structured output with every Claude Code built-in tool, MCP server, hook and `CLAUDE.md` switched off. The server image selects it with `TUTTI_PROVIDER=claude-code`; build the image with `--build-arg CLAUDE_CODE_VERSION=<version>` to include the CLI.
- d525b18: Add `CodexCliProvider` and `GeminiCliProvider`, which answer through the locally installed Codex CLI (`codex exec`) and Gemini CLI (`gemini -p`) and their own sign-in, so you can run your own agents on a ChatGPT or Google subscription instead of an API key. Every native tool, MCP server and extension is switched off, and Tutti's tools travel as JSON in the reply. A reply with no text and no tool call is asked again once; a second one is a `ProviderError`. The server image selects them with `TUTTI_PROVIDER=codex-cli` or `TUTTI_PROVIDER=gemini-cli`; build the image with `--build-arg CODEX_VERSION=<version>` or `--build-arg GEMINI_CLI_VERSION=<version>` to include the CLI. Google's terms say driving the Gemini CLI sign-in from third-party software may get the account suspended.
- a7cd6e7: A run can name the conversation it belongs to, and the sandbox keeps one directory per conversation instead of one per session.

  `POST /run` and `POST /run/stream` accept an optional `conversation_id` (1 to 128 characters of `A-Z a-z 0-9 _ -`), passed through `AgentRunOptions.conversation_id` to every voice's `setup()` as the new optional `VoiceContext.conversation_id`. The sandbox keys its working directory by it when it is present and by `session_id` when it is not, so a caller that gives each reply a session of its own no longer hands the agent an empty directory on every reply. Requests without the field behave exactly as before.

- d95f7c3: Add `@tuttiai/sender`, a voice for Sender (sender.net) email marketing, and register it in the stock server image.

  It exposes 14 tools over the Sender v2 REST API with bearer-token auth (`api_key`, falling back to `SENDER_API_KEY`): `list_groups`, `list_subscribers`, `get_subscriber`, `list_campaigns`, `get_campaign`, `create_subscriber`, `update_subscriber`, `create_group`, `add_subscriber_to_group`, `remove_subscriber_from_group`, `create_campaign`, `send_campaign`, `schedule_campaign` and `delete_subscriber`. `create_campaign` only ever creates a draft. `send_campaign`, `schedule_campaign` and `delete_subscriber` are `destructive: true`, so HITL-enabled runtimes gate them behind approval. No new third-party dependency: it uses global `fetch` and `zod`.

- 7286f64: Fewer tokens per run. `ClaudeCodeProvider` resumes the Claude Code session that holds a conversation and sends only the new messages, so its prompt cache is read instead of rewritten every turn (`reuse_sessions: false` restores the old behaviour). `AnthropicProvider` sets prompt-cache breakpoints. `TokenUsage` gains optional `cache_read_input_tokens` and `cache_creation_input_tokens`, carried through `AgentResult.usage`, telemetry spans and `estimateCost`. New `AgentConfig.context` caps tool results, shortens older ones and summarises long conversations; the server image reads it from `TUTTI_MAX_TOOL_RESULT_CHARS`, `TUTTI_TRIM_AFTER_TOKENS` and `TUTTI_SUMMARISE_AFTER_TOKENS`. Semantic memory is searched once per run rather than every turn.
- 58dc3f5: `turn:end` events, and the `turn_end` frame on `POST /run/stream`, now carry the run's cumulative token `usage` (`input_tokens`, `output_tokens`, and the cache fields when the provider reports them), the same shape `run_complete` ends with. A consumer whose stream is cut before `run_complete` can now see what the run consumed. The field is optional and nothing else changes.
- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 97a7484: Clear the high npm advisories published since 30 September: `fastify` 5.8.5 → 5.12.5, `mailparser` 3.9.23 → 3.9.28 and `nodemailer` 10.0.1 → 10.0.10, with `@grpc/grpc-js` and `brace-expansion` moved within range in the lockfile.
- 5e2117f: File-backed stores refuse any path outside their directory where the path is built, not only through the id pattern checked before it (`FileSessionStore`, `FileInterruptStore`, `FileCheckpointStore`). The email voice reads a `Name <address>` self address in linear time, and the sandbox voice trims a focus entry's trailing slashes with a loop: both regular expressions were quadratic on a long run of `<` or `/`.
- 53efbb1: An approval resolved on a second runtime no longer runs the tool again (#132). `InterruptStore` gains an optional `claimResume(interrupt_id)`, an atomic once-only claim; the runtime that wins it acts (the live run goes on, or the paused run is resumed) and the others stand down, a live run rejecting with `RunAbortedError` and keeping its pause. `MemoryInterruptStore`, `PostgresInterruptStore` (one conditional `UPDATE ... RETURNING`, on a `resume_claimed_at` column added to existing tables on first use) and the server's `FileInterruptStore` implement it. A custom store without `claimResume` behaves as before.
- ab9a55c: `POST /run/stream` and `POST /run` abort their run when the client disconnects, and `POST /run` also when it answers `504`. The run used to carry on to completion for a caller that had gone, calling tools and asking for approvals nobody would see.
- e81435b: Server audit fixes. Error responses and the `/run/stream` error frame redact keys through `SecretsManager`; the rate limiter now runs ahead of auth, so failed authentication attempts are counted and limited by client IP; a malformed `/realtime` frame gets an error frame back instead of crashing the process.
- 7900aa2: Upgrade `fastify` 5.12.5 → 5.12.8 to clear the moderate advisory GHSA-389g-gv7q-r4x8. The exact pin moves to 5.12.8; no API changes.
- 5a16692: The unauthenticated `/studio` subtree refuses a non-loopback `Host` when the server binds a loopback address (DNS rebinding), and the studio file server no longer serves dot-prefixed files.
- 89f727f: The error handler reads `NODE_ENV` through `SecretsManager.optional()` instead of `process.env`; only `"production"` still hides the message and stack of a 500.
- 592af9e: `/run/stream`, `/traces/stream`, `/interrupts/stream` and `/studio/events` detect a departed client from the response's `close`, not the request's. Node emits the request's `close` once its body has been read, so every `/run/stream` reply ended before its first frame.
- a618807: Scope `POST /run/stream` and the `POST /run` timeout reply to the request's own run.

  Both routes subscribed to the runtime's shared event bus without filtering, so two concurrent requests on one server received each other's `content_delta`, `tool_call`, `tool_result`, `turn_start` and `turn_end` frames, and a 504's `partial_output` could carry another request's tokens. Filtering by session was not possible: `token:stream`, `tool:start` and `tool:end` name no session, and a request without a `session_id` does not learn its session until the run ends.

  Each route now runs `runtime.run` inside an `AsyncLocalStorage` scope and its subscriber only accepts events emitted from that scope. The event bus calls handlers synchronously, so the emitting run is always identifiable, including graph runs whose nodes each open their own session. No change to the signature of `runtime.run` or to the SSE frame shapes.

  `token:stream` now carries the run's `session_id`, so other subscribers can tell concurrent runs apart too.

- fe1515b: Agents with no model set, and the server image without `TUTTI_MODEL`, now default to `claude-sonnet-5-5` instead of the retired `claude-sonnet-4-20250514`. An explicit model is still used as given.

## 0.5.0

### Minor Changes

- Add cost-analysis HTTP routes backing the new CLI cost commands.

  - `GET /cost/runs` and `GET /cost/budgets` — read from `TuttiRuntime.runCostStore`. Return `{ store_missing: true, runs: [] }` when no `RunCostStore` is configured so the CLI can render a friendly message instead of 500-ing.
  - `GET /cost/tools` — aggregates `tool.call` spans from the in-memory tracer into per-tool call counts and proxy average tokens. Bounded by the tracer's ring buffer (default 1000 spans, lost on restart); response includes `window_started_at` + `window_span_count` so the CLI can render explicit live-window framing.

## [Unreleased]

### Minor Changes

- New `/cost/*` route family for the CLI's cost-analysis commands (`analyze`, `report`, `budgets`):
  - `GET /cost/runs?since=&until=&agent_id=&limit=` — list run-cost records from the runtime's `RunCostStore`. Returns `{ store_missing: true, runs: [] }` when no store is configured so the CLI can render a friendly "configure a RunCostStore" message instead of 500-ing.
  - `GET /cost/budgets?agent_id=` — per-agent `BudgetConfig` from the score plus `daily_total_usd` / `monthly_total_usd` from the store. Without an `agent_id`, returns one row per agent.
  - `GET /cost/tools` — aggregates `tool.call` spans from the in-memory tracer's ring buffer into per-tool call counts and (proxy) average LLM tokens per call. Bounded by the tracer's default 1000 spans and lost on server restart, so the response includes `window_started_at` + `window_span_count` for the CLI to render with explicit live-window framing.
- Export `aggregateToolUsage(spans)` — pure helper used by `/cost/tools`, exposed for tests and custom dashboards. 5 new server tests.

## 0.4.0

### Minor Changes

- Add /realtime WebSocket endpoint and /realtime-demo browser demo page

## 0.3.0

### Minor Changes

- Add `/studio/*` static serving, `/studio/events` SSE stream, `/graph` endpoint, `/sessions` and `/sessions/:id/turns` endpoints

## 0.2.0

### Minor Changes

- Add GET /sessions/:id/interrupts, GET /interrupts/pending, POST /interrupts/:id/approve, POST /interrupts/:id/deny endpoints; broadcast interrupt:requested WebSocket event
