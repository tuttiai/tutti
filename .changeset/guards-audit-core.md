---
"@tuttiai/core": patch
---

Guard audit fixes. `PromptGuard.wrap` now defuses its own markers when they are written with extra whitespace or tabs, defuses forged warning and reminder lines, and keeps a hostile tool name on one line. `SecretsManager.redact` now also covers JSON Web Tokens, PEM private keys, GitLab, npm, SendGrid, Shopify and Stripe webhook secrets, Slack webhook URLs and the password in URL credentials, with a test that 100 KB of hostile input redacts within a time bound.
