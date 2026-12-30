# @tuttiai/rag

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- e508933: URL guard audit fixes. The SSRF guard now also refuses 192.0.0.0/24, 198.18.0.0/15, multicast and reserved 224.0.0.0 upwards including broadcast, IPv6 multicast and the IPv6 discard prefix.
- 7105d69: Audit fixes for ingestion, search and error handling. Re-ingesting a source replaces its chunks instead of leaving the tail of a longer version searchable. Hybrid search returns the text of keyword-only hits instead of an empty string. Remote fetches time out after 30 seconds, response bodies are capped while streaming and local files are size-checked before reading. Embedding requests time out after 60 seconds and are retried. Tool errors, embedding error bodies and stored source URLs no longer carry keys or `user:password@` credentials. A NaN `chunk_size` or `overlap_ratio` no longer drops the document, a NaN vector scores 0 instead of poisoning the sort, a rejected batch no longer half-writes the in-memory store, and `list_sources` reports the ingestion time rather than the time of the call.
- 0938b9e: Read API keys with `SecretsManager.require()` from `@tuttiai/core` in the `RagVoice` TSDoc example and the README, instead of `process.env.OPENAI_API_KEY!`.
- b6ad30b: The SSRF guards refuse IPv6 forms that embed or tunnel a private IPv4 address (IPv4-compatible, NAT64, 6to4, Teredo, site-local), and the web and RAG guards refuse the cloud metadata hostnames.

## 0.1.1

### Patch Changes

- ca85ec9: Make `allow_private` settable on the local embeddings provider.

  `LocalEmbeddingProvider` accepted `allow_private` in its constructor and the README documented it, but it was not a field on `LocalEmbeddingConfig` and `createEmbeddingProvider` forwards the config as typed, so no caller going through `RagConfig` could set it. Because `assertSafeUrl` refuses loopback and every private range, `provider: "local"` was unusable for the only thing it exists for: an Ollama-compatible server on the machine.

  `allow_private?: boolean` is now declared on `LocalEmbeddingConfig`. The opt-out is also narrower: `assertSafeUrl` now takes the flag and always validates the scheme, relaxing only the host checks, so a `file:` URL is refused either way. The default still refuses loopback.
