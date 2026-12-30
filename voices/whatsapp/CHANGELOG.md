# @tuttiai/whatsapp

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 97a7484: Clear the high npm advisories published since 30 September: `fastify` 5.8.5 → 5.12.5, `mailparser` 3.9.23 → 3.9.28 and `nodemailer` 10.0.1 → 10.0.10, with `@grpc/grpc-js` and `brace-expansion` moved within range in the lockfile.
- 7900aa2: Upgrade `fastify` 5.12.5 → 5.12.8 to clear the moderate advisory GHSA-389g-gv7q-r4x8. The exact pin moves to 5.12.8; no API changes.
- 6415968: Tool error results are passed through `SecretsManager.redact`, so a token or key carried in an upstream error message no longer reaches the model.
- b1252fe: Audit of the WhatsApp voice outbound tools. Cloud API throttle codes (4, 17, 32, 613, 80007, 130429, 131048, 131056) and a bare HTTP 429 now say to wait at least 60 seconds and never retry in a loop, and an expired token (code 190) says how to fix it; `WhatsAppApiError` gains `isRateLimited` and `isAuthFailure`. The configured access token, verify token and app secret are redacted from errors by exact match. Recipients must be real E.164 numbers (8 to 15 digits, no leading zero), a blank text body is refused, template names and language codes are validated, and template `components` are capped at 10 objects and 16 KB. Both tools re-validate their input at execute time and send nothing on failure.
- 25b33e8: The webhook verify token is compared in constant time, and a malformed change in a signed payload no longer drops the messages after it.
