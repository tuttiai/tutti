import { describe, expect, it } from "vitest";

import { legacySpanNaming } from "../src/semconv/naming.js";
import { makeSpan } from "./helpers/make-span.js";

const llm = (attributes = {}) => makeSpan({ kind: "llm", name: "llm.completion", attributes });

describe("time to first chunk and token: legacy export", () => {
  it("carries both fields as whole milliseconds when set", () => {
    const { attributes } = legacySpanNaming(llm({
      model: "m", time_to_first_chunk_ms: 120, time_to_first_token_ms: 340,
    }));
    expect(attributes).toEqual({
      model: "m", time_to_first_chunk_ms: 120, time_to_first_token_ms: 340, "tutti.kind": "llm",
    });
  });

  it("leaves both keys out of a span that did not stream", () => {
    const { attributes } = legacySpanNaming(llm({ model: "m", prompt_tokens: 10 }));
    expect(attributes).not.toHaveProperty("time_to_first_chunk_ms");
    expect(attributes).not.toHaveProperty("time_to_first_token_ms");
  });

  it("carries only the chunk time for a stream that had no text", () => {
    const { attributes } = legacySpanNaming(llm({ time_to_first_chunk_ms: 80 }));
    expect(attributes).toEqual({ time_to_first_chunk_ms: 80, "tutti.kind": "llm" });
  });
});
