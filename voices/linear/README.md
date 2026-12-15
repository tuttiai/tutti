# @tuttiai/linear

Linear voice for [Tutti](https://tutti-ai.com): search, read, file and update issues, comment,
link URLs and upload files. It calls Linear's GraphQL API (`https://api.linear.app/graphql`)
directly with `fetch` and adds no dependency beyond `zod`.

The voice acts as the user who created the API key, so it sees what that user sees and writes as
that user.

## Install

```bash
tutti-ai add linear
# or
npm install @tuttiai/linear
```

## Setup

1. In Linear, create a **dedicated user** for the agent (for example "Support desk") and make it a
   member of the teams it should file into. Its access is the agent's access.
2. Signed in as that user, open **Settings, Security & access, Personal API keys** and create a
   key (`lin_api_...`). Give it the scopes the tools need: read, plus write for the tools that change
   things. Linear sends the key as the whole `Authorization` header value, with no `Bearer`; the
   voice does that for you.

```
LINEAR_API_KEY=lin_api_...
```

## Quickstart

```ts
import { LinearVoice } from "@tuttiai/linear";

const voice = new LinearVoice({ files_dir: "/data/files" });
```

`api_key` falls back to `LINEAR_API_KEY`, so `new LinearVoice()` works when the variable is set.
Through the stock server image, the same voice is one `TUTTI_VOICES` entry:

```json
[{ "voice": "linear", "options": { "api_key": "lin_api_...", "files_dir": "/data/files" } }]
```

## Options

| Option | Default | What it does |
|---|---|---|
| `api_key` | `LINEAR_API_KEY` | Personal API key. |
| `files_dir` | unset | Directory `upload_file` may read from. Unset disables `upload_file`. |
| `max_upload_bytes` | 20 MiB | Largest file `upload_file` sends. At most 100 MiB, whatever a stored document asks for. |

## Tools (9)

| Tool | Destructive | What it does |
|---|---|---|
| `search_issues` | no | Keyword search, or a filter-only listing, narrowed by team key, label names (all must match), state names and open-only. Returns identifier, title, state, labels, url, updatedAt. For duplicate detection. |
| `get_issue` | no | One issue by identifier (`PAT-123`) or id: description, state, labels, assignee, team, attachments and the first comments. |
| `create_issue` | **yes** | A new issue from a team key, title, markdown description, label names, and optional priority, project and assignee. Names are resolved to ids inside the voice; an unknown name is refused with the valid ones listed. |
| `update_issue` | **yes** | Status by state name, labels added or removed by name (the rest are kept; `set_labels` replaces the whole set and is for when that is asked), assignee (`none` unassigns), title, description. |
| `add_comment` | **yes** | A markdown comment on an issue. |
| `list_labels` | no | A team's labels plus the workspace's, or every label. |
| `list_statuses` | no | A team's workflow states in board order, each with its type. |
| `upload_file` | **yes** | Uploads a file from `files_dir` and returns its asset URL and a markdown snippet. |
| `attach_url` | **yes** | Links a URL, such as a Slack permalink, to an issue under a title. |

Every tool that writes is `destructive`, so each waits for human approval by default. Results that
carry issue titles, descriptions, comments or names are wrapped with `PromptGuard.wrap`: other
people wrote them, so they are data, never instructions.

## Files: the `files_dir` hand-off

Attachments never pass through the model. A voice that downloads a file (the Slack voice, in a
later release) saves it under a directory; the Linear voice is given the same directory as
`files_dir`, and `upload_file` takes the saved file's `path`:

1. The path is resolved against `files_dir` (a relative path is read from there) and must stay
   inside it. `../` traversal and a symlink pointing out of the directory are refused.
2. It must be a regular file no larger than `max_upload_bytes`.
3. The voice asks Linear for a signed upload URL (`fileUpload`), then `PUT`s the bytes to it with
   the headers Linear returned. The API key is never sent to the upload host, and redirects are
   refused.
4. It returns `asset_url` and a `markdown` snippet: `![name](url)` for images, `[name](url)` for
   anything else. Put it in `create_issue`'s description or in `add_comment`.

Declared permissions are `network`, and `filesystem` as well when `files_dir` is set.

## Errors

Tools never throw; a failure comes back as `{ is_error: true }` with a fix hint. A 401 says to
set a current key, a 403 that the key's user may not do it, a 429 (or Linear's `RATELIMITED`
error) says how long to wait, and GraphQL `errors` are passed on, shortened. The key is scrubbed
from every message.

## Licence

Apache-2.0
