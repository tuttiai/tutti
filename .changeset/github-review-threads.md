---
"@tuttiai/github": minor
---

Let a pull request reviewer follow up on its own earlier review instead of posting a new one on every push.

Four new tools. `list_review_threads` lists a pull request's review threads with each thread's id, its first comment's id, the file and lines, the commit it was written on, whether it is resolved or outdated, and its comments trimmed; it can keep only one author's threads or leave resolved ones out, and says when it read fewer threads than the pull request holds. `get_review` reads one review's state, author, commit and body, so a reviewer can read back a marker it wrote at the top. `reply_to_review_comment` answers in a thread and `resolve_review_thread` resolves or reopens one; both are marked `destructive: true`.

`create_review` takes an optional `expected_head_sha`. When the pull request's head is no longer that commit, it posts nothing and the error names the new head. Without it, the tool makes the same requests as before.
