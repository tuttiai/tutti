---
"@tuttiai/slack": patch
---

Audit fixes for the Slack voice. Channel, ts and user inputs are validated as Slack IDs (a `#name` is still accepted where posting) so they cannot carry extra request fields. The default client rejects rate-limited calls instead of sleeping through them for up to half an hour, and the error reports Retry-After. `list_messages`, `list_channels` and `list_members` accept a `cursor` and return `next_cursor`, `get_message` caps very long bodies, and every tool that returns other people's text labels it as untrusted content.
