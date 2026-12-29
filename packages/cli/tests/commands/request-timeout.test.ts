/**
 * Every request the CLI makes to a running server carries a timeout signal,
 * so a server that accepts the connection and never answers cannot hang the
 * command. The tail command is exempt: it is a long-lived stream.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { budgetsCommand } from "../../src/commands/cost.js";
import { interruptsListCommand } from "../../src/commands/interrupts.js";
import { tracesListCommand, tracesShowCommand } from "../../src/commands/traces.js";

const OPTS = { url: "http://example:9999", apiKey: "test-key" };

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(process, "exit").mockImplementation(
    // Safe: the stub never returns, it throws so the test can see the exit code.
    ((code?: number) => {
      throw new Error("process.exit(" + String(code) + ")");
    }) as typeof process.exit,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function signalOfFirstCall(): unknown {
  const init = fetchMock.mock.calls[0]?.[1] as { signal?: unknown } | undefined;
  return init?.signal;
}

describe("server requests", () => {
  it("time out for cost budgets", async () => {
    await expect(budgetsCommand({ ...OPTS })).rejects.toThrow("process.exit(1)");
    expect(signalOfFirstCall()).toBeInstanceOf(AbortSignal);
  });

  it("time out for traces list", async () => {
    await expect(tracesListCommand({ ...OPTS })).rejects.toThrow("process.exit(1)");
    expect(signalOfFirstCall()).toBeInstanceOf(AbortSignal);
  });

  it("time out for traces show", async () => {
    await expect(tracesShowCommand("trace-1", { ...OPTS })).rejects.toThrow("process.exit(1)");
    expect(signalOfFirstCall()).toBeInstanceOf(AbortSignal);
  });

  it("time out for interrupts list", async () => {
    await expect(interruptsListCommand({ ...OPTS })).rejects.toThrow("process.exit(1)");
    expect(signalOfFirstCall()).toBeInstanceOf(AbortSignal);
  });
});
