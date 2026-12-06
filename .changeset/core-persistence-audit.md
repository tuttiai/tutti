---
"@tuttiai/core": patch
---

Persistence fixes: `PostgresSessionStore` writes for one session run in order, `PostgresUserMemoryStore` and `PostgresInterruptStore` retry a failed first schema bootstrap, `JsonFileGoldenStore` saves no longer overwrite one another within a process, `MemoryUserMemoryStore` does not count expired memories against its cap, and `RedisCheckpointStore.list` returns each checkpoint once.
