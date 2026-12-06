---
"@tuttiai/cli": patch
---

`tutti-ai init` refuses a project name that resolves outside the current directory, and the voice registry request made by `search` and `voices` now times out after 10 seconds.
