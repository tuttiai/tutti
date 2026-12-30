# @tuttiai/telemetry

## 0.5.0

### Minor Changes

- fda3e2f: Add an opt-in `semconv: "genai"` option to `OTLPExporter` that exports agent, LLM and tool spans with the OpenTelemetry GenAI semantic-convention names (`invoke_agent {agent}`, `chat {model}`, `execute_tool {tool}`) and `gen_ai.*` attributes. Export `GEN_AI_ATTRIBUTES`, `GEN_AI_OPERATIONS`, `genAiSpanNaming`, `legacySpanNaming` and their types. The default output is unchanged.
- 7286f64: Fewer tokens per run. `ClaudeCodeProvider` resumes the Claude Code session that holds a conversation and sends only the new messages, so its prompt cache is read instead of rewritten every turn (`reuse_sessions: false` restores the old behaviour). `AnthropicProvider` sets prompt-cache breakpoints. `TokenUsage` gains optional `cache_read_input_tokens` and `cache_creation_input_tokens`, carried through `AgentResult.usage`, telemetry spans and `estimateCost`. New `AgentConfig.context` caps tool results, shortens older ones and summarises long conversations; the server image reads it from `TUTTI_MAX_TOOL_RESULT_CHARS`, `TUTTI_TRIM_AFTER_TOKENS` and `TUTTI_SUMMARISE_AFTER_TOKENS`. Semantic memory is searched once per run rather than every turn.

### Patch Changes

- 426d5f3: Redact stateless GitHub App installation tokens in full, in every path. GitHub's `ghs_APPID_JWT` format (about 520 characters, rolled out from 27 April 2026) holds underscores, dashes and dots, so the old `ghs_` pattern, which stopped at the first underscore, left the whole token in the output. The patterns no longer depend on a word boundary, so a token that follows a newline or tab is caught when an event payload is redacted as JSON, and they no longer require a numeric app id. The telemetry span redactor and the deploy secret-like check now recognise the same tokens. Ordinary snake*case words that start with `ghs*` are still left alone.
- 3f17360: Audit fixes for telemetry. Exporters now redact credentials and cap values before a span leaves the process: tool inputs and outputs, error messages, stacks and every other attribute pass through key-pattern and value-pattern redaction (the `SecretsManager` formats, Basic auth and URL userinfo), strings are cut at 4,096 characters (stacks at 8,192) and nested values are bounded in depth and breadth. `OTLPExporter` rejects an endpoint that is not `http:` or `https:` and keeps its headers out of anything that logs or serialises the exporter. `JsonFileExporter` no longer lets a throwing `onError` crash the process and drops spans, reporting once, when its write buffer passes `maxPendingBytes` (default 16 MiB). `endSpan` on a span that has already ended is ignored, and async span subscribers or a rejecting exporter `shutdown` can no longer cause an unhandled rejection. `estimateCost` returns `null` for unusable usage numbers instead of `NaN`, `getRunCost` and `buildTraceSummaries` skip them and round to a billionth of a dollar, and `InMemoryRunCostStore` takes an optional `max_records` (default 100,000) and rejects a non-finite or negative cost.
- f890d33: `InMemoryRunCostStore` daily and monthly totals no longer drop when `max_records` evicts old records. The store now keeps a running cost per UTC day that eviction does not reduce, and `sumSince` reads whole days from it, so a budget check over a busy day cannot read low and let spending through. `list()` still returns only the retained records, and a `sumSince` cutoff that is not a UTC midnight still reads its own partial day from retained records. No public interface or return shape changes.
- 58667fb: The tracer keeps a running span until it ends, so a long agent run no longer loses its root span to the ring buffer. The OTLP exporter sends spans buffered during an in-flight send on shutdown, retries 408 and 429, caps its buffer (`maxBufferedSpans`, default 10,000), aborts a POST after `timeoutMs` (default 10,000) so a hung collector no longer stalls every later flush, and no longer rejects when `onError` throws.

## 0.4.2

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

## 0.4.1

### Patch Changes

- v0.26.1 — Security patch. Bump `@opentelemetry/otlp-transformer` `^0.214.0` → `^0.218.0` to keep the OpenTelemetry contrib set on a single coherent version after `@tuttiai/core`'s SDK upgrade. No public-API change.

## 0.4.0

### Minor Changes

- Add `RunCostStore` interface, `InMemoryRunCostStore`, and the `getDailyCost(store, now?)` / `getMonthlyCost(store, now?)` aggregation helpers (UTC calendar buckets). Pairs with the new daily/monthly budget enforcement in `@tuttiai/core`. Exported alongside the existing `getRunCost`. The interface stays here (zero infra deps); the Postgres backend lives in `@tuttiai/core` for the same reason `PostgresCheckpointStore` does.

  `RunCostStore` gains `list({ since?, until?, agent_name?, limit?, order? })` for cost-analysis aggregation, on both `InMemoryRunCostStore` and `PostgresRunCostStore`. Additive interface change.

  `TuttiSpanAttributes` gains optional `auto_routed: boolean`, set on `llm.completion` spans for calls that originated from a `model: 'auto'` agent.

## [Unreleased]

### Minor Changes

- `TuttiSpanAttributes` gains optional `auto_routed: boolean` — set on `llm.completion` spans for calls from agents with `model: 'auto'`. Lets dashboards split score-level `SmartProvider` use from per-agent opt-in.
- Add `RunCostStore` interface and `InMemoryRunCostStore` backend for persisting per-run USD spend, plus `getDailyCost(store, now?)` and `getMonthlyCost(store, now?)` aggregation helpers (UTC calendar buckets). Used by `@tuttiai/core` to enforce `BudgetConfig.max_cost_usd_per_day` / `_per_month`. Postgres backend lives in `@tuttiai/core` (`PostgresRunCostStore`) so this package stays free of `pg`.
- `RunCostStore` interface gains `list({ since?, until?, agent_name?, limit?, order? })` for cost-analysis tooling (CLI `analyze` / `report` commands and custom dashboards). New `RunCostQuery` type exported.
- Export `RunCostRecord`, `RunCostStore`, `startOfUtcDay`, `startOfUtcMonth` alongside the new helpers.

## 0.2.0

### Minor Changes

- Add built-in OpenTelemetry-compatible tracing with auto-instrumentation, cost tracking, CLI traces TUI, and OTLP/JSON export
