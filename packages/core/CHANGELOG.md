# @tuttiai/core

## 0.24.0

### Minor Changes

- f8075cd: Add `ClaudeCodeProvider`, which answers through the locally installed Claude Code CLI (`claude -p`) and its own login, so you can run your own agents on your Claude subscription instead of an API key. Tutti's tools travel through structured output with every Claude Code built-in tool, MCP server, hook and `CLAUDE.md` switched off. The server image selects it with `TUTTI_PROVIDER=claude-code`; build the image with `--build-arg CLAUDE_CODE_VERSION=<version>` to include the CLI.
- d525b18: Add `CodexCliProvider` and `GeminiCliProvider`, which answer through the locally installed Codex CLI (`codex exec`) and Gemini CLI (`gemini -p`) and their own sign-in, so you can run your own agents on a ChatGPT or Google subscription instead of an API key. Every native tool, MCP server and extension is switched off, and Tutti's tools travel as JSON in the reply. A reply with no text and no tool call is asked again once; a second one is a `ProviderError`. The server image selects them with `TUTTI_PROVIDER=codex-cli` or `TUTTI_PROVIDER=gemini-cli`; build the image with `--build-arg CODEX_VERSION=<version>` or `--build-arg GEMINI_CLI_VERSION=<version>` to include the CLI. Google's terms say driving the Gemini CLI sign-in from third-party software may get the account suspended.
- 92e67da: Add an optional `skipped?: boolean` to `ScoreResult`; the similarity scorer sets it to `true` when it skips because `OPENAI_API_KEY` is not set.
- b0d5da7: A run can be cancelled. `AgentRunOptions.signal` takes an `AbortSignal`, and once it aborts the runner makes no further model call and runs no further tool: it checks before every turn and every tool call, ends a wait for human approval (withdrawing the interrupt as denied, reason `run aborted`), and rejects with the new `RunAbortedError` (`code: "RUN_ABORTED"`). The signal reaches the provider as the new optional `ChatRequest.signal`: `ClaudeCodeProvider` kills its `claude -p` process, and `AnthropicProvider` and `OpenAIProvider` cancel the HTTP request. A cancelled call is never retried.
- a7cd6e7: A run can name the conversation it belongs to, and the sandbox keeps one directory per conversation instead of one per session.

  `POST /run` and `POST /run/stream` accept an optional `conversation_id` (1 to 128 characters of `A-Z a-z 0-9 _ -`), passed through `AgentRunOptions.conversation_id` to every voice's `setup()` as the new optional `VoiceContext.conversation_id`. The sandbox keys its working directory by it when it is present and by `session_id` when it is not, so a caller that gives each reply a session of its own no longer hands the agent an empty directory on every reply. Requests without the field behave exactly as before.

- 7286f64: Fewer tokens per run. `ClaudeCodeProvider` resumes the Claude Code session that holds a conversation and sends only the new messages, so its prompt cache is read instead of rewritten every turn (`reuse_sessions: false` restores the old behaviour). `AnthropicProvider` sets prompt-cache breakpoints. `TokenUsage` gains optional `cache_read_input_tokens` and `cache_creation_input_tokens`, carried through `AgentResult.usage`, telemetry spans and `estimateCost`. New `AgentConfig.context` caps tool results, shortens older ones and summarises long conversations; the server image reads it from `TUTTI_MAX_TOOL_RESULT_CHARS`, `TUTTI_TRIM_AFTER_TOKENS` and `TUTTI_SUMMARISE_AFTER_TOKENS`. Semantic memory is searched once per run rather than every turn.
- 58dc3f5: `turn:end` events, and the `turn_end` frame on `POST /run/stream`, now carry the run's cumulative token `usage` (`input_tokens`, `output_tokens`, and the cache fields when the provider reports them), the same shape `run_complete` ends with. A consumer whose stream is cut before `run_complete` can now see what the run consumed. The field is optional and nothing else changes.
- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 6302f76: Claude Code: the reply protocol now says text outside the StructuredOutput call is discarded, so plans, progress lines and hand-offs go in `text` (allowed beside `tool_calls`). A reply with no text and no tool call is asked again once, with a note saying why; a second empty reply is a `ProviderError` instead of an empty final answer.
- d580ea4: Harden the Claude Code provider's child process. A timeout or abort now kills the CLI's whole process group, so grandchildren no longer survive, and a run resolves even if one holds the pipes open. Captured output is capped (32 MiB of stdout, 1 MiB of stderr) so a runaway child cannot exhaust memory. Session ids read from the registry file or the CLI are accepted only in a plain alphanumeric form, so a tampered file cannot inject a flag after `--resume`. Spawn errors are redacted, and a signal kill is reported as such.
- 5e2117f: File-backed stores refuse any path outside their directory where the path is built, not only through the id pattern checked before it (`FileSessionStore`, `FileInterruptStore`, `FileCheckpointStore`). The email voice reads a `Name <address>` self address in linear time, and the sandbox voice trims a focus entry's trailing slashes with a loop: both regular expressions were quadratic on a long run of `<` or `/`.
- 53efbb1: An approval resolved on a second runtime no longer runs the tool again (#132). `InterruptStore` gains an optional `claimResume(interrupt_id)`, an atomic once-only claim; the runtime that wins it acts (the live run goes on, or the paused run is resumed) and the others stand down, a live run rejecting with `RunAbortedError` and keeping its pause. `MemoryInterruptStore`, `PostgresInterruptStore` (one conditional `UPDATE ... RETURNING`, on a `resume_claimed_at` column added to existing tables on first use) and the server's `FileInterruptStore` implement it. A custom store without `claimResume` behaves as before.
- 2fe1329: The final-answer call and the structured-output retry calls now count towards the run's budget. Their usage reached the reported token totals but not the `TokenBudget`, so the cost recorded for daily and monthly caps (and carried across a pause) undercounted every run that needed either call.
- db014e3: A run stopped by its token budget on a response that asked for tools now answers each of those calls in the saved session, so the next run on that session is not refused by the provider for a tool call without a result. It also makes no further model call after the budget stop.
- c344e1d: A tool-cache hit now passes the same afterToolCall hooks, error redaction and prompt-injection scan as a fresh result. The cache holds the raw result, and a hit returned it to the model wrapped but otherwise untouched, so a redacting hook was bypassed and no `security:injection_detected` event fired. Only the tool execution is skipped on a hit.
- c53b001: `RedisCheckpointStore` moves the `latest` pointer only forward (one Lua script writes both keys), so racing saves cannot leave it on an older turn. `PostgresCheckpointStore.save` logs a failed save with the error redacted and still throws, and `FileSessionStore` redacts keys from the errors it logs.
- 4b78f58: Start the Claude Code CLI with an allowlisted environment (paths, locale, proxy and TLS settings, and the CLI's own login and config variables) plus `invocation.env`, instead of the whole server environment. Variables not on the list, such as `TUTTI_PG_URL`, other provider keys and `AWS_*`, no longer reach the CLI.
- e362198: A durable run now deletes its checkpoints when it completes, so the next run on the same session no longer restores the stale checkpoint and drops its new input (#153). A failed or aborted run still keeps them.
- 0b17d2c: A durable run that a second runtime on the same session store resumed and finished while its host was paused now rejects with `RUN_SUPERSEDED` when it wakes, instead of writing the session and emitting `agent:end` a second time (#133). The check sees the other run's write only when the store re-reads shared state; `PostgresSessionStore` answers from each process's own cache, so runtimes in separate processes can still both complete.
- 447d51f: Read `DATABASE_URL`, `TUTTI_LOG_LEVEL`, `NODE_ENV` and `OTEL_SERVICE_NAME` through `SecretsManager.optional()` instead of `process.env`, with the same defaults and results.
- 8e0bf11: `PostgresInterruptStore` now starts for a database role that can read and write the table but does not own it (#175). The schema setup reads `information_schema` and `pg_indexes` first and only runs `ALTER TABLE ... ADD COLUMN resume_claimed_at` or `CREATE INDEX` when the column or index is missing. When it is missing and the role may not add it, setup fails with a redacted error that names the column and gives the one-line migration to run as the table's owner. Separately, when several approvals of one turn were resolved on different runtimes at the same moment, each runtime could win a claim on its own approval and replay the turn, running the tool twice; every runtime now claims the same approval of the turn, so the store's once-only claim covers it.
- f57bcd3: A failure at the start of an OpenAI stream now throws `ProviderError` (or `AuthenticationError` for a bad key), the same as `chat()`, so the runner's retry covers a 429 or 5xx at stream start instead of ending the run. It threw a plain `Error` before.
- 9cb8f78: The OpenAI and OpenRouter providers now end every stream with a usage chunk, even when the server sends none. Some OpenAI-compatible servers ignore `include_usage`; without the chunk the runner took the stop reason as `end_turn`, so a streamed tool call never ran.
- 189adbc: `AgentRouter.runParallelWithSummary` now prices `total_cost_usd` at each agent's model rate from `PRICING`, instead of a fixed $3/$15 per million tokens for every model. A model with no `PRICING` entry is costed at $0, as in `TokenBudget`.
- d38d2a4: Keep a run's spent cost in its approval pause checkpoint (`SessionState.cost_usd_used`) and carry it on when the run resumes, so a `max_cost_usd` ceiling no longer starts again from zero after an approval. Checkpoints saved by earlier versions resume with cost counted from zero.
- 6ce0c27: A run paused past its session's idle time to live gets its session back under the same id when it finishes, instead of failing with `Session not found` after its tool has run (#131).
- f379ff5: Persistence fixes: `PostgresSessionStore` writes for one session run in order, `PostgresUserMemoryStore` and `PostgresInterruptStore` retry a failed first schema bootstrap, `JsonFileGoldenStore` saves no longer overwrite one another within a process, `MemoryUserMemoryStore` does not count expired memories against its cap, and `RedisCheckpointStore.list` returns each checkpoint once.
- 4e0f026: `JsonFileGoldenStore` rejects case ids that are not plain names (path traversal), and `PostgresUserMemoryStore` no longer lets expired rows count against `max_memories_per_user`.
- f5a6444: Price Claude Haiku 4.5 (`claude-haiku-4-5` and `claude-haiku-4-5-20251001`) at $1/$5 per MTok in `PRICING`, and remove the non-existent `claude-haiku-4-20250514` id.
- e71d3e6: `PRICING` includes `claude-sonnet-5-5` at $2 input and $10 output per million tokens, so runs on it are costed and `max_cost_usd` budgets apply to them.
- 3d8ebd5: Price `claude-sonnet-4-6` ($3/$15), `claude-opus-4-7` and `claude-opus-4-6` ($5/$25) and `claude-sonnet-5` ($2/$10) per MTok in `PRICING`, warn once per process for a model id `PRICING` has no row for, and cost prototype keys such as `__proto__` at $0 instead of `NaN`.
- f540f74: The OpenAI provider (chat and stream) and the Anthropic stream no longer end the run with a `SyntaxError` when a tool call's arguments are not valid JSON, as when a reply is cut off at the output limit. The call gets an empty input, so the tool's schema check tells the model what is missing, as the OpenRouter provider already did.
- 1e20f24: Link the score loader's "no default export" error to `https://tutti-ai.com/docs/getting-started/core-concepts` instead of the retired docs.tutti-ai.com host.
- ab88934: `SecretsManager` redacts Stripe, Slack, Telegram, more GitHub and AWS access key credentials.
- d6665c9: `SecretsManager` redacts a Telegram bot token inside a Bot API URL and one that ends in a dash.
- b08516e: `PostgresUserMemoryStore.get` and `search` now return the `last_accessed_at` they just set, instead of the value read before the update.
- 84c9ff8: `printEvalTable` writes through `process.stdout.write` instead of `console.log`. The output is unchanged byte for byte; code that captured it by patching `console.log` must capture `process.stdout` instead. `printEvalTable`, `evalToJSON` and `evalToMarkdown` now have TSDoc.
- 1534984: An agent stopped by `max_tool_calls` or `max_turns` is asked for its answer instead of returning nothing.

  Reaching either limit broke out of the loop right after the agent asked for more tools, and the run's output is the text of the last assistant message, which was that tool call. So a run could spend sixteen turns and a million tokens and return an empty string. When a run ends that way, the runner now makes one more call asking the agent to answer from what it already found and to say what it could not check. The tools stay on that request, since a provider refuses a history holding tool calls without their definitions, and the request asks in words that none be called. Its tokens count in the run's usage. A run that answered within its limits makes no extra call.

- 426d5f3: Redact stateless GitHub App installation tokens in full, in every path. GitHub's `ghs_APPID_JWT` format (about 520 characters, rolled out from 27 April 2026) holds underscores, dashes and dots, so the old `ghs_` pattern, which stopped at the first underscore, left the whole token in the output. The patterns no longer depend on a word boundary, so a token that follows a newline or tab is caught when an event payload is redacted as JSON, and they no longer require a numeric app id. The telemetry span redactor and the deploy secret-like check now recognise the same tokens. Ordinary snake*case words that start with `ghs*` are still left alone.
- e508933: Guard audit fixes. `PromptGuard.wrap` now defuses its own markers when they are written with extra whitespace or tabs, defuses forged warning and reminder lines, and keeps a hostile tool name on one line. `SecretsManager.redact` now also covers JSON Web Tokens, PEM private keys, GitLab, npm, SendGrid, Shopify and Stripe webhook secrets, Slack webhook URLs and the password in URL credentials, with a test that 100 KB of hostile input redacts within a time bound.
- afdc72f: The MCP voice caps tool text at 100,000 characters while collecting it (with a truncation marker) and redacts the server's env and key-shaped strings from setup errors and error results. A server that lists one tool name twice is warned about and its first definition kept. The runtime logs a warning, naming both voices, when two voices expose the same tool name; routing is unchanged (the first voice wins).
- 3742fbc: Fix two concurrency bugs. The Gemini provider used the function name as the tool-call id, so two parallel calls to one function shared an id and their results could be matched to the wrong call; each call now gets a unique id, and the function name Gemini needs on a `functionResponse` is recovered from the matching `tool_use` in the history. The router kept its decision on the instance, so concurrent calls could read each other's; `SmartProvider` now also records each call's decision against the request object (read with the new `getDecisionFor(request)`), and the runner prices and attributes `model: 'auto'` calls from it. `getLastDecision()` is unchanged and documented as the most recent decision of any call.
- d0b8231: Audit of the HTTP LLM providers (Anthropic, OpenAI, OpenRouter, Gemini). They now fail the same way for the same fault: 401 and 403 become `AuthenticationError`, 429 becomes `RateLimitError` with `Retry-After` read from the header (seconds, milliseconds or a date, or Gemini's `retryDelay`), an oversized prompt becomes `ContextWindowError`, and 5xx and 529 overload become a `ProviderError` carrying the HTTP `status`. Gemini no longer throws a plain `Error` at stream start. The runner no longer retries a rejected key, an oversized prompt or any other 4xx the request itself caused, and waits at most 60 seconds on a `Retry-After`. An aborted signal now stops the OpenRouter and Gemini calls too, and ends a stream promptly as `RunAbortedError` instead of an error or a retry. A stream that ends without a stop reason or finish reason, or that fails mid-stream (an Anthropic `error` event, an OpenRouter error chunk, an SDK exception), now throws a retryable `ProviderError` instead of returning a truncated answer. Tool-call arguments that are valid JSON but not an object, or longer than one million characters, reach the tool as `{}` so its schema check reports the missing fields. Usage is read from the last choice chunk as well as a separate usage chunk, and OpenAI-style cached prompt tokens and Gemini cached content tokens are reported as `cache_read_input_tokens`. Gemini `MAX_TOKENS` now reports `max_tokens`, and a candidate with no content no longer crashes. Provider errors and logs have the API key removed whatever its format, and `SecretsManager.redact` now recognises OpenRouter keys.
- a618807: Scope `POST /run/stream` and the `POST /run` timeout reply to the request's own run.

  Both routes subscribed to the runtime's shared event bus without filtering, so two concurrent requests on one server received each other's `content_delta`, `tool_call`, `tool_result`, `turn_start` and `turn_end` frames, and a 504's `partial_output` could carry another request's tokens. Filtering by session was not possible: `token:stream`, `tool:start` and `tool:end` name no session, and a request without a `session_id` does not learn its session until the run ends.

  Each route now runs `runtime.run` inside an `AsyncLocalStorage` scope and its subscriber only accepts events emitted from that scope. The event bus calls handlers synchronously, so the emitting run is always identifiable, including graph runs whose nodes each open their own session. No change to the signature of `runtime.run` or to the SSE frame shapes.

  `token:stream` now carries the run's `session_id`, so other subscribers can tell concurrent runs apart too.

- fe1515b: Agents with no model set, and the server image without `TUTTI_MODEL`, now default to `claude-sonnet-5-5` instead of the retired `claude-sonnet-4-20250514`. An explicit model is still used as given.
- ae8784e: Send tool schemas Anthropic accepts: exclusive bounds in draft 2020-12's form.

  Tool parameters were converted with `zod-to-json-schema`'s `openApi3` target, which writes `z.number().positive()` as `{ minimum: 0, exclusiveMinimum: true }`, draft-04's form. Anthropic validates every tool against JSON Schema draft 2020-12 and refused the whole request with `tools.N.custom.input_schema: JSON schema is invalid`, so one `.positive()` in a voice made every agent holding it unusable: the `web` voice's `fetch_url` did exactly that. The bound is now rewritten as `{ exclusiveMinimum: 0 }` (and `exclusiveMaximum` likewise), which draft 2020-12 and OpenAPI 3.1 read the same way. The `openApi3` target stays, since the Gemini provider's translation relies on its shape. Both call sites, the agent runner and the skills executor, now share one converter.

- Updated dependencies [426d5f3]
- Updated dependencies [b0d5da7]
- Updated dependencies [a7cd6e7]
- Updated dependencies [a618807]
- Updated dependencies [3f17360]
- Updated dependencies [f890d33]
- Updated dependencies [58667fb]
- Updated dependencies [fda3e2f]
- Updated dependencies [7286f64]
- Updated dependencies [58dc3f5]
- Updated dependencies [d9b6c92]
  - @tuttiai/telemetry@0.5.0
  - @tuttiai/types@0.14.0

## 0.23.3

### Patch Changes

- Clear every high and critical npm advisory across the monorepo.

  `npm audit --audit-level=high` is a release gate in the engineering standards and had drifted red
  again since v0.26.1: 58 advisories, 22 high and 2 critical. It now exits 0, with 3 left in total
  (1 low, 2 moderate).

  - `@tuttiai/core`: `@opentelemetry/sdk-node` `^0.218.0` → `^0.222.0`,
    `@opentelemetry/exporter-trace-otlp-http` `^0.218.0` → `^0.222.0`,
    `@opentelemetry/auto-instrumentations-node` `^0.76.0` → `^0.80.0`.
  - `@tuttiai/telemetry`: `@opentelemetry/otlp-transformer` `^0.218.0` → `^0.222.0`, keeping the
    OpenTelemetry contrib set on one coherent version.

  Together these clear the whole OpenTelemetry chain — `@opentelemetry/propagator-jaeger`,
  `@grpc/grpc-js` and `protobufjs` — which reached every package that peer-depends on
  `@tuttiai/core`, including voices carrying no OpenTelemetry dependency of their own. v0.26.0
  forecast this upgrade as a breaking change to the exporter-configuration shape and v0.26.1
  scheduled it; it is not. `NodeSDK`, `OTLPTraceExporter` and `getNodeAutoInstrumentations` in
  `packages/core/src/telemetry-setup.ts` compile and pass unchanged against 0.222.0 / 0.80.0, as do
  `resourceFromAttributes`, `ReadableSpan` and `JsonTraceSerializer` in
  `packages/telemetry/src/exporters/otlp.ts`. No public-API change.

  - `@tuttiai/discord`: `discord.js` `14.26.3` → `14.27.0`, clearing the `undici` HTTP header
    injection via `Set-Cookie` percent-decoding.
  - `@tuttiai/email`: `nodemailer` `8.0.7` → `10.0.1`, clearing CRLF injection in `List-*` header
    comments, which allows arbitrary header injection and which this voice is exposed to because it
    passes caller-supplied headers straight through. Also `mailparser` `3.9.8` → `3.9.23`, clearing
    the quadratic-complexity scan loop in `linkify-it`, and `imapflow` `1.3.3` → `1.7.8`.

  `nodemailer` crosses two majors. The voice's surface on it is one call —
  `createTransport({ host, port, secure, auth })` in `voices/email/src/smtp.ts`, cast through
  `unknown` to the local `SmtpTransporterLike` interface — and that options shape is unchanged
  across 9 and 10. Typecheck, build and the 53 email tests pass. Those tests drive an injected
  factory rather than a live SMTP server, so they prove the integration compiles and behaves, not
  that a real send against a v10 transport was exercised.

  Also bumped, and deliberately not versioned because they do not reach a published artefact:
  `vitest` and `@vitest/coverage-v8` `3.2.4` → `3.2.7` at the root and in `@tuttiai/deploy`,
  `@tuttiai/realtime` and `@tuttiai/router`, clearing both criticals
  ([GHSA-5xrq-8626-4rwp](https://github.com/advisories/GHSA-5xrq-8626-4rwp), arbitrary file read and
  execution while the Vitest UI server is listening).

- Updated dependencies
  - @tuttiai/telemetry@0.4.2

## 0.23.2

### Patch Changes

- v0.26.2 — Fix the CI build cycle introduced by scheduled delivery in v0.26.0. `packages/core/src/scheduler/dispatch.ts` typed each voice's module shape with `typeof import("@tuttiai/<voice>")`, which on a cold checkout requires the voice's dist `.d.ts` to exist. Adding the voices as workspace devDeps would resolve the types but every voice already imports `SecretsManager` from `@tuttiai/core`, so the reverse edge closes a turbo build cycle (the same cycle [`0803dfe`](https://github.com/tuttiai/tutti/commit/0803dfe) broke for skills). Fix: replace the five module-level type imports with file-local structural interfaces (`SlackVoice`, `DiscordVoice`, `TelegramVoice`, `EmailVoice`, `WhatsAppVoice` and their matching wrapper interfaces) describing only the surface dispatch actually calls. Runtime is unchanged — still a dynamic `import(spec)` against the real voice module. No public-API change. Restores green CI ([CI run 26003875482](https://github.com/tuttiai/tutti/actions/runs/26003875482) was the failing baseline).

## 0.23.1

### Patch Changes

- v0.26.1 — Security patch. Clears the five OpenTelemetry / protobufjs advisories acknowledged in `SECURITY-NOTES-v0.26.0.md`. Bumps `@opentelemetry/sdk-node` `^0.214.0` → `^0.218.0`, `@opentelemetry/auto-instrumentations-node` `^0.72.0` → `^0.76.0`, and `@opentelemetry/exporter-trace-otlp-http` `^0.214.0` → `^0.218.0`. No public-API change — `NodeSDK`, `getNodeAutoInstrumentations`, and `OTLPTraceExporter` constructor signatures in `telemetry-setup.ts` continue to compile and pass the existing tests unchanged. `npm audit --audit-level=high` now reports zero advisories.

## 0.23.0

### Minor Changes

- v0.26.0 — Self-improving skills, serverless runtime, scheduled delivery.

  Skills: `@tuttiai/skills` (new package, 0.1.0) ships the `SkillStore` contract and `InMemorySkillStore` reference. `@tuttiai/core` wires a closed loop around it — `TrajectoryObserver` records every tool call of a successful run, `SkillProposer` asks the score's LLM to synthesise a `SkillCandidate` from a trajectory window with dedupe against prior candidates, `SkillExecutor` projects approved skills into callable tools so the agent invokes them like a voice tool. Permissions for a skill are the union of constituent tools' permissions — checked at run start, not invocation. Gated on `score.skills.enabled` + a supplied `skillStore`; zero runtime cost when off. New events: `skill:candidate_proposed`, `skill:approved`, `skill:rejected`, `skill:invoked`, `skill:trajectory_observed`. CLI surface: `tutti-ai skills list | proposed | review [id] | reject <id> --reason`.

  Serverless runtime: `@tuttiai/deploy` adds `modal` and `daytona` to `DeployTarget`. Modal bundles emit `modal_app.py` running the Tutti Node server inside `node:20-bookworm-slim`, declaring `manifest.secrets` as `modal.Secret.from_name("tutti-<lowercase>")`, surfacing `manifest.env` as `env=`, exposing via `@modal.web_server(port=3000, startup_timeout=120)`. Daytona bundles emit a devcontainer + `.daytona/snapshots.yaml` + `daytona.sh` for always-warm agent envs. New CLI: `tutti-ai deploy verify-hibernate` checks scores against the serverless-hibernation contract. Nightly Modal smoke workflow polls `/health` end-to-end and tears down with `modal app stop`.

  Scheduled delivery: `AgentScheduleConfig` gains optional `deliver` (slack/discord/telegram/email/whatsapp) and `deliver_format` (text/markdown). After each successful scheduled run the engine dispatches the agent's output through the matching voice's shared `forToken` / `forKey` wrapper. Delivery failures are absorbed (`schedule:delivery_failed`) and never crash the timer; success fires `schedule:delivered`. Missing voice packages fail fast at schedule registration with a precise "Install `@tuttiai/<platform>`" error.

  Migration: fully additive — no breaking changes. The `skills` block is opt-in, the `deliver` field is optional, new deploy targets sit alongside the existing four.

  Known: five npm-audit advisories (4 high, 1 moderate) in transitive deps of `@tuttiai/telemetry` (OpenTelemetry SDK / protobufjs chain). Documented in `SECURITY-NOTES-v0.26.0.md`. Clearing them requires an OpenTelemetry SDK breaking-change upgrade, scheduled for v0.26.1.

### Patch Changes

- Updated dependencies [91a045e]
- Updated dependencies
  - @tuttiai/types@0.13.0

## 0.21.0

### Minor Changes

- Add hard cost-budget enforcement and `model: 'auto'` agent-level smart-routing.

  - Per-run, daily, and monthly USD ceilings (`max_cost_usd`, `max_cost_usd_per_day`, `max_cost_usd_per_month`) now throw `BudgetExceededError` instead of soft-stopping. Pre-call check throws when the prior turn already breached any cap; post-call check throws on breach and emits `budget:exceeded` with `scope` (`'run' | 'day' | 'month'`) and `limit`. The configured `warn_at_percent` (default 80) fires `budget:warning` per-scope. Token-based `max_tokens` keeps its original soft-break-and-return semantics.
  - `BudgetExceededError` accepts a structured `{ scope, limit, current, tokens? }` payload and exposes `.scope`, `.limit`, `.current`, `.tokens` as typed fields. The legacy positional constructor still works and defaults `scope` to `'run'`.
  - New `model: 'auto'` agent-level sentinel — when set, the runtime delegates per-call model selection to the score's `SmartProvider` (from `@tuttiai/router`). Throws a clear error at run start when no `SmartProvider` is configured. Mixed-mode scores (one agent on `'auto'`, another on a fixed model) work natively. Cost budgets price each call at the chosen tier, so caps behave identically across fixed-model and auto-routed runs.
  - New `PostgresRunCostStore` backend (idempotent `tutti_run_costs` schema with `(started_at)` index, 90-day default retention swept on every write). Wire via `new TuttiRuntime(score, { runCostStore })`. `TuttiRuntime.runCostStore` exposed as a public readonly getter.
  - `TokenBudget.add(input, output, model_override?)` now accepts a per-call model whose pricing supersedes the construction-time model for that call's cost.

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @tuttiai/telemetry@0.4.0
  - @tuttiai/types@0.11.3

## [Unreleased]

### Patch Changes

- `PostgresInterruptStore` starts for a database role that does not own the table: the schema setup checks for the `resume_claimed_at` column and the pending index first, and a missing one a role cannot add fails with a redacted error naming the column and the migration to run as the owner (#175).
- Several approvals of one turn resolved on different runtimes at the same moment no longer run a tool twice: every runtime claims the same approval of the turn (#175).

### Minor Changes

- Recognise `AgentConfig.model === 'auto'` as an agent-level smart-routing opt-in. The runtime delegates per-call model selection to the score's `SmartProvider` (from `@tuttiai/router`), throws clearly at run start when no SmartProvider is configured, and tags `llm.completion` spans with `auto_routed: true` plus the resolved model. Cost budgets price each call at the chosen tier's rate so `max_cost_usd` behaves the same whether the model is fixed or `'auto'`. Mixed-mode scores (some agents on `'auto'`, others fixed) work without extra wiring.
- `TokenBudget.add(input, output, model_override?)` accepts an optional per-call model override used internally by the runner for `'auto'` runs. Tokens covered by an override are priced at the override rate; remaining tokens fall back to the construction-time model. Existing zero-arg call sites unchanged.
- Add hard cost-budget enforcement to the agent runtime. `BudgetConfig.max_cost_usd` now throws `BudgetExceededError` (instead of soft-stopping) when a run's accumulated cost crosses the cap; `max_cost_usd_per_day` and `max_cost_usd_per_month` (new in `@tuttiai/types`) are enforced the same way against a `RunCostStore` snapshot taken at run start. The configured `warn_at_percent` (default 80) emits `budget:warning` per scope. Token-based `max_tokens` keeps its existing soft-break-and-return semantics.
- Add `PostgresRunCostStore` (mirrors `PostgresCheckpointStore`): idempotent `tutti_run_costs` schema, `(started_at)` index, 90-day default retention swept on every write. Wire via `new TuttiRuntime(score, { runCostStore })`; required for daily/monthly enforcement in multi-process deployments.
- Re-export `InMemoryRunCostStore`, `getDailyCost`, `getMonthlyCost`, `RunCostStore`, `RunCostRecord` from `@tuttiai/telemetry` for one-stop importing.
- `BudgetExceededError` accepts a structured `{ scope, limit, current, tokens? }` payload and exposes `.scope`, `.limit`, `.current`, `.tokens` as typed fields. The legacy positional constructor (`tokens, costUsd, limit: string`) still works and defaults `scope` to `'run'`.
- `TuttiRuntimeOptions` gains optional `runCostStore`. When omitted, daily/monthly budgets log a one-time warning per run and skip enforcement (the per-run cap still applies).
- `TuttiRuntime.runCostStore` exposed as a public readonly getter so `@tuttiai/server` can serve `/cost/runs` and `/cost/budgets` without reaching into the runner.
- `RunCostStore` interface gains `list({ since?, until?, agent_name?, limit?, order? })` for the CLI's `analyze` / `report` aggregation. Implemented on both `InMemoryRunCostStore` (filter+sort in memory) and `PostgresRunCostStore` (parameterised SQL using the existing `started_at` index). Additive — existing call sites unaffected.
- Add `TuttiGraph.subscribe(handler)` for receiving the same `GraphEvent`s `stream()` yields, without holding an async iterator open. Multiple subscribers are supported; a throwing subscriber is logged and the run continues. Also exposes `GraphEventHandler` from the package root.
- Add `TuttiRuntime.createGraph(config)` factory — constructs a `TuttiGraph` bound to the runtime's private `AgentRunner`, so score authors don't have to thread the runner manually.
- `GraphEvent` now includes a new `node:error` variant (with `node_id`, `error`, `duration_ms`) emitted before a node failure propagates. `node:end` carries `duration_ms`. Every event is stamped with `session_id` when one was passed via `RunOptions.session_id`.

### Patch Changes

- `graphToJSON` now exposes `has_condition` on each serialised edge (derived from `GraphEdge.condition`) so visualisation frontends can render conditional edges differently. The function value itself remains stripped — only the boolean flag is emitted.

## 0.20.1

### Patch Changes

- Add DeployConfig to AgentConfig schema
- Updated dependencies
  - @tuttiai/types@0.11.1

## 0.18.0

### Minor Changes

- Add golden dataset eval system: GoldenStore, ExactScorer, SimilarityScorer, ToolSequenceScorer, CustomScorer, and GoldenRun runner

## 0.17.0

### Minor Changes

- Add requireApproval config for human-in-the-loop: glob-pattern tool gating, interrupt/approve/deny lifecycle, Postgres and in-memory interrupt stores

## 0.16.0

### Minor Changes

- Add user-scoped persistent memory with Postgres and in-memory backends; auto-inject relevant memories into system prompt; autoInfer extracts memories from conversation

## 0.15.0

### Minor Changes

- Auto-instrument agent runs, tool calls, LLM completions, and guardrails with TuttiTracer; attach trace_id and usage summary to RunResult

### Patch Changes

- Updated dependencies
  - @tuttiai/telemetry@0.2.0
