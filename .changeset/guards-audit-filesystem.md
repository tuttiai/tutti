---
"@tuttiai/filesystem": patch
---

Path guard audit fixes. A dangling symlink inside the base directory that points outside it is now refused, because a write through it would create the outside target. Symlink loops are refused instead of followed, paths with a NUL byte are rejected with a clear error, and sudoers, the Docker socket and root's SSH directory join the protected system paths.
