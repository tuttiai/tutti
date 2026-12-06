---
"@tuttiai/email": patch
---

Audit of the Email voice outbound and read tools. Recipients must each be exactly one address (`addr@host` or `Name <addr@host>`), subjects, `in_reply_to` and `references` must stay on one line, and `send` refuses a CR, LF or NUL in any header value, closing a header-injection route (a smuggled Bcc). A call may address at most 20 recipients across to, cc and bcc, and a References chain is capped at 50. A configured `from` containing a line break disables the voice with a clear message. The IMAP and SMTP passwords are redacted from errors by exact match, SMTP 4xx replies say to wait and retry once and 5xx replies say not to retry, and a partly rejected send lists the refused recipients instead of reporting success. `list_inbox` now returns the newest messages rather than the oldest, collapses sender and subject to one capped line each, and labels them as untrusted external content.
