import { describe, it, expect, vi } from "vitest";
import type { Octokit } from "@octokit/rest";
import type { ToolContext } from "@tuttiai/types";
import { createMergePullRequestTool } from "../src/tools/merge-pull-request.js";

const ctx: ToolContext = { session_id: "test", agent_name: "test" };

describe("merge_pull_request", () => {
  it("redacts a credential in GitHub's refusal detail", async () => {
    const token = "ghp_" + "a".repeat(36);
    const merge = vi.fn().mockRejectedValue(Object.assign(new Error("blocked by " + token), { status: 405 }));
    // Safe: the tool only calls pulls.merge, which the mock defines.
    const tool = createMergePullRequestTool({ pulls: { merge } } as unknown as Octokit);

    const result = await tool.execute(
      tool.parameters.parse({ owner: "o", repo: "r", pr_number: 1, expected_head_sha: "abc123" }),
      ctx,
    );

    expect(result.is_error).toBe(true);
    expect(result.content).not.toContain(token);
  });
});
