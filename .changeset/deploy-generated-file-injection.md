---
"@tuttiai/deploy": patch
---

Generated deploy files treat config values as data. A health check path is limited to URL path characters (it was written into a shell-form `HEALTHCHECK`), compose env values with a newline or `$` are quoted and escaped, and Modal env strings escape line breaks so a value cannot inject a YAML key or a line of Python.
