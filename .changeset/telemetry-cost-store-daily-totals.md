---
"@tuttiai/telemetry": patch
---

`InMemoryRunCostStore` daily and monthly totals no longer drop when `max_records` evicts old records. The store now keeps a running cost per UTC day that eviction does not reduce, and `sumSince` reads whole days from it, so a budget check over a busy day cannot read low and let spending through. `list()` still returns only the retained records, and a `sumSince` cutoff that is not a UTC midnight still reads its own partial day from retained records. No public interface or return shape changes.
