---
"@tuttiai/whatsapp": patch
---

Audit of the WhatsApp voice outbound tools. Cloud API throttle codes (4, 17, 32, 613, 80007, 130429, 131048, 131056) and a bare HTTP 429 now say to wait at least 60 seconds and never retry in a loop, and an expired token (code 190) says how to fix it; `WhatsAppApiError` gains `isRateLimited` and `isAuthFailure`. The configured access token, verify token and app secret are redacted from errors by exact match. Recipients must be real E.164 numbers (8 to 15 digits, no leading zero), a blank text body is refused, template names and language codes are validated, and template `components` are capped at 10 objects and 16 KB. Both tools re-validate their input at execute time and send nothing on failure.
