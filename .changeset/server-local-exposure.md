---
"@tuttiai/server": patch
---

The unauthenticated `/studio` subtree refuses a non-loopback `Host` when the server binds a loopback address (DNS rebinding), and the studio file server no longer serves dot-prefixed files.
