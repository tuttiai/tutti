---
"@tuttiai/deploy": patch
---

Dockerfile `ENV` values are now escaped the way Docker reads them. `$` was expanded at build time (`$HOME` and `${X}` did not stay literal), and the JSON-style escapes in use meant a newline, carriage return or tab was written as a backslash and a letter that Docker keeps as two characters. Values now escape only `\`, `"` and `$`, so Docker reads back exactly what the manifest holds; plain values produce the same output as before. A value containing a line break cannot be stored in a Dockerfile `ENV` at all (the instruction ends at the break and there is no escape for one), so `buildDockerfile` and `generateDockerBundle` now throw a clear error naming the variable instead of writing a file with the wrong value. Compose, Fly, Modal and Daytona output is unchanged.
