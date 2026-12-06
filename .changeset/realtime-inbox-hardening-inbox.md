---
"@tuttiai/inbox": patch
---

A webhook redelivery is no longer processed twice. Adapters now set the optional `platform_message_id` (Telegram, Slack, WhatsApp, Discord, email) and the inbox drops a message whose platform, chat and message id it accepted in the last ten minutes, remembering at most 10,000. Tune or turn it off with the new optional `dedupe` config. A message without an id is processed as before.
