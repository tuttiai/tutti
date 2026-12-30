# @tuttiai/gcloud

Google Cloud logs voice for [Tutti](https://tutti-ai.com): let an agent read Cloud Logging
entries, and query the BigQuery dataset linked to the log bucket, with one service account key.
Read-only. It signs its own token with `node:crypto`, calls Google's REST APIs with `fetch`, and
adds no dependency beyond `zod`.

Only three hosts are ever called: `oauth2.googleapis.com`, `logging.googleapis.com` and
`bigquery.googleapis.com`. No address comes from the options or from a tool argument.

## Install

```bash
tutti-ai add gcloud
# or
npm install @tuttiai/gcloud
```

## Setup

Three layers keep the agent read-only. Set up all three.

1. **A dedicated service account** with only these roles, and nothing that writes:
   - **Logs View Accessor** (`roles/logging.viewAccessor`) on the log view the agent reads. Grant
     it on the view, not the project, so the agent sees only that view.
   - **BigQuery Job User** (`roles/bigquery.jobUser`) on the project, and **BigQuery Data
     Viewer** (`roles/bigquery.dataViewer`) on the linked dataset only, for `query_logs`.
2. **A JSON key** for that account (IAM, Service accounts, Keys, Add key). Paste the file's whole
   text into `service_account_key`, or set it in the environment. A single-line paste works: the
   private key's line breaks are `\n` escapes inside the JSON string.
3. **A read-only scope.** The voice asks Google for
   `https://www.googleapis.com/auth/cloud-platform.read-only` and nothing broader, so the token
   cannot write even if the account were later granted a write role.

```
GCLOUD_SERVICE_ACCOUNT_KEY={"type":"service_account", ...}
```

For `query_logs`, upgrade the log bucket to Log Analytics and create a linked BigQuery dataset
(Logging, Log Storage, bucket, Create linked dataset). Linked datasets are read-only in BigQuery.

## Quickstart

```ts
import { GcloudVoice } from "@tuttiai/gcloud";

const voice = new GcloudVoice({ project: "my-project-123", dataset: "my_logs_linked" });
```

Through the stock server image, the same voice is one `TUTTI_VOICES` entry:

```json
[{ "voice": "gcloud", "options": { "project": "my-project-123", "dataset": "my_logs_linked", "service_account_key": "{...}" } }]
```

## Options

| Option | Default | What it does |
|---|---|---|
| `project` | required | The Google Cloud project id. |
| `log_view` | `locations/global/buckets/_Default/views/_AllLogs` | The log view read, as `locations/<l>/buckets/<b>/views/<v>`. |
| `dataset` | none | The BigQuery dataset linked to the log bucket. Without it `query_logs` says so. |
| `service_account_key` | `GCLOUD_SERVICE_ACCOUNT_KEY` | The key file's JSON text. Never shown in an answer, error or log line. |
| `max_entries` | 100 | Most entries one read returns. At most 500. |
| `max_rows` | 100 | Most rows one query returns. At most 500. |
| `max_window_hours` | 168 | Longest window one read may span. At most 744. |
| `max_bytes_scanned` | 20 GiB | Most bytes one query may scan. At most 200 GiB. |
| `query_timeout_ms` | 30000 | How long a query may run. At most 300000. |
| `max_chars` | 12000 | Cap on one answer, 500 to 40000. |

## Tools (2), both read-only

| Tool | What it does |
|---|---|
| `read_log_entries` | One page of entries for a Cloud Logging filter in a time window (`from`, `to`, optional `limit` and `order`). |
| `query_logs` | One GoogleSQL `SELECT` over the linked dataset, dry-run first. |

### `read_log_entries`

The voice sends `timestamp >= "<from>" AND timestamp < "<to>" AND (<filter>)`, the window first and
the filter on its own lines, with the dates re-printed from the parsed values. A filter with a `--`
outside a double-quoted string is refused, because Logging reads it as a comment to the end of the
line. A filter whose parentheses or double quotes are unbalanced is refused too, because something
like `a) OR (b` would close the group early and step outside the window. `from` must be before `to`, and the window may not exceed `max_window_hours`. One page is
returned; when Google has more, the answer says so and asks the caller to narrow the filter or
the window. Each entry shows time, severity, log id, resource type and labels, the HTTP request
(method, status, URL without its query string, remote IP, user agent) and the payload as compact
JSON, cut per entry.

### `query_logs`

There is deliberately no SQL lexer in this voice. The guard is BigQuery's own parser, reached
through a dry run, plus a credential that can only read:

1. A dry run must report `statementType` `SELECT`, every referenced table inside the configured
   project and dataset (linked-dataset views may report none), and a scan within
   `max_bytes_scanned`. Each refusal names the rule; the bytes refusal gives both figures and says
   a tighter `timestamp` window is the fix.
2. The real run sets `maximumBytesBilled` to the same limit, so BigQuery enforces it again.

Checked against the live API on 2026-12-30: a plain `SELECT` reports `SELECT`; `SELECT 1; SELECT 2`
reports `SCRIPT`; `CREATE TABLE` in a linked dataset is refused by BigQuery itself (HTTP 400,
"Linked datasets are read-only"); a `SELECT` over another dataset lists that dataset in `referencedTables`; an `INFORMATION_SCHEMA` view is listed there under its dataset; a `#legacySQL` prefix is refused by BigQuery itself when the request says `useLegacySql: false`; and `EXTERNAL_QUERY` needs a connection the service account is not given. A byte count that is not a string of digits is refused.
 If the query is not finished within `query_timeout_ms` the answer says so;
this version does not poll.

## Credentials

The key is parsed with zod. It must be a `service_account` key whose `token_uri` is exactly
`https://oauth2.googleapis.com/token`, so a doctored key file cannot send the signed assertion to
another host. The voice signs an RS256 JWT (`iss` the account, the read-only scope, `aud` the token
URI, one hour), exchanges it with a form POST, and keeps the access token in memory until five
minutes before it expires. A 401 drops the cached token.

Errors are one sentence. A 401 or 403 names the likely missing role (Logs View Accessor, BigQuery
Job User, BigQuery Data Viewer), with Google's short message, scrubbed of the key, the assertion
and the token.

## Untrusted content

Request paths, user agents, labels and payloads in a log are written by whoever calls the
service, an attacker included. Every answer starts with a line saying so, control and
bidirectional characters are stripped, and the runtime fences tool results as it does for every
voice.

## License

Apache-2.0
