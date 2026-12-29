---
"@tuttiai/github": patch
"@tuttiai/slack": patch
"@tuttiai/discord": patch
"@tuttiai/telegram": patch
"@tuttiai/email": patch
"@tuttiai/stripe": patch
"@tuttiai/twitter": patch
"@tuttiai/whatsapp": patch
---

Tool error results are passed through `SecretsManager.redact`, so a token or key carried in an upstream error message no longer reaches the model.
