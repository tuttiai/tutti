# @tuttiai/notion

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- e508933: URL guard audit fixes. The host check now also refuses IPv6 forms that embed a private IPv4 address (IPv4-compatible, NAT64, 6to4, Teredo, site-local), the cloud metadata host names, 192.0.0.0/24, 198.18.0.0/15, multicast and reserved 224.0.0.0 upwards, IPv6 multicast and the IPv6 discard prefix.
