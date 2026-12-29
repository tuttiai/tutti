---
"@tuttiai/core": patch
---

A durable run now deletes its checkpoints when it completes, so the next run on the same session no longer restores the stale checkpoint and drops its new input (#153). A failed or aborted run still keeps them.
