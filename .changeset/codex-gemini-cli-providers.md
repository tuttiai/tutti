---
"@tuttiai/core": minor
"@tuttiai/server": minor
---

Add `CodexCliProvider` and `GeminiCliProvider`, which answer through the locally installed Codex CLI (`codex exec`) and Gemini CLI (`gemini -p`) and their own sign-in, so you can run your own agents on a ChatGPT or Google subscription instead of an API key. Every native tool, MCP server and extension is switched off, and Tutti's tools travel as JSON in the reply. A reply with no text and no tool call is asked again once; a second one is a `ProviderError`. The server image selects them with `TUTTI_PROVIDER=codex-cli` or `TUTTI_PROVIDER=gemini-cli`; build the image with `--build-arg CODEX_VERSION=<version>` or `--build-arg GEMINI_CLI_VERSION=<version>` to include the CLI. Google's terms say driving the Gemini CLI sign-in from third-party software may get the account suspended.
