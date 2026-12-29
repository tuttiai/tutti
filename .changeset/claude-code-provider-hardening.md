---
"@tuttiai/core": patch
---

Harden the Claude Code provider's child process. A timeout or abort now kills the CLI's whole process group, so grandchildren no longer survive, and a run resolves even if one holds the pipes open. Captured output is capped (32 MiB of stdout, 1 MiB of stderr) so a runaway child cannot exhaust memory. Session ids read from the registry file or the CLI are accepted only in a plain alphanumeric form, so a tampered file cannot inject a flag after `--resume`. Spawn errors are redacted, and a signal kill is reported as such.
