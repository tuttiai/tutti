---
"@tuttiai/inbox": patch
---

A failed `start()` stops the adapters it had already started and can be retried, and an `inbox:error` for a failed reply send carries `stage: "reply"` on a user's first message.
