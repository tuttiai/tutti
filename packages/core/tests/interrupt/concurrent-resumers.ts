/**
 * A scenario every {@link InterruptStore} must pass: two runtimes on the same
 * stores, one with the run waiting live and one that is not, both told the
 * approval at the same moment. The tool runs exactly once (#132).
 */

import { expect } from "vitest";

import type { InterruptStore } from "../../src/interrupt/store.js";
import { createMockProvider, textResponse } from "../helpers/mock-provider.js";
import { boot, countingVoice, memoryStores, nextApproval, resumed, toolCalls, type Counts } from "./restart-fixture.js";

/**
 * Pause a run on `danger_tool`, then resolve the approval on two runtimes at once.
 *
 * @param interrupts - The store under test, shared by both runtimes.
 * @returns How many times the tool ran, once everything settled.
 */
export async function runToolWithTwoResumers(interrupts: InterruptStore): Promise<number> {
  const stores = { ...memoryStores(), interrupts };
  const c: Counts = { safe_tool: 0, danger_tool: 0, slow_tool: 0 };
  const live = boot(stores, createMockProvider([toolCalls("danger_tool"), textResponse("done")]), countingVoice(c));
  const paused = nextApproval(live);
  const run = live.run("worker", "go");
  const approval = await paused;
  const peer = boot(stores, createMockProvider([textResponse("done")]), countingVoice(c));

  await Promise.all([
    peer.resolveInterrupt(approval.interrupt_id, "approved"),
    live.resolveInterrupt(approval.interrupt_id, "approved"),
  ]);
  await resumed(peer, approval.session_id);
  await Promise.allSettled([run]);
  await resumed(peer, approval.session_id);

  expect(await interrupts.get(approval.interrupt_id)).toMatchObject({ status: "approved" });
  return c.danger_tool;
}
