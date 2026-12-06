import { describe, it, expect, beforeEach } from "vitest";
import { z } from "zod";

import { InMemorySkillStore, type SkillEventBus } from "../src/in-memory-store.js";
import type { SkillCandidate } from "../src/types.js";

const makeCandidate = (overrides: Partial<SkillCandidate> = {}): SkillCandidate => ({
  id: "cand-1",
  name_suggestion: "summarise_repo",
  description: "Summarise a repo.",
  signature: { input: z.object({ path: z.string() }) },
  constituent_tools: ["read_file"],
  evidence_trajectory_ids: ["t1"],
  proposed_at: new Date("2026-05-17T11:00:00Z"),
  ...overrides,
});

const throwingBus: SkillEventBus = {
  emit: () => {
    throw new Error("listener exploded");
  },
};

describe("InMemorySkillStore audit", () => {
  let store: InMemorySkillStore;

  beforeEach(() => {
    store = new InMemorySkillStore();
  });

  describe("event listener failures", () => {
    it("still resolves approveCandidate when a listener throws, with the skill stored", async () => {
      const noisy = new InMemorySkillStore({ events: throwingBus });
      await noisy.proposeCandidate(makeCandidate());

      const skill = await noisy.approveCandidate("cand-1");

      expect(skill.status).toBe("approved");
      expect(await noisy.listSkills()).toHaveLength(1);
    });

    it("still resolves proposeCandidate and rejectCandidate when a listener throws", async () => {
      const noisy = new InMemorySkillStore({ events: throwingBus });

      await expect(noisy.proposeCandidate(makeCandidate())).resolves.toBeUndefined();
      await expect(noisy.rejectCandidate("cand-1")).resolves.toBeUndefined();
    });
  });

  describe("isolation from caller mutation", () => {
    it("does not let a caller widen an approved skill's permissions through the returned object", async () => {
      await store.proposeCandidate(makeCandidate());
      const skill = await store.approveCandidate("cand-1", { required_permissions: ["network"] });

      skill.required_permissions.push("shell");
      skill.is_destructive = true;

      const [stored] = await store.listSkills();
      expect(stored?.required_permissions).toEqual(["network"]);
      expect(stored?.is_destructive).toBe(false);
    });

    it("does not let a caller mutate a proposed candidate after the fact", async () => {
      const candidate = makeCandidate();
      await store.proposeCandidate(candidate);

      candidate.constituent_tools.push("run_shell");

      const [stored] = await store.listCandidates();
      expect(stored?.constituent_tools).toEqual(["read_file"]);
    });
  });

  describe("re-proposing a reviewed id", () => {
    it("rejects a candidate whose id is already a reviewed skill", async () => {
      await store.proposeCandidate(makeCandidate());
      await store.rejectCandidate("cand-1");

      await expect(store.proposeCandidate(makeCandidate())).rejects.toThrow(/already reviewed/);

      const [kept] = await store.listSkills();
      expect(kept?.status).toBe("rejected");
      expect(await store.listCandidates()).toEqual([]);
    });
  });
});
