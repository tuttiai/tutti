import { describe, expect, it } from "vitest";

import { parseExecutionEvent, toExecutionEvent } from "../src/event-guard.js";

const frame = (value: unknown): string => JSON.stringify(value);

describe("parseExecutionEvent", () => {
  it("accepts each wire event the server emits", () => {
    const events = [
      { type: "run:start", session_id: null },
      { type: "run:complete", session_id: "s1", path: ["a", "b"] },
      { type: "node:start", node_id: "a", session_id: "s1", timestamp: 1 },
      { type: "node:complete", node_id: "a", session_id: "s1", output: "ok", duration_ms: 5 },
      { type: "node:error", node_id: "a", session_id: null, error: "boom", duration_ms: 5 },
    ];
    for (const event of events) {
      expect(parseExecutionEvent(frame(event))).toEqual(event);
    }
  });

  it("drops invalid JSON", () => {
    expect(parseExecutionEvent("{not json")).toBeNull();
  });

  it("drops JSON that is not an object, which used to throw in the reducer", () => {
    for (const value of [null, 7, "x", [1], true]) {
      expect(parseExecutionEvent(frame(value))).toBeNull();
    }
  });

  it("drops an unknown event type", () => {
    expect(parseExecutionEvent(frame({ type: "state:update", session_id: null }))).toBeNull();
  });

  it("drops a node:complete whose output is not a string, which crashed React", () => {
    const bad = { type: "node:complete", node_id: "a", session_id: null, output: { x: 1 }, duration_ms: 1 };
    expect(parseExecutionEvent(frame(bad))).toBeNull();
  });

  it("drops a node:error with a non-string error or a non-finite duration", () => {
    const base = { type: "node:error", node_id: "a", session_id: null };
    expect(toExecutionEvent({ ...base, error: ["x"], duration_ms: 1 })).toBeNull();
    expect(toExecutionEvent({ ...base, error: "x", duration_ms: Number.NaN })).toBeNull();
    expect(toExecutionEvent({ ...base, error: "x", duration_ms: "1" })).toBeNull();
  });

  it("drops a run:complete whose path is not a string array", () => {
    expect(toExecutionEvent({ type: "run:complete", session_id: null, path: "ab" })).toBeNull();
    expect(toExecutionEvent({ type: "run:complete", session_id: null, path: [1] })).toBeNull();
  });

  it("drops events with a missing node id, bad session id or missing timestamp", () => {
    expect(toExecutionEvent({ type: "node:start", session_id: null, timestamp: 1 })).toBeNull();
    expect(toExecutionEvent({ type: "run:start", session_id: 4 })).toBeNull();
    expect(toExecutionEvent({ type: "node:start", node_id: "a", session_id: null })).toBeNull();
  });

  it("does not carry extra fields through", () => {
    const parsed = toExecutionEvent({ type: "run:start", session_id: null, html: "<img onerror=x>" });
    expect(parsed).toEqual({ type: "run:start", session_id: null });
  });
});
