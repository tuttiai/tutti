---
"@tuttiai/router": patch
---

Harden `SmartProvider`: a throwing `on_decision` or `on_fallback` hook no longer fails or reroutes the call, a caller that has aborted no longer triggers a fallback call, a model id matching an `Object.prototype` key no longer yields a `NaN` cost estimate, and an unusable config (unknown tier name, empty model id, negative pricing, negative or non-finite `max_cost_per_run_usd`) now fails at construction with a message naming the field.
