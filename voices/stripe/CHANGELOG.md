# @tuttiai/stripe

## 0.2.0

### Minor Changes

- d9b6c92: Breaking: move to zod 4.6.7, which closes GHSA-mrhx-c7xc-m3w5 (high; zod 3 has no fix). Tool parameters and agent output schemas must now be zod 4 schemas, so upgrade voices and core together: core refuses a schema built with zod 3 by name (`SCHEMA_UNSUPPORTED`). `@tuttiai/core` also moves to openai 6.49.0, whose zod peer accepts zod 4; with openai 4 any project installing zod 4 failed with `ERESOLVE`. Tool definitions sent to models are unchanged apart from the details listed in the changelog.

### Patch Changes

- 6b8e1cb: Harden the Stripe voice. Every request-creating tool (create_customer, create_product, create_price, create_payment_link, create_refund, cancel_payment_intent, cancel_subscription, finalize_invoice, void_invoice) now sends an idempotency key, derived from the tool name and arguments or taken from a new optional `idempotency_key` input, so a retried call cannot act twice. Price and refund amounts are capped at Stripe's maximum, three-decimal currencies must be divisible by 10, and amounts in BHD, JOD, KWD, OMR and TND display correctly. Metadata, phone, payment link items and quantity are length-capped.
- 6415968: Tool error results are passed through `SecretsManager.redact`, so a token or key carried in an upstream error message no longer reaches the model.
