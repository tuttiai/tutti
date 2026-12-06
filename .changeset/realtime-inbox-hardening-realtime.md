---
"@tuttiai/realtime": patch
---

Realtime tool results are scanned and wrapped with `PromptGuard.wrap()` before they go back to the model, as the core agent loop does, and a detection emits `security:injection_detected`. `TranscriptRecorder` keeps at most 1,000 messages by default (oldest dropped first), configurable with the new optional `maxMessages`.
