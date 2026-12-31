import { describe, expect, it } from "vitest";

import { GEN_AI_ATTRIBUTES } from "../src/semconv/genai-attributes.js";
import { genAiSpanNaming } from "../src/semconv/genai-naming.js";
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

describe("time to first chunk and token: semconv genai", () => {
  it("names the 1.43.0 span attribute for time to first chunk", () => {
    expect(GEN_AI_ATTRIBUTES.RESPONSE_TIME_TO_FIRST_CHUNK).toBe("gen_ai.response.time_to_first_chunk");
  });

  it("replaces the chunk time with gen_ai.response.time_to_first_chunk in seconds", () => {
    const { attributes } = genAiSpanNaming(llm({ model: "m", time_to_first_chunk_ms: 1250 }));
    expect(attributes["gen_ai.response.time_to_first_chunk"]).toBe(1.25);
    expect(attributes).not.toHaveProperty("time_to_first_chunk_ms");
  });

  it("passes the token time through under its Tutti name, as no gen_ai span attribute exists", () => {
    const { attributes } = genAiSpanNaming(llm({ model: "m", time_to_first_token_ms: 340 }));
    expect(attributes["time_to_first_token_ms"]).toBe(340);
    expect(Object.keys(attributes).filter((k) => k.includes("first_token"))).toEqual(["time_to_first_token_ms"]);
  });

  it("keeps a measured zero as 0 seconds", () => {
    const { attributes } = genAiSpanNaming(llm({ time_to_first_chunk_ms: 0 }));
    expect(attributes["gen_ai.response.time_to_first_chunk"]).toBe(0);
  });

  it("emits neither key for a span that did not stream", () => {
    const { attributes } = genAiSpanNaming(llm({ model: "m", prompt_tokens: 10 }));
    expect(Object.keys(attributes).filter((k) => k.includes("first_"))).toEqual([]);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])("leaves out a chunk time of %s", (bad) => {
    const { attributes } = genAiSpanNaming(llm({ time_to_first_chunk_ms: bad }));
    expect(Object.keys(attributes).filter((k) => k.includes("first_chunk"))).toEqual([]);
  });

  it("does not map the timing keys on agent or tool spans", () => {
    const span = makeSpan({ kind: "tool", name: "tool.call", attributes: { tool_name: "t", time_to_first_chunk_ms: 5 } });
    const { attributes } = genAiSpanNaming(span);
    expect(attributes).not.toHaveProperty("gen_ai.response.time_to_first_chunk");
    expect(attributes["time_to_first_chunk_ms"]).toBe(5);
  });
});
