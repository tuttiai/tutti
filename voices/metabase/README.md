# @tuttiai/metabase

Metabase voice for [Tutti](https://tutti-ai.com): read the data behind a Metabase instance
through one API key. List databases and tables, describe a table, search saved questions, run
one, and run one read-only SQL statement. It calls Metabase's REST API with `fetch` and adds no
dependency beyond `zod`.

Metabase is the route on purpose. It already holds the database connections and their
permissions, so the agent never holds a database credential or a network path to a database. It
holds a key scoped to one Metabase group, and sees what that group sees.

## Install

```bash
tutti-ai add metabase
# or
npm install @tuttiai/metabase
```

## Setup

Three layers decide what the agent can reach. Set up all three; each one covers a gap in the
others.

1. **A read-only database user behind every Metabase connection the group can use.** Metabase
   does not make native SQL read-only: a native query runs as the database user Metabase
   connects with. The voice refuses anything but one SELECT or WITH statement (see below), but
   that check is a guard, not the boundary. A user granted only `SELECT` is the boundary.
2. **A dedicated Metabase group.** Under **Admin settings, People, Groups**, create a group for
   the agent (for example "Support agents"). Under **Admin settings, Permissions**, give it view
   access to the databases and tables it needs and nothing else, and **"Create queries: Query
   builder and native"** only on the databases `query` should reach. Keep it off tables that hold
   personal data. Column masking (below) works by column name, so it is a second line, not this one.
3. **An API key for that group.** Under **Admin settings, Authentication, API keys**, create a
   key and assign it the group. Metabase shows the key once.

```
METABASE_API_KEY=mb_...
```

## Quickstart

```ts
import { MetabaseVoice } from "@tuttiai/metabase";

const voice = new MetabaseVoice({ url: "https://metabase.example.com", databases: [2] });
```

`api_key` falls back to `METABASE_API_KEY`. Through the stock server image, the same voice is
one `TUTTI_VOICES` entry:

```json
[{ "voice": "metabase", "options": { "url": "https://metabase.example.com", "api_key": "mb_...", "databases": [2] } }]
```

## Options

| Option | Default | What it does |
|---|---|---|
| `url` | required | The instance's https address. A path is kept (`https://example.com/metabase`); credentials, a query string or a fragment are refused. |
| `api_key` | `METABASE_API_KEY` | Sent as the `x-api-key` header, never anywhere else. |
| `databases` | every database the group sees | Metabase database ids every tool is limited to. |
| `max_rows` | 100 | Most rows `query` and `run_question` return. At most 500. A call may ask for fewer. |
| `query_timeout_ms` | 30000 | How long any request may take before the voice stops waiting. 1 s to 5 min. |
| `mask_columns` | see below | Column-name fragments whose values are masked. `[]` masks nothing. |

## Tools (6), all read-only

| Tool | What it does |
|---|---|
| `list_databases` | Databases the voice may read: id, name, engine. |
| `list_tables` | One database's visible tables (active, not hidden by an admin), optionally in one schema: id, schema, name, description. |
| `describe_table` | One table's columns: name, database type, semantic type, the column a foreign key references, description. No row values. |
| `search` | Saved questions, models, metrics and tables by name and description. |
| `run_question` | Runs a saved question, model or metric by id, with filter values by parameter slug. |
| `query` | Runs one read-only SQL statement on one database, through `POST /api/dataset` with Metabase's `max-results` constraint set. |

Results come back as compact text tables (` | ` between cells, no padding), cells cut at 200
characters, results at 8,000. Values were written by other people; the runtime fences every tool
result as untrusted, as it does for every voice, and each tool's description says so.

## The read-only guard

`query` refuses, before anything is sent:

- anything but **exactly one statement** starting with `SELECT` or `WITH` once comments are
  stripped (one trailing `;` is fine);
- **write, schema, lock and session keywords** anywhere outside quotes: `INSERT`, `UPDATE`,
  `DELETE` and `MERGE` (which a `WITH` can wrap), `INTO` (`SELECT ... INTO`, `INTO OUTFILE`),
  `COPY`, `SET`, `CREATE`, `DROP`, `GRANT`, `LOCK`, `CALL`, `DO`, SQL Server's `TABLOCKX`,
  `HOLDLOCK` and `UPDLOCK` hints, and others. A column named like one is written in double
  quotes (`"comment"`);
- **locking clauses** (`FOR UPDATE`, `FOR SHARE`, `FOR KEY SHARE`, `FOR NO KEY UPDATE`) and
  `NEXT VALUE FOR`, which advances a sequence;
- **functions that write, sleep, wait, lock or run SQL from a string**, even schema-qualified or
  quoted: `pg_sleep`, `set_config`, `nextval`, `setval`, `lo_*`, `dblink*`, `pg_read_file`,
  `query_to_xml`, `pg_advisory_lock`, replication-slot and backup functions, `pg_cron`'s
  `cron.*`, PostGIS's `AddGeometryColumn` and `DropGeometryTable`, pg_net's `http_post`,
  TimescaleDB's jobs, MySQL's `sleep`, `benchmark` and `master_pos_wait`, SQL Server's
  `OPENQUERY` and `OPENROWSET`, H2's `CSVWRITE` and `FILE_READ`, Oracle's `dbms_*`, `utl_*` and
  `httpuritype`, and more;
- **text databases read differently**, because a database that ends a comment or a string
  somewhere else from the guard can run code the guard took for a comment or a string:
  - a backslash inside quotes, dollar quoting (`$$`) and `$1`;
  - a `/*` inside a block comment (Postgres and SQL Server nest them, MySQL does not);
  - `#` and `//` (comments in MySQL, BigQuery and Snowflake), so a jsonb path uses `->` and
    `->>` rather than `#>` and `#>>`;
  - `--` followed by anything but an ASCII space, and a lone carriage return inside a `--`
    comment;
  - MySQL's executable `/*! */` comments and `/*+ */` hints;
  - Unicode escapes (`U&"..."`), Oracle's `q'...'` quoting, BigQuery's `'''` strings, JDBC's
    `{fn ...}` escapes and MySQL's `:=`;
  - `]]`, and a comment or a quoted `]` inside `[ ]`, which SQL Server reads as part of a
    bracketed name;
  - unclosed quotes or comments;
- **Metabase's template syntax**, `{{...}}` and `[[...]]`, which Metabase rewrites after the
  check.

A saved question written in SQL passes the same check before `run_question` runs it, because
whoever saved it may have had access the agent should not borrow. Its template syntax is read
as Metabase could send it: each `{{variable}}` as `NULL` and as an inlined `-1`, and the SQL
checked once for every combination of kept and dropped `[[ optional ]]` clauses, spliced in
exactly as Metabase does, because dropping a clause between two kept ones can join their edges
into a comment, a quote or a keyword. So a question may hold at most 8 optional clauses. A
variable written straight after a `-` is refused, because an inlined negative number makes `--`.
A question using a snippet (`{{snippet: ...}}`) or another question (`{{#123}}`) is refused,
because Metabase adds that SQL after the check.

The guard is a guard. A list of refused functions cannot name every function that writes in
every database and extension, and the guard accepts any function it does not know. The boundary
is a read-only database user (Setup, step 1).

## Masking

The values of a column whose name or display name contains a `mask_columns` fragment, ignoring
case, are replaced by `[masked]`, and the result says which columns were masked. NULL and
true/false are kept, so "is it set" and "is it on" still get an answer. The default fragments are
`email`, `phone`, `address`, `street`, `postcode`, `first_name`, `last_name`, `iban`, `token`,
`secret`, `password` and `api_key`.

Matching is by name, so SQL that renames a column (`SELECT email AS x`) is not masked. This is
why the group should not see tables with personal data at all (Setup, step 2): masking catches an
accident, the group's permissions stop a determined query.

## Errors

Tools never throw; a failure comes back as `{ is_error: true }` with a fix hint. A 401 says the
key needs replacing, a 403 that the group may not reach it (Metabase's own sentence is passed
on), a 404 how to look the id up, 429 and 503 to wait. A query Metabase could not run returns its
reason. The key, and anything shaped like a Metabase key, is scrubbed from every message.
Redirects are refused, so the key never reaches another host.

## Licence

Apache-2.0
