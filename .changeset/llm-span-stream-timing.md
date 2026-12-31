---
"@tuttiai/core": minor
"@tuttiai/telemetry": minor
---

Record `time_to_first_chunk_ms` and `time_to_first_token_ms` on the `llm.completion` span of a streamed LLM call, in whole milliseconds from the start of the provider request. Calls that do not stream leave both unset. With `semconv: "genai"`, the chunk time is exported as `gen_ai.response.time_to_first_chunk` in seconds, added to `GEN_AI_ATTRIBUTES` as `RESPONSE_TIME_TO_FIRST_CHUNK`. The default output for spans without the fields is unchanged.
