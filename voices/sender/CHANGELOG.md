# @tuttiai/sender

## 0.2.0

### Minor Changes

- d95f7c3: Add `@tuttiai/sender`, a voice for Sender (sender.net) email marketing, and register it in the stock server image.

  It exposes 14 tools over the Sender v2 REST API with bearer-token auth (`api_key`, falling back to `SENDER_API_KEY`): `list_groups`, `list_subscribers`, `get_subscriber`, `list_campaigns`, `get_campaign`, `create_subscriber`, `update_subscriber`, `create_group`, `add_subscriber_to_group`, `remove_subscriber_from_group`, `create_campaign`, `send_campaign`, `schedule_campaign` and `delete_subscriber`. `create_campaign` only ever creates a draft. `send_campaign`, `schedule_campaign` and `delete_subscriber` are `destructive: true`, so HITL-enabled runtimes gate them behind approval. No new third-party dependency: it uses global `fetch` and `zod`.

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.
