---
"@tuttiai/core": patch
---

`JsonFileGoldenStore` rejects case ids that are not plain names (path traversal), and `PostgresUserMemoryStore` no longer lets expired rows count against `max_memories_per_user`.
