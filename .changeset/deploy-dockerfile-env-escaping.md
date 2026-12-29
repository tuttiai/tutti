---
"@tuttiai/deploy": patch
---

Dockerfile `ENV` values are now escaped the way Docker reads them. `$` was expanded at build time (`$HOME` and `${X}` did not stay literal). Values now escape `\`, `"` and `$`, so Docker reads back what the manifest holds, and plain values produce the same output as before. A Dockerfile `ENV` cannot hold a real newline, so a newline, carriage return or tab is still written as `\n`, `\r` or `\t` exactly as before (apps that decode a PEM key from an env var keep working), and `buildDockerfile` now logs one warning per such variable saying the app must decode the escapes. Compose, Fly, Modal and Daytona output is unchanged.
