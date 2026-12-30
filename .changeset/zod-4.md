---
"@tuttiai/types": minor
"@tuttiai/core": minor
"@tuttiai/cli": minor
"@tuttiai/server": minor
"@tuttiai/realtime": minor
"@tuttiai/router": minor
"@tuttiai/inbox": minor
"@tuttiai/deploy": minor
"@tuttiai/skills": minor
"@tuttiai/discord": minor
"@tuttiai/email": minor
"@tuttiai/filesystem": minor
"@tuttiai/github": minor
"@tuttiai/knowledge": minor
"@tuttiai/linear": minor
"@tuttiai/mcp": minor
"@tuttiai/metabase": minor
"@tuttiai/notion": minor
"@tuttiai/playwright": minor
"@tuttiai/postgres": minor
"@tuttiai/rag": minor
"@tuttiai/sandbox": minor
"@tuttiai/sender": minor
"@tuttiai/sentry": minor
"@tuttiai/slack": minor
"@tuttiai/stripe": minor
"@tuttiai/telegram": minor
"@tuttiai/twitter": minor
"@tuttiai/web": minor
"@tuttiai/whatsapp": minor
---

Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.
