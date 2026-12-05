---
"@tuttiai/core": patch
"@tuttiai/server": patch
---

An approval resolved on a second runtime no longer runs the tool again (#132). `InterruptStore` gains an optional `claimResume(interrupt_id)`, an atomic once-only claim; the runtime that wins it acts (the live run goes on, or the paused run is resumed) and the others stand down, a live run rejecting with `RunAbortedError` and keeping its pause. `MemoryInterruptStore`, `PostgresInterruptStore` (one conditional `UPDATE ... RETURNING`, on a `resume_claimed_at` column added to existing tables on first use) and the server's `FileInterruptStore` implement it. A custom store without `claimResume` behaves as before.
