# @tuttiai/web

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- d73b1cc: Clear the npm advisories published since November: `mailparser` 3.14.5 → 3.15.17 (domutils denial of service through html-to-text, which it now vendors with a nesting cap), `linkedom` 0.18.12 → 0.18.15 (css-what and css-select), and `glob` 11.1.0 → 14.0.9 (an AbortSignal bypass, and minimatch 11 for the globparts denial of service, since the filesystem voice's patterns come from tool input).
- e508933: URL guard audit fixes. The SSRF guard now also refuses 192.0.0.0/24, 198.18.0.0/15, multicast and reserved 224.0.0.0 upwards including broadcast, IPv6 multicast and the IPv6 discard prefix.
- 5628368: Correctness fixes across the filesystem, web and playwright voices. Filesystem: `read_file` refuses a binary file read as utf-8 and points at base64, `write_file` replaces a file atomically (temp file then rename, keeping permissions and symlinks), `list_directory` and `search_files` cap their output and `search_files` skips binary and oversized files, `create_directory` reports an existing file, and `move_file` blames a missing destination folder instead of the source. Web: `fetch_url` and `fetch_sitemap` honour the declared charset, stop reading a body at 5 MB, refuse binary content types, keep paragraphs and list items apart in extracted text, and sitemaps decode XML entities and CDATA and cap the listing. Playwright: one browser is launched however many calls race, a failed launch closes its browser, a closed or crashed page is replaced, `scroll` up with a negative amount builds a valid script, and page text and evaluate results are capped. No tool input schema changes.
- b6ad30b: The SSRF guards refuse IPv6 forms that embed or tunnel a private IPv4 address (IPv4-compatible, NAT64, 6to4, Teredo, site-local), and the web and RAG guards refuse the cloud metadata hostnames.
