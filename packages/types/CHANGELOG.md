# @tuttiai/types

## 0.14.0

### Minor Changes

- b0d5da7: A run can be cancelled. `AgentRunOptions.signal` takes an `AbortSignal`, and once it aborts the runner makes no further model call and runs no further tool: it checks before every turn and every tool call, ends a wait for human approval (withdrawing the interrupt as denied, reason `run aborted`), and rejects with the new `RunAbortedError` (`code: "RUN_ABORTED"`). The signal reaches the provider as the new optional `ChatRequest.signal`: `ClaudeCodeProvider` kills its `claude -p` process, and `AnthropicProvider` and `OpenAIProvider` cancel the HTTP request. A cancelled call is never retried.
- a7cd6e7: A run can name the conversation it belongs to, and the sandbox keeps one directory per conversation instead of one per session.

  `POST /run` and `POST /run/stream` accept an optional `conversation_id` (1 to 128 characters of `A-Z a-z 0-9 _ -`), passed through `AgentRunOptions.conversation_id` to every voice's `setup()` as the new optional `VoiceContext.conversation_id`. The sandbox keys its working directory by it when it is present and by `session_id` when it is not, so a caller that gives each reply a session of its own no longer hands the agent an empty directory on every reply. Requests without the field behave exactly as before.

- a618807: Scope `POST /run/stream` and the `POST /run` timeout reply to the request's own run.

  Both routes subscribed to the runtime's shared event bus without filtering, so two concurrent requests on one server received each other's `content_delta`, `tool_call`, `tool_result`, `turn_start` and `turn_end` frames, and a 504's `partial_output` could carry another request's tokens. Filtering by session was not possible: `token:stream`, `tool:start` and `tool:end` name no session, and a request without a `session_id` does not learn its session until the run ends.

  Each route now runs `runtime.run` inside an `AsyncLocalStorage` scope and its subscriber only accepts events emitted from that scope. The event bus calls handlers synchronously, so the emitting run is always identifiable, including graph runs whose nodes each open their own session. No change to the signature of `runtime.run` or to the SSE frame shapes.

  `token:stream` now carries the run's `session_id`, so other subscribers can tell concurrent runs apart too.

- 7286f64: Fewer tokens per run. `ClaudeCodeProvider` resumes the Claude Code session that holds a conversation and sends only the new messages, so its prompt cache is read instead of rewritten every turn (`reuse_sessions: false` restores the old behaviour). `AnthropicProvider` sets prompt-cache breakpoints. `TokenUsage` gains optional `cache_read_input_tokens` and `cache_creation_input_tokens`, carried through `AgentResult.usage`, telemetry spans and `estimateCost`. New `AgentConfig.context` caps tool results, shortens older ones and summarises long conversations; the server image reads it from `TUTTI_MAX_TOOL_RESULT_CHARS`, `TUTTI_TRIM_AFTER_TOKENS` and `TUTTI_SUMMARISE_AFTER_TOKENS`. Semantic memory is searched once per run rather than every turn.
- 58dc3f5: `turn:end` events, and the `turn_end` frame on `POST /run/stream`, now carry the run's cumulative token `usage` (`input_tokens`, `output_tokens`, and the cache fields when the provider reports them), the same shape `run_complete` ends with. A consumer whose stream is cut before `run_complete` can now see what the run consumed. The field is optional and nothing else changes.
- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

## 0.13.0

### Minor Changes

- v0.26.0 — Self-improving skills, serverless runtime, scheduled delivery.

  Skills: `@tuttiai/skills` (new package, 0.1.0) ships the `SkillStore` contract and `InMemorySkillStore` reference. `@tuttiai/core` wires a closed loop around it — `TrajectoryObserver` records every tool call of a successful run, `SkillProposer` asks the score's LLM to synthesise a `SkillCandidate` from a trajectory window with dedupe against prior candidates, `SkillExecutor` projects approved skills into callable tools so the agent invokes them like a voice tool. Permissions for a skill are the union of constituent tools' permissions — checked at run start, not invocation. Gated on `score.skills.enabled` + a supplied `skillStore`; zero runtime cost when off. New events: `skill:candidate_proposed`, `skill:approved`, `skill:rejected`, `skill:invoked`, `skill:trajectory_observed`. CLI surface: `tutti-ai skills list | proposed | review [id] | reject <id> --reason`.

  Serverless runtime: `@tuttiai/deploy` adds `modal` and `daytona` to `DeployTarget`. Modal bundles emit `modal_app.py` running the Tutti Node server inside `node:20-bookworm-slim`, declaring `manifest.secrets` as `modal.Secret.from_name("tutti-<lowercase>")`, surfacing `manifest.env` as `env=`, exposing via `@modal.web_server(port=3000, startup_timeout=120)`. Daytona bundles emit a devcontainer + `.daytona/snapshots.yaml` + `daytona.sh` for always-warm agent envs. New CLI: `tutti-ai deploy verify-hibernate` checks scores against the serverless-hibernation contract. Nightly Modal smoke workflow polls `/health` end-to-end and tears down with `modal app stop`.

  Scheduled delivery: `AgentScheduleConfig` gains optional `deliver` (slack/discord/telegram/email/whatsapp) and `deliver_format` (text/markdown). After each successful scheduled run the engine dispatches the agent's output through the matching voice's shared `forToken` / `forKey` wrapper. Delivery failures are absorbed (`schedule:delivery_failed`) and never crash the timer; success fires `schedule:delivered`. Missing voice packages fail fast at schedule registration with a precise "Install `@tuttiai/<platform>`" error.

  Migration: fully additive — no breaking changes. The `skills` block is opt-in, the `deliver` field is optional, new deploy targets sit alongside the existing four.

  Known: five npm-audit advisories (4 high, 1 moderate) in transitive deps of `@tuttiai/telemetry` (OpenTelemetry SDK / protobufjs chain). Documented in `SECURITY-NOTES-v0.26.0.md`. Clearing them requires an OpenTelemetry SDK breaking-change upgrade, scheduled for v0.26.1.

## 0.11.3

### Patch Changes

- `BudgetConfig` gains `max_cost_usd_per_day?: number` and `max_cost_usd_per_month?: number`. `budget:warning` and `budget:exceeded` events gain optional `scope: 'run' | 'day' | 'month'` and numeric `limit`. All additions are non-breaking.

## [Unreleased]

### Added

- Zod schemas and inferred types for the server's cost runs, cost tools, cost budgets and interrupts responses (`CostRunsResponseSchema`, `CostToolsResponseSchema`, `CostBudgetsResponseSchema`, `InterruptWireSchema`, `InterruptsPendingResponseSchema`).

### Patch Changes

- `BudgetConfig` gains optional `max_cost_usd_per_day` and `max_cost_usd_per_month`. Enforced by the runtime against a `RunCostStore` (UTC calendar buckets); breaches throw `BudgetExceededError` with `scope: 'day' | 'month'`.
- `budget:warning` and `budget:exceeded` events gain optional `scope: 'run' | 'day' | 'month'` and numeric `limit`. Existing payload fields unchanged.

## 0.11.2

### Patch Changes

- Add `RealtimeAgentConfig` type and `AgentConfig.realtime?: RealtimeAgentConfig | false` field. Mirrors `@tuttiai/realtime`'s `RealtimeConfig` shape so `@tuttiai/types` keeps its zero-runtime-dep invariant (same pattern as `DeployConfig`).

## 0.11.1

### Patch Changes

- Add DeployConfig and DeployTarget types; AgentConfig gains optional deploy field
