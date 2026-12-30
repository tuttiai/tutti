# @tuttiai/mcp

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 6d111da: The sandbox kills a timed-out run's whole process tree, caps output at 4 MiB per stream and accepts only registry package names in `install_package`. The MCP voice closes its connection when setup fails and resets its state when teardown throws.
- afdc72f: The MCP voice caps tool text at 100,000 characters while collecting it (with a truncation marker) and redacts the server's env and key-shaped strings from setup errors and error results. A server that lists one tool name twice is warned about and its first definition kept. The runtime logs a warning, naming both voices, when two voices expose the same tool name; routing is unchanged (the first voice wins).
