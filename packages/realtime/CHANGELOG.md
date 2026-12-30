# @tuttiai/realtime

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 0f8bc36: Fix `RealtimeClient.connect()` hanging when the socket closes before it opens, close the socket after a failed handshake, and stop a tool result arriving after the session has closed from raising an unhandled rejection.
- b8a1224: Realtime tool results are scanned and wrapped with `PromptGuard.wrap()` before they go back to the model, as the core agent loop does, and a detection emits `security:injection_detected`. `TranscriptRecorder` keeps at most 1,000 messages by default (oldest dropped first), configurable with the new optional `maxMessages`.
- Updated dependencies [6302f76]
- Updated dependencies [d580ea4]
- Updated dependencies [f8075cd]
- Updated dependencies [5e2117f]
- Updated dependencies [d525b18]
- Updated dependencies [53efbb1]
- Updated dependencies [2fe1329]
- Updated dependencies [db014e3]
- Updated dependencies [c344e1d]
- Updated dependencies [c53b001]
- Updated dependencies [4b78f58]
- Updated dependencies [e362198]
- Updated dependencies [0b17d2c]
- Updated dependencies [447d51f]
- Updated dependencies [8e0bf11]
- Updated dependencies [f57bcd3]
- Updated dependencies [9cb8f78]
- Updated dependencies [189adbc]
- Updated dependencies [d38d2a4]
- Updated dependencies [6ce0c27]
- Updated dependencies [f379ff5]
- Updated dependencies [4e0f026]
- Updated dependencies [f5a6444]
- Updated dependencies [e71d3e6]
- Updated dependencies [3d8ebd5]
- Updated dependencies [f540f74]
- Updated dependencies [1e20f24]
- Updated dependencies [92e67da]
- Updated dependencies [ab88934]
- Updated dependencies [d6665c9]
- Updated dependencies [b08516e]
- Updated dependencies [84c9ff8]
- Updated dependencies [1534984]
- Updated dependencies [426d5f3]
- Updated dependencies [e508933]
- Updated dependencies [afdc72f]
- Updated dependencies [3742fbc]
- Updated dependencies [d0b8231]
- Updated dependencies [b0d5da7]
- Updated dependencies [a7cd6e7]
- Updated dependencies [a618807]
- Updated dependencies [fe1515b]
- Updated dependencies [7286f64]
- Updated dependencies [ae8784e]
- Updated dependencies [58dc3f5]
- Updated dependencies [d9b6c92]
  - @tuttiai/core@0.24.0
  - @tuttiai/types@0.14.0

## 0.1.0

### Minor Changes

- Add Realtime voice package: OpenAI Realtime API client with tool call integration, security layer (permissions, secret redaction, HITL), transcript logging, and browser demo

### Patch Changes

- Updated dependencies
  - @tuttiai/types@0.11.2
