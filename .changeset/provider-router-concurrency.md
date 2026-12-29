---
"@tuttiai/core": patch
"@tuttiai/router": patch
---

Fix two concurrency bugs. The Gemini provider used the function name as the tool-call id, so two parallel calls to one function shared an id and their results could be matched to the wrong call; each call now gets a unique id, and the function name Gemini needs on a `functionResponse` is recovered from the matching `tool_use` in the history. The router kept its decision on the instance, so concurrent calls could read each other's; `SmartProvider` now also records each call's decision against the request object (read with the new `getDecisionFor(request)`), and the runner prices and attributes `model: 'auto'` calls from it. `getLastDecision()` is unchanged and documented as the most recent decision of any call.
