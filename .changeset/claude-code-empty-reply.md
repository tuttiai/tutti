---
"@tuttiai/core": patch
---

Claude Code: the reply protocol now says text outside the StructuredOutput call is discarded, so plans, progress lines and hand-offs go in `text` (allowed beside `tool_calls`). A reply with no text and no tool call is asked again once, with a note saying why; a second empty reply is a `ProviderError` instead of an empty final answer.
