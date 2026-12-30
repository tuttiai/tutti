# @tuttiai/cli

## 0.24.0

### Minor Changes

- ee818b9: Add `tutti-ai eval run --fail-on-skip`, which fails the run when any scorer result was skipped, and print `Skipped: N` in every run summary.
- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 8db9bfb: `run` redacts key-shaped strings from provider errors, `publish` stops when the registry branch or file update fails, `traces`, `cost`, `interrupts` and `publish` requests time out, and `deploy` refuses a deployment name that is not safe to write into generated scripts.
- 8db9bfb: `tutti-ai init` refuses a project name that resolves outside the current directory, and the voice registry request made by `search` and `voices` now times out after 10 seconds.
- 765c078: `tutti-ai add`, `outdated` and `upgrade` validate package names before calling npm and run it without a shell, closing a command-injection path through crafted names.
- 26a8f9b: `tutti-ai add postgres` and `tutti-ai search postgres` now resolve to the `@tuttiai/postgres` voice instead of the `pg` driver.
- 81fd5e7: `tutti-ai search` and `tutti-ai voices` now validate the voice registry response and fall back to the built-in list, with a warning, when it is malformed, partial or oversized; the registry's `tools_count` is used when present.
- a24ad5a: New project templates and the `schedule` and `schedules trigger` commands now default to `claude-sonnet-5-5` instead of the retired `claude-sonnet-4-20250514`.
- 1f70f71: `tutti-ai update` runs npm, yarn and pnpm with argument arrays instead of shell command strings, and `tutti-ai studio` opens the browser only for a plain `http://host:port/studio` URL, so a crafted `--host` can no longer reach `cmd.exe` on Windows.
- dc1d886: Add `merge_pull_request` to the GitHub voice, so an agent team that owns a repository can land its own pull requests once they pass.

  It takes `owner`, `repo`, `pr_number`, `expected_head_sha` (required) and `merge_method` (`merge`, the default, `squash` or `rebase`). GitHub merges only at that head, so commits pushed after the agent read the checks are never merged unseen; a moved head comes back as a 409 with a fix hint, and a draft, a conflict or a blocking repository rule as a 405. It does not read CI or reviews itself: deciding a pull request is ready stays with the caller's instructions.

  Marked `destructive: true`, so HITL-enabled runtimes gate it behind approval by default. This reverses 0.2.0's "no merge tool" on purpose: the gate, not the absence of the tool, is what keeps merges with a person where they should be. `create_pull_request`'s description now points to it. `GitHubVoice` exposes 23 tools; `tutti-ai search`'s built-in count for `github` moves from 22 to 23.

- 9bc78a2: Add `list_pull_request_checks` and `get_check_run_log` to the GitHub voice, so an agent that opens a pull request can see whether CI passed and, when it did not, why.

  `list_pull_request_checks` takes `owner`, `repo` and `pr_number`, resolves the pull request's head commit and lists every check run on it (name, status, conclusion, start and completion times, link, `check_run_id`, and the output title and summary, truncated) and every commit status, opening with one overall line such as `Overall: 3 passed, 1 failed, 0 pending, 0 skipped (verdict: failing)`. The verdict is `green` only when at least one check exists and none failed or is still running.

  `get_check_run_log` takes `owner`, `repo`, `check_run_id` and an optional `tail_lines` (default 150, at most 1000), downloads that GitHub Actions job's log and returns only its last lines, capped at 40,000 characters. A check run from another app, an expired log, a job still running and a token without Actions read access each come back as an error with a hint.

  Both are read-only and not destructive. `GitHubVoice` now exposes 15 tools; its constructor and options are unchanged. `tutti-ai search`'s built-in tool count for `github` moves from 13 to 15.

- c8e97e8: Add seven tools to the GitHub voice so an agent can keep a pull request moving without stopping for a person, and page `get_file_contents`.

  `edit_file` takes `owner`, `repo`, `branch`, `path`, `message` and `edits` (1 to 50 `{ old_text, new_text }`), reads the whole file at the branch head, applies the replacements in order and commits the result. Each `old_text` must occur exactly once or nothing is committed. It refuses the default branch and never force-updates, as `commit_files` does.

  `update_pull_request` changes a pull request's title and/or description. `mark_ready_for_review` takes a draft out of draft. `update_pull_request_branch` merges the base into the pull request's branch, as GitHub's "Update branch" does. `create_review` submits an `APPROVE`, `REQUEST_CHANGES` or `COMMENT` review with a body. `rerun_workflow_job` re-runs a failed, cancelled or timed-out GitHub Actions job by its `check_run_id` and refuses one still running or one that passed. `get_commit` returns one commit's message, parents and per-file patches, capped at 40,000 characters.

  `get_file_contents` takes `offset` and `limit` (lines, at most 5,000, and 40,000 characters a page). Every file read now opens with a line giving the lines returned, the total lines and bytes, and whether the read is complete or `PARTIAL` with the next offset. Files over 1 MB are read as blobs instead of coming back empty.

  Every new tool that writes is marked `destructive: true`. `GitHubVoice` now exposes 22 tools; its constructor and options are unchanged. `tutti-ai search`'s built-in count for `github` moves from 15 to 22.

- Updated dependencies [97a7484]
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
- Updated dependencies [e908b8c]
- Updated dependencies [d14f440]
- Updated dependencies [040ca84]
- Updated dependencies [25b33e8]
- Updated dependencies [84c9ff8]
- Updated dependencies [1534984]
- Updated dependencies [426d5f3]
- Updated dependencies [e508933]
- Updated dependencies [88be026]
- Updated dependencies [58667fb]
- Updated dependencies [ef77aa0]
- Updated dependencies [afdc72f]
- Updated dependencies [3742fbc]
- Updated dependencies [d0b8231]
- Updated dependencies [b8a1224]
- Updated dependencies [b0d5da7]
- Updated dependencies [a7cd6e7]
- Updated dependencies [d95f7c3]
- Updated dependencies [ab9a55c]
- Updated dependencies [e81435b]
- Updated dependencies [7900aa2]
- Updated dependencies [5a16692]
- Updated dependencies [89f727f]
- Updated dependencies [592af9e]
- Updated dependencies [a618807]
- Updated dependencies [0432771]
- Updated dependencies [fe1515b]
- Updated dependencies [7286f64]
- Updated dependencies [ae8784e]
- Updated dependencies [58dc3f5]
- Updated dependencies [d9b6c92]
  - @tuttiai/server@0.6.0
  - @tuttiai/core@0.24.0
  - @tuttiai/deploy@0.3.0
  - @tuttiai/inbox@0.2.0
  - @tuttiai/types@0.14.0
  - @tuttiai/skills@0.2.0

## 0.23.0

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

- Updated dependencies [734010d]
- Updated dependencies [91a045e]
- Updated dependencies
  - @tuttiai/deploy@0.2.0
  - @tuttiai/types@0.13.0
  - @tuttiai/core@0.23.0
  - @tuttiai/inbox@0.2.0

## 0.21.0

### Minor Changes

- Add cost-analysis commands. All three talk to a running `tutti-ai serve` process (HTTP) and read from the runtime's `RunCostStore`:

  - `tutti-ai analyze costs [--last 7d|<N>h] [--agent <id>]` — top runs by cost, daily-spend unicode sparkline, and burn-rate optimisation hints (compares daily average against each agent's `max_cost_usd_per_month`). Includes a "Top tools (live window)" section when `/cost/tools` returns data, plus caching and `model: 'auto'` suggestions when tool-call patterns warrant them.
  - `tutti-ai report costs [--last 7d|30d] [--agent <id>] [--format text|json|csv]` — exportable cost report.
  - `tutti-ai budgets [--agent <id>]` — per-agent budget config and current daily/monthly spend with percentage figures.

  Sparkline is hand-rolled unicode (`▁▂▃▄▅▆▇█`); no new runtime dep.

### Patch Changes

- Updated dependencies
- Updated dependencies
- Updated dependencies
  - @tuttiai/core@0.21.0
  - @tuttiai/server@0.5.0
  - @tuttiai/types@0.11.3

## [Unreleased]

### Fixed

- `run` (including `-p`) redacts key-shaped strings from provider error messages before printing them.
- `publish` fails with exit 1 and a redacted message when the registry branch or file update is rejected, instead of going on to open a PR, and its GitHub requests time out after 15 seconds.
- `traces`, `cost` and `interrupts` requests time out after 30 seconds (the `traces tail` stream is unchanged).
- `deploy` refuses a deployment name (the agent key, when `deploy.name` is not set) that is not safe to write into generated scripts, with a hint to set `deploy.name`.
- `tutti-ai init` refuses a project name that resolves outside the current directory (for example `../x`) instead of scaffolding there, and `tutti-ai search` and `voices` time out the registry request after 10 seconds instead of hanging.
- `update` runs npm, yarn and pnpm with argument arrays rather than shell command strings, and `studio` opens the browser only for a plain `http://host:port/studio` URL (a crafted `--host` could otherwise reach `cmd.exe` on Windows).
- The cost and interrupts commands now validate server responses and, when a response is malformed, exit with a clear error naming the endpoint instead of crashing.

### Minor Changes

- New cost-analysis commands that talk to a running `tutti-ai serve` process:
  - `tutti-ai analyze costs [--last 7d|<N>h] [--agent <id>]` — top runs by cost, daily-spend unicode sparkline, and burn-rate optimisation hints (compares daily average against each agent's `max_cost_usd_per_month`).
  - `tutti-ai report costs [--last 7d|30d] [--agent <id>] [--format text|json|csv]` — exportable cost report; CSV is suitable for spreadsheets and billing tools.
  - `tutti-ai budgets [--agent <id>]` — per-agent budget config and current daily/monthly spend with percentage-of-budget figures.
- Sparkline is hand-rolled unicode (`▁▂▃▄▅▆▇█`); no new runtime dep.
- Pure render helpers in `cost-render.ts` (mirrors `traces-render.ts` pattern) so formatting and hint logic stay unit-tested without HTTP. 36 render tests.
- `analyze costs` now also surfaces a "Top tools (live window)" table when the server's `/cost/tools` route returns data, plus two extra optimisation hints driven by the same data:
  - **Caching hint** — fires when a single tool was called ≥10 times in the live tracer window, suggesting `cache: { enabled: true }`.
  - **`model: 'auto'` hint** — fires when ≥60% of recent tool-driven turns ran on small inputs (avg <800 tokens/call) yet the run cost is non-trivial, cross-promoting the SmartProvider routing path.
    Both sections are explicitly framed as a **live window** ("X spans collected since &lt;timestamp&gt;") so users don't read these counts as authoritative all-time totals — they're bounded by the in-memory tracer ring buffer (default 1000 spans, lost on server restart).

## 0.20.0

### Minor Changes

- Add `tutti-ai studio` command — opens visual agent IDE in browser

### Patch Changes

- Updated dependencies
  - @tuttiai/server@0.3.0

## 0.19.0

### Minor Changes

- Add `tutti-ai deploy` command with dry-run, status, logs, and rollback subcommands

### Patch Changes

- Updated dependencies
- Updated dependencies
- Updated dependencies
  - @tuttiai/core@0.20.1
  - @tuttiai/deploy@0.1.0
  - @tuttiai/types@0.11.1

## 0.17.0

### Minor Changes

- Add `tutti-ai eval record/list/run` commands with CI mode, JUnit XML output, and diff display

### Patch Changes

- Updated dependencies
  - @tuttiai/core@0.18.0

## 0.16.0

### Minor Changes

- Add `tutti-ai interrupts` interactive TUI and approve/deny CLI commands

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @tuttiai/core@0.17.0
  - @tuttiai/server@0.2.0

## 0.15.0

### Minor Changes

- Add `tutti-ai memory` commands for user memory management: list, search, add, delete, clear, export

### Patch Changes

- Updated dependencies
  - @tuttiai/core@0.16.0

## 0.14.0

### Minor Changes

- Add `tutti-ai traces list/show/tail` commands for local trace inspection

### Patch Changes

- Updated dependencies
  - @tuttiai/core@0.15.0
