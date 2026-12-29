import { describe, it, expect, afterEach } from "vitest";

import { buildTestServer, textResponse, API_KEY } from "./helpers.js";
import { parseSSE } from "./sse.js";

describe("POST /run/stream", () => {
  let app: Awaited<ReturnType<typeof buildTestServer>>["app"] | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it("returns SSE content-type and ends with run_complete", async () => {
    ({ app } = await buildTestServer([textResponse("Streamed!")]));

    const res = await app.inject({
      method: "POST",
      url: "/run/stream",
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: { input: "hello" },
    });

    expect(res.headers["content-type"]).toContain("text/event-stream");

    const events = parseSSE(res.payload);
    expect(events.length).toBeGreaterThanOrEqual(1);

    const last = events[events.length - 1];
    expect(last).toBeDefined();
    expect(last!.event).toBe("run_complete");
    expect(last!.output).toBe("Streamed!");
    expect(typeof last!.session_id).toBe("string");
    expect(typeof last!.cost_usd).toBe("number");
    expect(typeof last!.duration_ms).toBe("number");
  });

  it("emits turn_start and turn_end events", async () => {
    ({ app } = await buildTestServer([textResponse("OK")]));

    const res = await app.inject({
      method: "POST",
      url: "/run/stream",
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: { input: "hello" },
    });

    const events = parseSSE(res.payload);
    const names = events.map((e) => e.event);

    expect(names).toContain("turn_start");
    expect(names).toContain("turn_end");
  });

  it("carries the run's cumulative usage on turn_end", async () => {
    ({ app } = await buildTestServer([textResponse("OK")]));

    const res = await app.inject({
      method: "POST",
      url: "/run/stream",
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: { input: "hello" },
    });

    const events = parseSSE(res.payload);
    const turnEnd = events.find((e) => e.event === "turn_end");
    const complete = events.find((e) => e.event === "run_complete");

    expect(turnEnd?.usage).toEqual({ input_tokens: 100, output_tokens: 50 });
    // Same shape and figures as run_complete, so one reader serves both.
    expect(turnEnd?.usage).toEqual(complete?.usage);
    expect(turnEnd?.turn).toBe(1);
    expect(typeof turnEnd?.session_id).toBe("string");
  });

  it("returns 400 when input is missing", async () => {
    ({ app } = await buildTestServer([textResponse("unused")]));

    const res = await app.inject({
      method: "POST",
      url: "/run/stream",
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: {},
    });

    expect(res.statusCode).toBe(400);
  });

  it("returns 401 without Authorization header", async () => {
    ({ app } = await buildTestServer([textResponse("unused")]));

    const res = await app.inject({
      method: "POST",
      url: "/run/stream",
      payload: { input: "hello" },
    });

    expect(res.statusCode).toBe(401);
  });

  it("emits an error event when the runtime throws", async () => {
    const harness = await buildTestServer([]);
    app = harness.app;

    harness.runtime.run = () => Promise.reject(new Error("boom"));

    const res = await app.inject({
      method: "POST",
      url: "/run/stream",
      headers: { authorization: `Bearer ${API_KEY}` },
      payload: { input: "hello" },
    });

    const events = parseSSE(res.payload);
    const errEvent = events.find((e) => e.event === "error");
    expect(errEvent).toBeDefined();
    expect(errEvent!.message).toBe("boom");
  });
});
