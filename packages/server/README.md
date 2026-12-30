# @tuttiai/server

HTTP server for [Tutti](https://tutti-ai.com) — expose your multi-agent score as a REST API with SSE streaming, bearer-token auth, rate limiting, and CORS.

## Install

```bash
npm install @tuttiai/server
```

Peer dependencies: `@tuttiai/core` and `@tuttiai/types`.

## Quick start

```typescript
import { TuttiRuntime, AnthropicProvider, defineScore } from "@tuttiai/core";
import { createServer } from "@tuttiai/server";

const score = defineScore({
  name: "my-api",
  provider: new AnthropicProvider(),
  agents: {
    assistant: {
      name: "assistant",
      model: "claude-sonnet-5-5",
      system_prompt: "You are a helpful assistant.",
      voices: [],
    },
  },
});

const runtime = new TuttiRuntime(score);
const app = await createServer({
  port: 3847,
  host: "0.0.0.0",
  runtime,
  agent_name: "assistant",
});

await app.listen({ port: 3847, host: "0.0.0.0" });
```

Or use the CLI:

```bash
tutti-ai serve --port 3847 --watch
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/run` | Run agent to completion. Returns `{ output, session_id, turns, usage, cost_usd, duration_ms }`. |
| `POST` | `/run/stream` | SSE stream: `turn_start`, `tool_call`, `approval_requested`, `tool_result`, `content_delta`, `turn_end`, `run_complete`, or `error`. |
| `GET` | `/sessions/:id` | Retrieve session conversation history. |
| `GET` | `/health` | `{ status: "ok", version, uptime_s }`. |

## Configuration

```typescript
interface ServerConfig {
  port: number;                          // Default: 3847
  host: string;                          // Default: "127.0.0.1"
  runtime: TuttiRuntime;                 // Pre-built runtime
  agent_name: string;                    // Agent key in the score
  api_key?: string;                      // Falls back to TUTTI_API_KEY env
  rate_limit?: { max: number; timeWindow: string } | false;
  cors_origins?: string | string[];      // Falls back to TUTTI_ALLOWED_ORIGINS env
  timeout_ms?: number;                   // Default: 120_000
  stream_heartbeat_ms?: number;          // Default: 15_000; 0 turns it off
}
```

### Approvals on `/run/stream`

When a tool call needs a person's approval (see `requireApproval` on the agent; tools marked
`destructive: true` are gated by default) and the runtime has an `InterruptStore`, the run pauses
and the stream says so:

```
data: {"event":"approval_requested","interrupt_id":"...","session_id":"...","tool_name":"create_pull_request","tool_args":{...}}
```

The stream stays open. `POST /interrupts/:id/approve` resumes the run on the same stream, so
`tool_result` and `run_complete` follow. `POST /interrupts/:id/deny` ends the run, and the stream
closes with an `error` frame whose `message` carries the denial reason.

A paused run writes nothing, and undici's `fetch` aborts a response body after 300 seconds without
a chunk. So `/run/stream` writes an SSE comment, `: heartbeat`, every `stream_heartbeat_ms` for as
long as the stream is open. SSE clients discard comments; a hand-written parser should skip any
line starting with `:`.

Closing the connection cancels the run. It makes no further model call and runs no further tool.
A pending approval is resolved as denied with the reason `run aborted`, unless the approvals and
checkpoints are durable (the image with `TUTTI_PG_URL` or `TUTTI_STATE_DIR`): then it stays
pending, and approving it later resumes the run. `POST /run` does the
same when its client disconnects or when it answers `504`. To pick a run back up later, start a
new one on the same `session_id`.

## Middleware

Registered in order: request ID → CORS → rate limit → bearer auth → global error handler → routes.

- **Request ID**: `x-request-id` header on every response (echoes client ID or generates UUID).
- **CORS**: `@fastify/cors` with `Authorization` + `Content-Type` allowed headers.
- **Rate limit**: `@fastify/rate-limit` at 60 req/min per API key by default.
- **Auth**: constant-time bearer-token comparison; `/health` is public.
- **Error handler**: maps `TuttiError` subtypes to HTTP status codes; hides stack traces in production.

## Docker

```bash
docker build -t tutti-server .
docker run -p 3847:3847 -e TUTTI_API_KEY=key -e ANTHROPIC_API_KEY=sk-... tutti-server
```

See the repo root `docker-compose.yml` for a full stack with Postgres and Redis.

`TUTTI_PROVIDER=claude-code` answers through the Claude Code CLI and its own login instead of an
API key. The stock image does not carry the CLI; build one that does with
`--build-arg CLAUDE_CODE_VERSION=<exact version>`, and pass `CLAUDE_CODE_OAUTH_TOKEN` from
`claude setup-token` rather than `ANTHROPIC_API_KEY`. It is for your own agents on your own
machine; see the providers guide.

The image runs one agent configured entirely by environment:

| Variable | Default | Meaning |
|---|---|---|
| `TUTTI_AGENT_NAME` | `assistant` | The agent's key |
| `TUTTI_SYSTEM_PROMPT` | `You are a helpful assistant.` | Its system prompt |
| `TUTTI_PROVIDER`, `TUTTI_MODEL` | `anthropic`, a Sonnet model | Provider (`anthropic`, `openai`, `gemini` or `claude-code`) and model |
| `TUTTI_VOICES` | none | JSON array of `{ "voice", "options", "only"? }` |
| `TUTTI_PERMISSIONS` | none | Comma-separated: `network`, `filesystem`, `shell`, `browser` |
| `TUTTI_MAX_TURNS`, `TUTTI_MAX_TOOL_CALLS` | runtime defaults | Loop limits |
| `TUTTI_TOOL_TIMEOUT_MS` | 30000 | How long one tool call may run before it fails |
| `TUTTI_MAX_COST_USD` | none | Hard cost ceiling per run |
| `TUTTI_REQUIRE_APPROVAL` | `destructive` | Which tool calls wait for a person, below |
| `TUTTI_STATE_DIR` | none | Absolute directory to keep sessions and approvals in across restarts, below |
| `TUTTI_PG_URL` | none | Postgres for pending approvals and pause checkpoints, chosen before `TUTTI_STATE_DIR` |

Without `TUTTI_STATE_DIR`, sessions live in memory (at most 1,000, each dropped after 24 hours
unused) and a restart loses them. With it, each session is a file under `<dir>/sessions/`, so a
run given an earlier `session_id` continues it after a restart, and `GET /sessions/:id` still
finds it. The same bounds apply, and an evicted session's file is deleted. For
`TUTTI_PROVIDER=claude-code`, the map from each conversation to its Claude Code session is kept
in `<dir>/claude-code-sessions.json`, and the CLI runs with `CLAUDE_CONFIG_DIR=<dir>/claude`
unless that variable is already set, because the CLI keeps the sessions themselves there. The
image creates `/state` owned by `tutti`, so a named volume mounted there needs no further setup.
Pending approvals are kept in `<dir>/interrupts/<id>.json` and the turn each paused run stopped at
in `<dir>/checkpoints/<session>/<turn>.json` (mode 0600), unless `TUTTI_PG_URL` is set, which
keeps them in Postgres instead.
A directory the server cannot create or write is logged and set aside: sessions stay in memory
and the CLI's environment is left as it was.

```bash
docker run -p 3847:3847 -v tutti-state:/state \
  -e TUTTI_STATE_DIR=/state \
  -e TUTTI_PROVIDER=claude-code -e CLAUDE_CODE_OAUTH_TOKEN=... tutti-server:claude-code
```

The image carries every voice the framework ships, and each entry's `options` is validated by
that voice's own `.strict()` config schema, credentials included:

| Voice | Needs | Credential in `options` |
|---|---|---|
| `github`, `slack`, `discord`, `telegram` | `network` | `token` |
| `email` | `network` | `imap.password`, `smtp.password` |
| `web` | `network` | none |
| `whatsapp` | `network` | `accessToken`, beside `phoneNumberId` |
| `twitter` | `network` | `bearer_token`, or the four OAuth 1.0a values to write |
| `stripe` | `network` | `api_key` |
| `postgres` | `network` | `connection_string` |
| `rag` | `network` | `embeddings.api_key` |
| `knowledge` | `network` | `token`, beside the service `url` |
| `notion` | `network` | `token` |
| `linear` | `network`, plus `filesystem` when `files_dir` is set | `api_key` |
| `metabase` | `network` | `api_key`, beside the instance `url` |
| `sentry` | `network` | `auth_token`, beside the region `base_url` and the `org` |
| `gcloud` | `network` | `service_account_key`, beside the `project` |
| `mcp` | `network` | none; `server` is a command the image runs |
| `playwright` | `network`, `browser` | none |
| `filesystem` | `filesystem` | none |
| `sandbox` | `shell` | none |

`only` keeps just the named tools. `sandbox` and `mcp` have no tools until a run's `setup()`
builds them, so their `only` is checked then, and an unknown name fails that run rather than the
start. Every voice needs the permissions it declares, and any other refusal (an unknown voice,
an unknown option or tool, a missing permission) stops the process before it listens. No refusal
ever quotes an option's value.

Three things about the image matter to the heavier voices:

- **`/app` is owned by root and read-only to the agent.** The server runs as `tutti`, and so does
  anything `filesystem` writes or `sandbox` runs, so neither can rewrite the server. The working
  directory is `/work`, which `tutti` owns, and relative paths land there.
- **Playwright launches the image's Chromium**, `/usr/bin/chromium`, named by
  `TUTTI_CHROMIUM_PATH`. The path is read from the image's environment and deliberately not from
  `options`, because a document able to name the browser binary could name any binary.
- **A shell reads the environment.** `sandbox` passes its whole environment to the code it runs,
  and an `mcp` server or `sandbox` code can read its parent's, so an agent holding either can
  read every credential in `TUTTI_VOICES` and the model key beside it. Give those voices to an
  agent that holds no other credential.

```bash
docker run -p 3847:3847 -e TUTTI_API_KEY=key -e ANTHROPIC_API_KEY=sk-... \
  -e TUTTI_PERMISSIONS=network \
  -e TUTTI_VOICES='[{"voice":"github","options":{"token":"ghp_..."},"only":["list_issues","get_issue"]}]' \
  tutti-server
```

The image's runtime always carries an in-memory interrupt store, so a gated tool call pauses
for a person instead of failing the run. `TUTTI_REQUIRE_APPROVAL` says which calls are gated:

| Value | Gated |
|---|---|
| unset, empty or `destructive` | Tools marked `destructive: true`, such as GitHub's `create_pull_request` |
| `none` | Nothing, destructive tools included |
| `all` | Every tool call |
| `send_*, create_issue` | The named tools, plus destructive ones |

A list is comma-separated, and each item is a tool name or glob of letters, digits and
`_ * . -`; anything else stops the start. Only `*` is a wildcard, and `?` is refused because the
matcher would read it as a literal.
Approve or deny with `POST /interrupts/:id/approve` or `/deny`, taking the id from the
`approval_requested` frame on `/run/stream` or from `GET /sessions/:id/interrupts`. With
`TUTTI_PG_URL` or `TUTTI_STATE_DIR`, pending approvals survive a restart: `GET /interrupts/pending`
lists them again, and approving one resumes its run from where it paused without running finished
tool calls again; its answer lands on `GET /sessions/:id`. Without either, they live in memory, a
restart forgets them, and a warning says so at start. The started log line carries
`durability: postgres|file|memory`. A record that cannot be read answers 500
`interrupt_record_corrupt`.

```bash
docker run -p 3847:3847 -e TUTTI_API_KEY=key -e ANTHROPIC_API_KEY=sk-... \
  -e TUTTI_PERMISSIONS=network -e TUTTI_REQUIRE_APPROVAL='create_issue' \
  -e TUTTI_VOICES='[{"voice":"github","options":{"token":"ghp_..."}}]' \
  tutti-server
```

`docker inspect` shows every variable, credentials in `TUTTI_VOICES` included. Anyone who can
inspect containers on the host can read them.

## License

Apache 2.0
