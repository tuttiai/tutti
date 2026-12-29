# @tuttiai/sentry

Sentry voice for [Tutti](https://tutti-ai.com): let an agent investigate production incidents in
Sentry, read-only, without spending many tokens. It calls Sentry's REST API with `fetch` and adds
no dependency beyond `zod`.

The point is the output. Sentry's API answers with large JSON: an event alone runs to tens of
kilobytes of frames, variables, contexts and headers. The agent never sees that. Every tool picks
the few fields an investigation needs and returns a short text summary, lists take a limit and one
page, and every result is hard-capped at `max_chars` with an explicit marker when more was cut.

## Install

```bash
tutti-ai add sentry
# or
npm install @tuttiai/sentry
```

## Setup

Create a token that can only read. Under **Settings, Developer Settings**, make an internal
integration (or an organisation token) with the scopes **`org:read`**, **`project:read`** and
**`event:read`**, and nothing else. Then name the projects the agent may see in `projects`.

```
SENTRY_AUTH_TOKEN=sntrys_...
```

## Quickstart

```ts
import { SentryVoice } from "@tuttiai/sentry";

const voice = new SentryVoice({
  base_url: "https://de.sentry.io",
  org: "sous-lw",
  projects: ["es-api", "storefront-frontend"],
  environment: "production",
});
```

`auth_token` falls back to `SENTRY_AUTH_TOKEN`. Through the stock server image, the same voice is
one `TUTTI_VOICES` entry:

```json
[{ "voice": "sentry", "options": { "base_url": "https://de.sentry.io", "org": "sous-lw", "auth_token": "sntrys_...", "projects": ["es-api"], "environment": "production" } }]
```

## Options

| Option | Default | What it does |
|---|---|---|
| `base_url` | required | The region's https origin, such as `https://de.sentry.io`. Every request goes to `<base_url>/api/0/...` and nowhere else. A path, credentials, a query string, a fragment, an IP address or a local host is refused. |
| `org` | required | The organisation slug, such as `sous-lw`. |
| `auth_token` | `SENTRY_AUTH_TOKEN` | Sent as `Authorization: Bearer`, never anywhere else. |
| `projects` | every project the token sees | Project slugs every tool is limited to. A call naming another project is refused, an issue in another project is refused, and results from others are dropped. |
| `environment` | none | Default environment for `search_issues`. A call can override it. |
| `max_chars` | 6000 | Most characters one result holds. 500 to 20000. |

## Tools (6), all read-only

| Tool | Returns |
|---|---|
| `search_issues` | One line per issue: `SHORT-ID \| project \| substatus \| level \| events \| users \| first seen \| last seen \| title \| culprit`. Takes `query`, `project`, `environment`, `period` (1h, 24h, 7d, 14d), `sort` (date, new, freq, user) and `limit` (at most 25, default 10). |
| `get_issue` | A summary (title, culprit, project, level, status, priority, first and last seen, events, users, first and last release, hourly counts for 24 h, the top three values of environment, release, transaction or url, browser and os), then the latest event's exception: type, value (500 characters), **in-app frames only** (at most 15, `file:line in function`), the source line of the top frame, and the last 8 breadcrumbs. The permalink is last and survives a cut. |
| `list_issue_events` | Up to 10 events: id, timestamp, release, transaction or url, message. |
| `get_event` | One event (`latest`, `oldest`, `recommended` or an id): the exception block above, the request URL and method, and up to 15 tags. |
| `tag_values` | The most common values of one tag on an issue, up to 10: value, count, last seen. |
| `list_releases` | Up to 10 releases: version, created, last deploy environment and time, new issues, commits. |

An issue is a short id such as `ES-API-3F1` or a numeric id. Short ids cost one extra request,
because Sentry's event endpoints take the numeric id; project slugs are turned into the numeric
ids Sentry's `project` filter takes with one request, remembered for the life of the voice.

## What keeps it cheap

- **Pre-shaped text, never JSON.** No tool returns an API body. Stack variables, contexts,
  headers, user records and request bodies are never read into a result.
- **In-app frames only.** Library frames are most of a stack and never needed to find the fault.
- **Limits, not pagination.** Lists take a `limit` with a low maximum and one page.
- **A hard cap with a marker.** A result longer than `max_chars` ends with `… truncated (N more)`,
  N being the characters left out, so the agent knows to narrow the request rather than guess.
- **Partial answers.** `get_issue` still answers when its tags or latest event cannot be read,
  and says which part is missing.

## Untrusted text

Titles, messages, breadcrumbs, tag values, URLs and stack text are written by end users' browsers
and requests, so an attacker can put any sentence in them. Every result starts with a line saying
so, the runtime fences it as untrusted as it does for every voice, control and bidirectional
override characters are stripped, every value is kept on one line and `|` is escaped so a value
cannot add a column. Query strings and fragments are removed from every URL, because they carry
tokens and personal data. Nothing the voice reads is treated as an instruction.

## Errors

Tools never throw; a failure comes back as `{ is_error: true }` with a fix hint. A 401 says the
token needs replacing, a 403 names the scopes it needs, a 404 how to look the id up, and a 429 how
long to wait when Sentry says. The token, and anything shaped like a Sentry token, is scrubbed from
every message. Redirects are refused, so the token never reaches another host.

## Licence

Apache-2.0
