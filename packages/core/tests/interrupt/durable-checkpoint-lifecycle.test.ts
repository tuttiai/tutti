import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentConfig, ChatMessage, ChatResponse } from "@tuttiai/types";

import { createMockProvider, textResponse } from "../helpers/mock-provider.js";
import { countEvents, freezeHost } from "./host-pause.js";
import {
  bootAgent,
  countingVoice,
  memoryStores,
  nextApproval,
  resumed,
  toolCalls,
  workerAgent,
  type Counts,
  type Stores,
} from "./restart-fixture.js";

beforeEach(() => {
  freezeHost();
});

afterEach(() => {
  vi.useRealTimers();
});

interface FollowUp {
  /** How many times the run restored a checkpoint. */
  restored: number;
  /** The last message of the first request the model was sent, as it was then. */
  sent: ChatMessage | undefined;
  /** The run's final output. */
  output: string;
}

/** One run to make on a session. */
interface Turn {
  session_id: string;
  input: string;
  /** What the model answers, in order. */
  responses: ChatResponse[];
}

/** Run the turn's input on its session in a fresh runtime. */
async function followUp(stores: Stores, durable: AgentConfig, turn: Turn): Promise<FollowUp> {
  const provider = createMockProvider(turn.responses);
  const runtime = bootAgent(stores, provider, durable);
  const events = countEvents(runtime, ["checkpoint:restored"]);
  // Copied when the request is sent: the runner goes on appending to the same array.
  let sent: ChatMessage | undefined;
  runtime.events.on("llm:request", (e) => {
    sent ??= structuredClone(e.request.messages.at(-1));
  });
  const result = await runtime.run("worker", turn.input, turn.session_id);
  return { restored: events.get("checkpoint:restored") ?? 0, sent, output: result.output };
}

/** The plain-text user inputs stored on the session, in order. */
function userInputs(stores: Stores, session_id: string): string[] {
  const messages = stores.sessions.get(session_id)?.messages ?? [];
  return messages.flatMap((m) => (m.role === "user" && typeof m.content === "string" ? [m.content] : []));
}

function setUp(): { stores: Stores; c: Counts; durable: AgentConfig } {
  const c: Counts = { safe_tool: 0, danger_tool: 0, slow_tool: 0 };
  return { stores: memoryStores(), c, durable: workerAgent(countingVoice(c), { durable: true }) };
}

describe("the checkpoints of completed durable runs", () => {
  it("are cleared after every run, so each follow-up on the session takes its own input", async () => {
    const { stores, c, durable } = setUp();
    const first = bootAgent(stores, createMockProvider([toolCalls("safe_tool"), textResponse("one")]), durable);
    const { session_id } = await first.run("worker", "first");

    const twoTurns = [toolCalls("safe_tool"), textResponse("two")];
    const second = await followUp(stores, durable, { session_id, input: "second", responses: twoTurns });
    expect(await stores.checkpoints.loadLatest(session_id)).toBeNull();
    const third = await followUp(stores, durable, { session_id, input: "third", responses: [textResponse("three")] });

    expect([second.restored, third.restored]).toEqual([0, 0]);
    expect(second.sent).toEqual({ role: "user", content: "second" });
    expect(third.sent).toEqual({ role: "user", content: "third" });
    expect([second.output, third.output]).toEqual(["two", "three"]);
    expect(userInputs(stores, session_id)).toEqual(["first", "second", "third"]);
    expect(c.safe_tool).toBe(2);
    expect(await stores.checkpoints.loadLatest(session_id)).toBeNull();
  });

  it("are cleared only for their own session, so a paused session can still resume", async () => {
    const { stores, c, durable } = setUp();
    const host = bootAgent(stores, createMockProvider([toolCalls("safe_tool"), toolCalls("danger_tool")]), durable);
    const paused = nextApproval(host);
    void host.run("worker", "clean up").catch(() => undefined);
    const approval = await paused;
    const pausedCheckpoint = await stores.checkpoints.loadLatest(approval.session_id);
    expect(pausedCheckpoint).not.toBeNull();

    const other = bootAgent(stores, createMockProvider([toolCalls("safe_tool"), textResponse("done")]), durable);
    const { session_id } = await other.run("worker", "other session");
    expect(await stores.checkpoints.loadLatest(session_id)).toBeNull();
    expect(await stores.checkpoints.loadLatest(approval.session_id)).toEqual(pausedCheckpoint);

    const after = bootAgent(stores, createMockProvider([textResponse("cleaned")]), durable);
    await after.resolveInterrupt(approval.interrupt_id, "approved");
    await resumed(after, approval.session_id);
    expect(c).toEqual({ safe_tool: 2, danger_tool: 1, slow_tool: 0 });
    const last = stores.sessions.get(approval.session_id)?.messages.at(-1);
    expect(last?.content).toEqual([{ type: "text", text: "cleaned" }]);
  });

  it("are cleared once a paused run resumes and completes, so a follow-up takes its input", async () => {
    const { stores, c, durable } = setUp();
    const host = bootAgent(stores, createMockProvider([toolCalls("danger_tool")]), durable);
    const paused = nextApproval(host);
    void host.run("worker", "clean up").catch(() => undefined);
    const approval = await paused;
    const after = bootAgent(stores, createMockProvider([textResponse("cleaned")]), durable);
    await after.resolveInterrupt(approval.interrupt_id, "approved");
    await resumed(after, approval.session_id);
    expect(await stores.checkpoints.loadLatest(approval.session_id)).toBeNull();

    const turn = { session_id: approval.session_id, input: "and now?", responses: [textResponse("all clean")] };
    const next = await followUp(stores, durable, turn);

    expect(next.restored).toBe(0);
    expect(next.sent).toEqual({ role: "user", content: "and now?" });
    expect(next.output).toBe("all clean");
    expect(c.danger_tool).toBe(1);
  });
});
