---
"@tuttiai/github": patch
---

Fix correctness bugs in the GitHub voice found in a behaviour audit.

`list_pull_request_checks` read one page of 100 check runs, so a failing check on page two gave a green verdict; it now reads every page and never reports green when it could not read them all. `list_issues` filtered pull requests out of a single page, so a repository with many PRs returned fewer issues than asked for, or wrongly said it held only pull requests; it now reads on page by page. `get_pull_request` showed the oldest 100 reviews and dropped the newest; it now shows the latest 100. `list_repositories` retried any organisation failure (rate limit, bad token) as a user lookup and hid the cause; it now falls back only on 404, and says so when a user has no private listing. A 403 is no longer always called a rate limit: primary and secondary limits are told apart from a permission problem using the response headers. Issue and pull request descriptions are capped before they reach the model, and the list tools say when more results exist.
