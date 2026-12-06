---
"@tuttiai/email": patch
---

Inbound mail from the mailbox itself, from `mailer-daemon` or `postmaster`, or marked `Auto-Submitted` (other than `no`) is marked Seen and dropped instead of dispatched, closing a reply loop.
