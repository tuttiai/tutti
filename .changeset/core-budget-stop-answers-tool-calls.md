---
"@tuttiai/core": patch
---

A run stopped by its token budget on a response that asked for tools now answers each of those calls in the saved session, so the next run on that session is not refused by the provider for a tool call without a result. It also makes no further model call after the budget stop.
