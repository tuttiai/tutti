---
"@tuttiai/core": patch
---

The OpenAI and OpenRouter providers now end every stream with a usage chunk, even when the server sends none. Some OpenAI-compatible servers ignore `include_usage`; without the chunk the runner took the stop reason as `end_turn`, so a streamed tool call never ran.
