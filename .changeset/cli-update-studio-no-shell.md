---
"@tuttiai/cli": patch
---

`tutti-ai update` runs npm, yarn and pnpm with argument arrays instead of shell command strings, and `tutti-ai studio` opens the browser only for a plain `http://host:port/studio` URL, so a crafted `--host` can no longer reach `cmd.exe` on Windows.
