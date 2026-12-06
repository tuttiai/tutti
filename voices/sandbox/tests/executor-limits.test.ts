import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { spawn } from "node:child_process";
import { execute } from "../src/executor.js";

// Mocked so no real process is started. Kept in this file only: vi.mock
// applies to the whole file.
vi.mock("node:child_process", () => ({ spawn: vi.fn(), execFileSync: vi.fn() }));

const PID = 4242;

interface FakeChild extends EventEmitter {
  pid: number;
  stdout: EventEmitter;
  stderr: EventEmitter;
  kill: ReturnType<typeof vi.fn>;
}

function fakeChild(): FakeChild {
  return Object.assign(new EventEmitter(), {
    pid: PID,
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    kill: vi.fn(),
  });
}

function use(child: FakeChild): void {
  // Safe: execute() only uses on(), pid, stdout, stderr and kill(), which the fake has.
  vi.mocked(spawn).mockReturnValue(child as unknown as ChildProcess);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(spawn).mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("execute process limits", () => {
  it.skipIf(process.platform === "win32")(
    "starts the child in its own process group and kills the group on timeout",
    async () => {
      const child = fakeChild();
      use(child);
      const killGroup = vi.spyOn(process, "kill").mockImplementation(() => true);

      const run = execute("sleep 100 & wait", "bash", { timeout_ms: 1000 });
      await vi.advanceTimersByTimeAsync(0); // let execute reach spawn
      expect(vi.mocked(spawn).mock.calls[0]?.[2]).toMatchObject({ detached: true });

      await vi.advanceTimersByTimeAsync(1000);
      expect(killGroup).toHaveBeenCalledWith(-PID, "SIGKILL");

      child.emit("close", null);
      const result = await run;
      expect(result.exit_code).toBe(137);
    },
  );

  it("stops reading and kills the child once output passes the cap", async () => {
    const child = fakeChild();
    use(child);
    vi.spyOn(process, "kill").mockImplementation(() => true);

    const run = execute("yes", "bash", { timeout_ms: 60_000 });
    await vi.advanceTimersByTimeAsync(0); // let execute reach spawn
    const chunk = Buffer.alloc(1024 * 1024, "a");
    for (let i = 0; i < 8; i++) child.stdout.emit("data", chunk);

    const killed =
      child.kill.mock.calls.length > 0 || vi.mocked(process.kill).mock.calls.length > 0;
    expect(killed).toBe(true);

    child.emit("close", null);
    const result = await run;
    expect(result.truncated).toBe(true);
    expect(result.stderr).toContain("output limit");
  });
});
