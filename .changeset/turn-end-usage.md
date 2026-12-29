---
"@tuttiai/types": minor
"@tuttiai/core": minor
"@tuttiai/server": minor
---

`turn:end` events, and the `turn_end` frame on `POST /run/stream`, now carry the run's cumulative token `usage` (`input_tokens`, `output_tokens`, and the cache fields when the provider reports them), the same shape `run_complete` ends with. A consumer whose stream is cut before `run_complete` can now see what the run consumed. The field is optional and nothing else changes.
