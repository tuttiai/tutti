---
"@tuttiai/inbox": patch
---

Inbound message text is now wrapped with `PromptGuard` before it reaches the agent. Anyone who can message the bot controls that text, and it went to `runtime.run` as plain input. The inbox now fences it the way tool results are fenced: `[TOOL RESULT: inbox:<platform> message]` around the sender's unchanged words, the fence's own markers defused if the sender types them, and an injection warning added when the text matches a known override pattern. This is applied in one place, so Telegram, Slack, Discord, WhatsApp and email all get it. The Telegram adapter has no webhook mode (it only long-polls), so there is no webhook secret to verify.
