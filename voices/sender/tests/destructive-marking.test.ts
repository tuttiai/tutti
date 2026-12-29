import { describe, expect, it } from "vitest";

import { SenderVoice } from "../src/index.js";

describe("destructive marking", () => {
  const voice = new SenderVoice({ api_key: "test-key" });
  const byName = (name: string) => voice.tools.find((t) => t.name === name);

  it("marks the tools that email or delete as destructive", () => {
    for (const name of ["send_campaign", "schedule_campaign", "delete_subscriber"]) {
      expect(byName(name)?.destructive).toBe(true);
    }
  });

  // OWNER DECISION: create_subscriber and update_subscriber can start
  // automations that email real people (their own descriptions say so) yet are
  // not marked destructive. Marking them changes HITL behaviour for existing
  // users, so this stays as it.fails until the owner decides.
  it.fails("marks create_subscriber, which can start emailing automations, as destructive", () => {
    expect(byName("create_subscriber")?.destructive).toBe(true);
  });
});
