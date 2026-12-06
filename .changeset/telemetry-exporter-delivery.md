---
"@tuttiai/telemetry": patch
---

The tracer keeps a running span until it ends, so a long agent run no longer loses its root span to the ring buffer. The OTLP exporter sends spans buffered during an in-flight send on shutdown, retries 408 and 429, caps its buffer (`maxBufferedSpans`, default 10,000) and no longer rejects when `onError` throws.
