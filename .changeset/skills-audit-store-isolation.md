---
"@tuttiai/skills": patch
---

Harden `InMemorySkillStore`: stored trajectories, candidates and skills are now copied on the way in and out, so a caller can no longer edit an approved skill's `required_permissions` or `is_destructive` through an object it holds; a throwing event listener no longer turns a committed propose, approve or reject into an error; and proposing a candidate whose id was already reviewed is rejected instead of letting a later approve overwrite or resurrect the earlier decision.
