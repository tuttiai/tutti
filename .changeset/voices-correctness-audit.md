---
"@tuttiai/filesystem": patch
"@tuttiai/web": patch
"@tuttiai/playwright": patch
---

Correctness fixes across the filesystem, web and playwright voices. Filesystem: `read_file` refuses a binary file read as utf-8 and points at base64, `write_file` replaces a file atomically (temp file then rename, keeping permissions and symlinks), `list_directory` and `search_files` cap their output and `search_files` skips binary and oversized files, `create_directory` reports an existing file, and `move_file` blames a missing destination folder instead of the source. Web: `fetch_url` and `fetch_sitemap` honour the declared charset, stop reading a body at 5 MB, refuse binary content types, keep paragraphs and list items apart in extracted text, and sitemaps decode XML entities and CDATA and cap the listing. Playwright: one browser is launched however many calls race, a failed launch closes its browser, a closed or crashed page is replaced, `scroll` up with a negative amount builds a valid script, and page text and evaluate results are capped. No tool input schema changes.
