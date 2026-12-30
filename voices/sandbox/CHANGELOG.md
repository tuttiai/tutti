# @tuttiai/sandbox

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 5e2117f: File-backed stores refuse any path outside their directory where the path is built, not only through the id pattern checked before it (`FileSessionStore`, `FileInterruptStore`, `FileCheckpointStore`). The email voice reads a `Name <address>` self address in linear time, and the sandbox voice trims a focus entry's trailing slashes with a loop: both regular expressions were quadratic on a long run of `<` or `/`.
- 6d111da: The sandbox kills a timed-out run's whole process tree, caps output at 4 MiB per stream and accepts only registry package names in `install_package`. The MCP voice closes its connection when setup fails and resets its state when teardown throws.
- a7cd6e7: A run can name the conversation it belongs to, and the sandbox keeps one directory per conversation instead of one per session.

  `POST /run` and `POST /run/stream` accept an optional `conversation_id` (1 to 128 characters of `A-Z a-z 0-9 _ -`), passed through `AgentRunOptions.conversation_id` to every voice's `setup()` as the new optional `VoiceContext.conversation_id`. The sandbox keys its working directory by it when it is present and by `session_id` when it is not, so a caller that gives each reply a session of its own no longer hands the agent an empty directory on every reply. Requests without the field behave exactly as before.
