import { describe, expect, it } from "vitest";
import type { ChatRequest } from "@tuttiai/types";

import { HeuristicClassifier } from "../src/heuristic.js";
import { skipMedia } from "../src/skip-media.js";

describe("skipMedia", () => {
  it("leaves media out of the serialised message", () => {
    const content = [{ type: "tool_result", tool_use_id: "t", content: "ok", media: [{ data: "A".repeat(100) }] }];
    expect(JSON.stringify(content, skipMedia)).toBe('[{"type":"tool_result","tool_use_id":"t","content":"ok"}]');
  });

  it("does not let a screenshot make a request look long to the heuristic", async () => {
    const req: ChatRequest = {
      messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: "ok", media: [{ type: "image", media_type: "image/png", data: "A".repeat(200_000) }] }] }],
    };
    const plain: ChatRequest = { messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: "ok" }] }] };
    const classify = (r: ChatRequest): Promise<string> => new HeuristicClassifier().classify(r, {});
    expect(await classify(req)).toBe(await classify(plain));
  });
});
