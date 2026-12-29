---
"@tuttiai/core": patch
"@tuttiai/server": patch
"@tuttiai/email": patch
"@tuttiai/sandbox": patch
---

File-backed stores refuse any path outside their directory where the path is built, not only through the id pattern checked before it (`FileSessionStore`, `FileInterruptStore`, `FileCheckpointStore`). The email voice reads a `Name <address>` self address in linear time, and the sandbox voice trims a focus entry's trailing slashes with a loop: both regular expressions were quadratic on a long run of `<` or `/`.
