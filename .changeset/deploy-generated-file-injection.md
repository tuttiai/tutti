---
"@tuttiai/deploy": patch
---

Generated deploy files treat config values as data. The health check URL is single-quoted in the shell-form `HEALTHCHECK` and JSON-encoded in compose (it was interpolated raw), and a path that cannot be quoted safely (whitespace, quotes, backslash, backtick, `$`) is refused while query strings stay valid, compose env values with a newline or `$` are quoted and escaped, and Modal env strings escape line breaks so a value cannot inject a YAML key or a line of Python.
