---
"@tuttiai/core": patch
---

`RedisCheckpointStore` moves the `latest` pointer only forward (one Lua script writes both keys), so racing saves cannot leave it on an older turn. `PostgresCheckpointStore.save` logs a failed save with the error redacted and still throws, and `FileSessionStore` redacts keys from the errors it logs.
