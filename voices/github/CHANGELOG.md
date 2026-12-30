# @tuttiai/github

## 0.3.0

### Minor Changes

- 2698954: Add `create_branch` and `commit_files` to the GitHub voice, so an agent can put a change on a branch through the GitHub API with no git binary or shell, then open a pull request with `create_pull_request`.

  `create_branch` takes `owner`, `repo`, `branch` and an optional `from`, which defaults to the repository's default branch. A branch that already exists comes back as an error pointing at `commit_files`.

  `commit_files` takes `owner`, `repo`, `branch`, `message`, `files` (each a `path` and its full new UTF-8 `content`) and `deletions`, and writes them as one commit through the Git Data API. The branch is fast-forwarded and never force-updated, so a branch that moved meanwhile is reported and left alone. Every path is checked before any request is made: absolute paths, `..`, backslashes, empty segments, anything inside `.git` and duplicates are refused, as are an empty change set, more than 100 entries and content over 1 MB. It refuses to commit to the repository's default branch, so an agent's change always arrives through a pull request.

  Both are marked `destructive: true` and gate on human approval by default. `GitHubVoice` now exposes 13 tools; its constructor and options are unchanged.

- dc1d886: Add `merge_pull_request` to the GitHub voice, so an agent team that owns a repository can land its own pull requests once they pass.

  It takes `owner`, `repo`, `pr_number`, `expected_head_sha` (required) and `merge_method` (`merge`, the default, `squash` or `rebase`). GitHub merges only at that head, so commits pushed after the agent read the checks are never merged unseen; a moved head comes back as a 409 with a fix hint, and a draft, a conflict or a blocking repository rule as a 405. It does not read CI or reviews itself: deciding a pull request is ready stays with the caller's instructions.

  Marked `destructive: true`, so HITL-enabled runtimes gate it behind approval by default. This reverses 0.2.0's "no merge tool" on purpose: the gate, not the absence of the tool, is what keeps merges with a person where they should be. `create_pull_request`'s description now points to it. `GitHubVoice` exposes 23 tools; `tutti-ai search`'s built-in count for `github` moves from 22 to 23.

- 9bc78a2: Add `list_pull_request_checks` and `get_check_run_log` to the GitHub voice, so an agent that opens a pull request can see whether CI passed and, when it did not, why.

  `list_pull_request_checks` takes `owner`, `repo` and `pr_number`, resolves the pull request's head commit and lists every check run on it (name, status, conclusion, start and completion times, link, `check_run_id`, and the output title and summary, truncated) and every commit status, opening with one overall line such as `Overall: 3 passed, 1 failed, 0 pending, 0 skipped (verdict: failing)`. The verdict is `green` only when at least one check exists and none failed or is still running.

  `get_check_run_log` takes `owner`, `repo`, `check_run_id` and an optional `tail_lines` (default 150, at most 1000), downloads that GitHub Actions job's log and returns only its last lines, capped at 40,000 characters. A check run from another app, an expired log, a job still running and a token without Actions read access each come back as an error with a hint.

  Both are read-only and not destructive. `GitHubVoice` now exposes 15 tools; its constructor and options are unchanged. `tutti-ai search`'s built-in tool count for `github` moves from 13 to 15.

- c8e97e8: Add seven tools to the GitHub voice so an agent can keep a pull request moving without stopping for a person, and page `get_file_contents`.

  `edit_file` takes `owner`, `repo`, `branch`, `path`, `message` and `edits` (1 to 50 `{ old_text, new_text }`), reads the whole file at the branch head, applies the replacements in order and commits the result. Each `old_text` must occur exactly once or nothing is committed. It refuses the default branch and never force-updates, as `commit_files` does.

  `update_pull_request` changes a pull request's title and/or description. `mark_ready_for_review` takes a draft out of draft. `update_pull_request_branch` merges the base into the pull request's branch, as GitHub's "Update branch" does. `create_review` submits an `APPROVE`, `REQUEST_CHANGES` or `COMMENT` review with a body. `rerun_workflow_job` re-runs a failed, cancelled or timed-out GitHub Actions job by its `check_run_id` and refuses one still running or one that passed. `get_commit` returns one commit's message, parents and per-file patches, capped at 40,000 characters.

  `get_file_contents` takes `offset` and `limit` (lines, at most 5,000, and 40,000 characters a page). Every file read now opens with a line giving the lines returned, the total lines and bytes, and whether the read is complete or `PARTIAL` with the next offset. Files over 1 MB are read as blobs instead of coming back empty.

  Every new tool that writes is marked `destructive: true`. `GitHubVoice` now exposes 22 tools; its constructor and options are unchanged. `tutti-ai search`'s built-in count for `github` moves from 15 to 22.

- 6920325: `create_review` takes optional `comments` on lines of the diff, so a review's findings sit on the code they are about. A comment on a line the pull request did not change is moved into the review's body instead of making GitHub refuse the whole review.
- 3f45478: Let a pull request reviewer follow up on its own earlier review instead of posting a new one on every push.

  Four new tools. `list_review_threads` lists a pull request's review threads with each thread's id, its first comment's id, the file and lines, the commit it was written on, whether it is resolved or outdated, and its comments trimmed; it can keep only one author's threads or leave resolved ones out, and says when it read fewer threads than the pull request holds. `get_review` reads one review's state, author, commit and body, so a reviewer can read back a marker it wrote at the top. `reply_to_review_comment` answers in a thread and `resolve_review_thread` resolves or reopens one; both are marked `destructive: true`.

  `create_review` takes an optional `expected_head_sha`. When the pull request's head is no longer that commit, it posts nothing and the error names the new head. Without it, the tool makes the same requests as before.

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 0bd31c1: `get_pull_request` lists a pull request's reviews instead of miscounting them.

  It printed `Reviews: <n>` from GitHub's `review_comments` field, which counts inline review comments, so a review with only a body (an approval, a request for changes or a comment with a verdict) counted as none. A QA agent read "Reviews: 0" after a review had been posted and stopped the run to ask the owner to check. It now lists every review with its state, author, the commit it was given on and when it was submitted (or that it is still pending), labels the old figure "Inline review comments", and adds the head commit SHA. A review list it cannot read is said so beside the pull request rather than failing the call.

- 1832244: Fix correctness bugs in the GitHub voice found in a behaviour audit.

  `list_pull_request_checks` read one page of 100 check runs, so a failing check on page two gave a green verdict; it now reads every page and never reports green when it could not read them all. `list_issues` filtered pull requests out of a single page, so a repository with many PRs returned fewer issues than asked for, or wrongly said it held only pull requests; it now reads on page by page. `get_pull_request` showed the oldest 100 reviews and dropped the newest; it now shows the latest 100. `list_repositories` retried any organisation failure (rate limit, bad token) as a user lookup and hid the cause; it now falls back only on 404, and says so when a user has no private listing. A 403 is no longer always called a rate limit: primary and secondary limits are told apart from a permission problem using the response headers. Issue and pull request descriptions are capped before they reach the model, and the list tools say when more results exist.

- 6415968: Tool error results are passed through `SecretsManager.redact`, so a token or key carried in an upstream error message no longer reaches the model.

## 0.2.0

### Minor Changes

- 689ffce: Add `create_pull_request` to the GitHub voice.

  The voice could read pull requests but not open one, so any agent workflow ending in a PR had to leave the voice and shell out to `gh`. The new tool takes `owner`, `repo`, `title`, `head`, `base` and optional `body`, `draft` and `maintainer_can_modify`, and opens a PR from a branch that already exists. It neither creates the branch nor pushes commits; an empty or missing `head` comes back as a 422 with a fix hint rather than an exception.

  Marked `destructive: true`, matching every other outward-facing write in the catalogue, so HITL-enabled runtimes gate it behind approval by default. No merge tool is provided, deliberately.

  `GitHubVoice` now exposes 11 tools. Its constructor and options are unchanged.
