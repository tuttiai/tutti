---
"@tuttiai/whatsapp": patch
---

The webhook verify token is compared in constant time, and a malformed change in a signed payload no longer drops the messages after it.
