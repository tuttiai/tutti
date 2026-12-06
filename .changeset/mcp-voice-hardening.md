---
"@tuttiai/mcp": patch
"@tuttiai/core": patch
---

The MCP voice caps tool text at 100,000 characters while collecting it (with a truncation marker), redacts the server's env and key-shaped strings from setup errors and error results, and refuses a server that lists one tool name twice. The runtime refuses an agent whose voices expose the same tool name, naming both, instead of sending the call to the first one.
