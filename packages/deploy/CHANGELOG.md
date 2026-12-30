# @tuttiai/deploy

## 0.3.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- e908b8c: Audit of the deploy bundle generators. Every renderer now checks its manifest against the same allowlists as `buildDeployManifest` (name, region, env and secret names, health path, scale), so a hand-built manifest cannot carry a quote, newline or shell syntax into a Dockerfile, compose file, `deploy.sh`, `fly.toml`, `modal_app.py` or `daytona.sh`. `region` must be a platform region id. `fly.toml` strings escape every control character TOML forbids raw, Python literals escape control characters and NUL as `\xNN`, and compose quotes a value ending in `:` and escapes the YAML line breaks U+0085, U+2028 and U+2029. Bundle files are written through one helper that refuses a path outside the bundle directory and never writes through a symlink at a file or sub-directory name. The Daytona `.gitignore` now excludes `.env` files. The plaintext-secret check in `env` also recognises OpenAI project keys, PEM private keys, AWS access key ids, Slack and GitHub tokens and Stripe live keys, and `buildEnvExample` rejects names that are not env var names.
- d14f440: The generated Daytona `snapshots.yaml` no longer carries a bare TODO: it explains that the hibernation fields may be ignored and links https://github.com/tuttiai/tutti/issues/67.
- 040ca84: Dockerfile `ENV` values are now escaped the way Docker reads them. `$` was expanded at build time (`$HOME` and `${X}` did not stay literal). Values now escape `\`, `"` and `$`, so Docker reads back what the manifest holds, and plain values produce the same output as before. A Dockerfile `ENV` cannot hold a real newline, so a newline, carriage return or tab is still written as `\n`, `\r` or `\t` exactly as before (apps that decode a PEM key from an env var keep working), and `buildDockerfile` now logs one warning per such variable saying the app must decode the escapes. Compose, Fly, Modal and Daytona output is unchanged.
- 25b33e8: Generated deploy files treat config values as data. The health check URL is single-quoted in the shell-form `HEALTHCHECK` and JSON-encoded in compose (it was interpolated raw), and a path that cannot be quoted safely (whitespace, quotes, backslash, backtick, `$`) is refused while query strings stay valid, compose env values with a newline or `$` are quoted and escaped, and Modal env strings escape line breaks so a value cannot inject a YAML key or a line of Python.
- 426d5f3: Redact stateless GitHub App installation tokens in full, in every path. GitHub's `ghs_APPID_JWT` format (about 520 characters, rolled out from 27 April 2026) holds underscores, dashes and dots, so the old `ghs_` pattern, which stopped at the first underscore, left the whole token in the output. The patterns no longer depend on a word boundary, so a token that follows a newline or tab is caught when an event payload is redacted as JSON, and they no longer require a numeric app id. The telemetry span redactor and the deploy secret-like check now recognise the same tokens. Ordinary snake*case words that start with `ghs*` are still left alone.
- Updated dependencies [6302f76]
- Updated dependencies [d580ea4]
- Updated dependencies [f8075cd]
- Updated dependencies [5e2117f]
- Updated dependencies [d525b18]
- Updated dependencies [53efbb1]
- Updated dependencies [2fe1329]
- Updated dependencies [db014e3]
- Updated dependencies [c344e1d]
- Updated dependencies [c53b001]
- Updated dependencies [4b78f58]
- Updated dependencies [e362198]
- Updated dependencies [0b17d2c]
- Updated dependencies [447d51f]
- Updated dependencies [8e0bf11]
- Updated dependencies [f57bcd3]
- Updated dependencies [9cb8f78]
- Updated dependencies [189adbc]
- Updated dependencies [d38d2a4]
- Updated dependencies [6ce0c27]
- Updated dependencies [f379ff5]
- Updated dependencies [4e0f026]
- Updated dependencies [f5a6444]
- Updated dependencies [e71d3e6]
- Updated dependencies [3d8ebd5]
- Updated dependencies [f540f74]
- Updated dependencies [1e20f24]
- Updated dependencies [92e67da]
- Updated dependencies [ab88934]
- Updated dependencies [d6665c9]
- Updated dependencies [b08516e]
- Updated dependencies [84c9ff8]
- Updated dependencies [1534984]
- Updated dependencies [426d5f3]
- Updated dependencies [e508933]
- Updated dependencies [afdc72f]
- Updated dependencies [3742fbc]
- Updated dependencies [d0b8231]
- Updated dependencies [b0d5da7]
- Updated dependencies [a7cd6e7]
- Updated dependencies [a618807]
- Updated dependencies [fe1515b]
- Updated dependencies [7286f64]
- Updated dependencies [ae8784e]
- Updated dependencies [58dc3f5]
- Updated dependencies [d9b6c92]
  - @tuttiai/core@0.24.0
  - @tuttiai/types@0.14.0

## 0.2.0

### Minor Changes

- 734010d: Add Daytona as a deploy target — `tutti-ai deploy --target daytona` (or `target: "daytona"` in the score) generates a devcontainer bundle (`.devcontainer/devcontainer.json`, `.daytona/snapshots.yaml`, `.gitignore`, `daytona.sh`) for an always-warm agent dev environment. Forwards port 3000, pins `tutti-ai@latest`, runs `daytona create --no-ide` followed by `daytona ssh -- tutti-ai serve …`.

  Note: the `.daytona/snapshots.yaml` field names (`idle_minutes_until_hibernate`, `auto_resume`) are not verified against the current Daytona schema and the file ships with a TODO banner — hibernation may need to move into `daytona sandbox create` flags in a follow-up.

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
  - @tuttiai/core@0.23.0

## 0.1.0

### Minor Changes

- Add one-command deploy targeting Docker, Railway, and Fly.io with secrets validation, env var scanning, and deploy.sh generation

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @tuttiai/core@0.20.1
  - @tuttiai/types@0.11.1
