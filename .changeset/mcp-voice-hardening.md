---
"@tuttiai/mcp": patch
"@tuttiai/core": patch
---

The MCP voice caps tool text at 100,000 characters while collecting it (with a truncation marker) and redacts the server's env and key-shaped strings from setup errors and error results. A server that lists one tool name twice is warned about and its first definition kept. The runtime logs a warning, naming both voices, when two voices expose the same tool name; routing is unchanged (the first voice wins).
