---
"@tuttiai/rag": patch
---

Audit fixes for ingestion, search and error handling. Re-ingesting a source replaces its chunks instead of leaving the tail of a longer version searchable. Hybrid search returns the text of keyword-only hits instead of an empty string. Remote fetches time out after 30 seconds, response bodies are capped while streaming and local files are size-checked before reading. Embedding requests time out after 60 seconds and are retried. Tool errors, embedding error bodies and stored source URLs no longer carry keys or `user:password@` credentials. A NaN `chunk_size` or `overlap_ratio` no longer drops the document, a NaN vector scores 0 instead of poisoning the sort, a rejected batch no longer half-writes the in-memory store, and `list_sources` reports the ingestion time rather than the time of the call.
