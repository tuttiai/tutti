---
"@tuttiai/discord": patch
---

Audit fixes for the Discord voice. Channel, guild, message and user IDs are validated as numeric snowflakes so they cannot alter a request path. Rate-limit waits longer than 15 seconds are rejected instead of silently slept through, and the error reports when to retry. Discord bot tokens (which `SecretsManager` does not recognise) and the exact configured token are redacted from errors. `list_messages` and `list_members` return a paging hint (`before` / `after`), and every tool that returns other people's text labels it as untrusted content.
