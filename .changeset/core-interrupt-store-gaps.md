---
"@tuttiai/core": patch
---

`PostgresInterruptStore` now starts for a database role that can read and write the table but does not own it (#175). The schema setup reads `information_schema` and `pg_indexes` first and only runs `ALTER TABLE ... ADD COLUMN resume_claimed_at` or `CREATE INDEX` when the column or index is missing. When it is missing and the role may not add it, setup fails with a redacted error that names the column and gives the one-line migration to run as the table's owner. Separately, when several approvals of one turn were resolved on different runtimes at the same moment, each runtime could win a claim on its own approval and replay the turn, running the tool twice; every runtime now claims the same approval of the turn, so the store's once-only claim covers it.
