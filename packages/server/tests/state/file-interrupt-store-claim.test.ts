import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { InMemorySessionStore, MemoryCheckpointStore, TuttiRuntime } from "@tuttiai/core";
import type { ChatResponse, LLMProvider, Voice } from "@tuttiai/types";

import { FileInterruptStore } from "../../src/state/file-interrupt-store.js";

let dir: string;
const input = { session_id: "s1", tool_name: "delete_file", tool_args: { path: "/x" } };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tutti-interrupts-claim-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("FileInterruptStore.claimResume", () => {
  it("lets exactly one of two concurrent resumers win, across instances on one directory", async () => {
    const first = new FileInterruptStore(dir);
    const second = new FileInterruptStore(dir);
    const r = await first.create(input);
    await first.resolve(r.interrupt_id, "approved");

    const wins = await Promise.all([first.claimResume(r.interrupt_id), second.claimResume(r.interrupt_id)]);

    expect(wins.filter(Boolean)).toHaveLength(1);
  });

  it("keeps the claim across a restart and leaves the record unchanged", async () => {
    const store = new FileInterruptStore(dir);
    const r = await store.create(input);
    const resolved = await store.resolve(r.interrupt_id, "approved", { resolved_by: "ops" });
    await store.claimResume(r.interrupt_id);

    const after = new FileInterruptStore(dir);

    expect(await after.claimResume(r.interrupt_id)).toBe(false);
    expect(await after.get(r.interrupt_id)).toEqual(resolved);
  });

  it("refuses a claim on a pending request and on an unknown id", async () => {
    const store = new FileInterruptStore(dir);
    const r = await store.create(input);

    expect(await store.claimResume(r.interrupt_id)).toBe(false);
    expect(await store.claimResume("00000000-0000-4000-8000-000000000000")).toBe(false);
    expect(await store.claimResume("../escape")).toBe(false);
  });
});

describe("a FileInterruptStore shared by two runtimes", () => {
  it("runs the tool once when both are told the approval at once (#132)", async () => {
    let calls = 0;
    const voice: Voice = {
      name: "counting",
      required_permissions: [],
      tools: [
        {
          name: "danger_tool",
          description: "counts its calls",
          parameters: z.object({ path: z.string() }),
          destructive: true,
          execute: () => {
            calls++;
            return Promise.resolve({ content: "ok" });
          },
        },
      ],
    };
    const use: ChatResponse = {
      id: "r1",
      content: [{ type: "tool_use", id: "call-1", name: "danger_tool", input: { path: "a" } }],
      stop_reason: "tool_use",
      usage: { input_tokens: 1, output_tokens: 1 },
    };
    const done: ChatResponse = {
      id: "r2",
      content: [{ type: "text", text: "done" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
    };
    const provider = (responses: ChatResponse[]): LLMProvider => ({
      chat: () => Promise.resolve(responses.shift() ?? done),
      stream: () => {
        throw new Error("stream is not used here");
      },
    });
    const sessions = new InMemorySessionStore();
    const checkpoints = new MemoryCheckpointStore();
    const interrupts = new FileInterruptStore(dir);
    const boot = (responses: ChatResponse[]): TuttiRuntime =>
      new TuttiRuntime(
        {
          name: "claim",
          provider: provider(responses),
          agents: { worker: { name: "worker", model: "m", system_prompt: "Work.", voices: [voice] } },
        },
        { sessionStore: sessions, checkpointStore: checkpoints, interruptStore: interrupts },
      );
    const live = boot([use, done]);
    const peer = boot([done]);
    const paused = new Promise<string>((resolve) => {
      const off = live.events.on("interrupt:requested", (e) => {
        off();
        resolve(e.interrupt_id);
      });
    });
    const run = live.run("worker", "go");
    const interrupt_id = await paused;

    await Promise.all([peer.resolveInterrupt(interrupt_id, "approved"), live.resolveInterrupt(interrupt_id, "approved")]);
    await Promise.allSettled([run]);
    // Let a background resume on the other runtime finish; there is no timer to advance here.
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));

    expect(calls).toBe(1);
  });
});
