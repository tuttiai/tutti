# @tuttiai/skills

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 0432771: Harden `InMemorySkillStore`: stored trajectories, candidates and skills are now copied on the way in and out, so a caller can no longer edit an approved skill's `required_permissions` or `is_destructive` through an object it holds; a throwing event listener no longer turns a committed propose, approve or reject into an error; and proposing a candidate whose id was already reviewed is rejected instead of letting a later approve overwrite or resurrect the earlier decision.
