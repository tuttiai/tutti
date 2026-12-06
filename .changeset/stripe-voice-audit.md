---
"@tuttiai/stripe": patch
---

Harden the Stripe voice. Every request-creating tool (create_customer, create_product, create_price, create_payment_link, create_refund, cancel_payment_intent, cancel_subscription, finalize_invoice, void_invoice) now sends an idempotency key, derived from the tool name and arguments or taken from a new optional `idempotency_key` input, so a retried call cannot act twice. Price and refund amounts are capped at Stripe's maximum, three-decimal currencies must be divisible by 10, and amounts in BHD, JOD, KWD, OMR and TND display correctly. Metadata, phone, payment link items and quantity are length-capped.
