---
"@tuttiai/deploy": patch
"@tuttiai/cli": patch
---

Daytona hibernation is now set on the create command, not in `.daytona/snapshots.yaml`. `daytona.sh` and `tutti-ai deploy --target daytona` run `daytona create --auto-stop 5`, so the sandbox stops after 5 idle minutes, the value the YAML asked for. They no longer pass `--no-ide`, which the current Daytona CLI does not accept. `buildSnapshotsYaml()` keeps its signature and is still exported, but its output changes: it drops `idle_minutes_until_hibernate`, `auto_resume`, the unverified-schema banner and the link to #67, and holds only a comment pointing at the create flag. Daytona has no auto-resume setting; start a stopped sandbox with `daytona start`.
