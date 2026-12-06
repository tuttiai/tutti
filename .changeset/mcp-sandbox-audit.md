---
"@tuttiai/mcp": patch
"@tuttiai/sandbox": patch
---

The sandbox kills a timed-out run's whole process tree, caps output at 4 MiB per stream and accepts only registry package names in `install_package`. The MCP voice closes its connection when setup fails and resets its state when teardown throws.
