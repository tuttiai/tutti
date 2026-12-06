import { describe, expect, it, vi } from "vitest";

import { createMockProvider, textResponse } from "../helpers/mock-provider.js";
import {
  boot,
  countingVoice,
  memoryStores,
  nextApproval,
  resumed,
  toolCalls,
  type Counts,
} from "./restart-fixture.js";

/** Pause one turn on two approval-gated calls, then boot two runtimes that hold no live waiter. */
async function pauseOnTwoApprovals() {
  const stores = memoryStores();
  const counts: Counts = { safe_tool: 0, danger_tool: 0, slow_tool: 0 };
  const before = boot(stores, createMockProvider([toolCalls("danger_tool", "danger_tool")]), countingVoice(counts));
  const paused = nextApproval(before);
  void before.run("worker", "clean up").catch(() => undefined);
  const first = await paused;
  await vi.waitFor(async () => {
    expect(await stores.interrupts.listBySession(first.session_id)).toHaveLength(2);
  });
  const ids = (await stores.interrupts.listBySession(first.session_id)).map((r) => r.interrupt_id);
  const providerA = createMockProvider([textResponse("done")]);
  const providerB = createMockProvider([textResponse("done")]);
  const a = boot(stores, providerA, countingVoice(counts));
  const b = boot(stores, providerB, countingVoice(counts));
  return { stores, counts, session_id: first.session_id, ids, a, b, providers: [providerA, providerB] };
}

describe("several approvals in one turn, resolved on two runtimes", () => {
  it("has two pending approvals for the one turn", async () => {
    const { ids } = await pauseOnTwoApprovals();

    expect(ids).toHaveLength(2);
  });

  it("does not resume the turn from an earlier approval while a later one is pending", async () => {
    const { counts, session_id, ids, a, providers } = await pauseOnTwoApprovals();

    await a.resolveInterrupt(ids[0] ?? "", "approved");
    await resumed(a, session_id);

    expect(counts.danger_tool).toBe(0);
    expect(providers[0]?.chat).not.toHaveBeenCalled();
  });

  it("runs each call once when the two approvals land on different runtimes at the same moment", async () => {
    const { counts, session_id, ids, a, b, providers } = await pauseOnTwoApprovals();

    await Promise.all([a.resolveInterrupt(ids[0] ?? "", "approved"), b.resolveInterrupt(ids[1] ?? "", "approved")]);
    await resumed(a, session_id);
    await resumed(b, session_id);

    expect(counts.danger_tool).toBe(2);
    const modelCalls = providers.reduce((n, p) => n + p.chat.mock.calls.length, 0);
    expect(modelCalls).toBe(1);
  });

  it("does not resume the turn again when an earlier approval is resolved a second time elsewhere", async () => {
    const { counts, session_id, ids, a, b } = await pauseOnTwoApprovals();

    await a.resolveInterrupt(ids[0] ?? "", "approved");
    await b.resolveInterrupt(ids[1] ?? "", "approved");
    await resumed(b, session_id);
    await a.resolveInterrupt(ids[0] ?? "", "approved");
    await resumed(a, session_id);

    expect(counts.danger_tool).toBe(2);
  });
});
