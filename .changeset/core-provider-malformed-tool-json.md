---
"@tuttiai/core": patch
---

The OpenAI provider (chat and stream) and the Anthropic stream no longer end the run with a `SyntaxError` when a tool call's arguments are not valid JSON, as when a reply is cut off at the output limit. The call gets an empty input, so the tool's schema check tells the model what is missing, as the OpenRouter provider already did.
