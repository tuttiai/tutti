# @tuttiai/inbox

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 88be026: Inbound message text is now wrapped with `PromptGuard` before it reaches the agent. Anyone who can message the bot controls that text, and it went to `runtime.run` as plain input. The inbox now fences it the way tool results are fenced: `[TOOL RESULT: inbox:<platform> message]` around the sender's unchanged words, the fence's own markers defused if the sender types them, and an injection warning added when the text matches a known override pattern. This is applied in one place, so Telegram, Slack, Discord, WhatsApp and email all get it. The Telegram adapter has no webhook mode (it only long-polls), so there is no webhook secret to verify.
- 58667fb: A failed `start()` stops the adapters it had already started and can be retried, and an `inbox:error` for a failed reply send carries `stage: "reply"` on a user's first message.
- ef77aa0: The Telegram adapter drops messages sent by other bots, so two bots in one chat cannot reply to each other forever.
- b8a1224: A webhook redelivery is no longer processed twice. Adapters now set the optional `platform_message_id` (Telegram, Slack, WhatsApp, Discord, email) and the inbox drops a message whose platform, chat and message id it accepted in the last ten minutes, remembering at most 10,000. Tune or turn it off with the new optional `dedupe` config. A message without an id is processed as before.
