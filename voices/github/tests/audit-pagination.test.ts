import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Octokit } from "@octokit/rest";
import type { ToolContext } from "@tuttiai/types";
import { createListIssuesTool } from "../src/tools/list-issues.js";
import { createListPullRequestChecksTool } from "../src/tools/list-pull-request-checks.js";
import { createGetPullRequestTool } from "../src/tools/get-pull-request.js";
import { createListRepositoriesTool } from "../src/tools/list-repositories.js";
import { createGetIssueTool } from "../src/tools/get-issue.js";
import { capBody, ghErrorMessage, MAX_BODY_CHARS } from "../src/utils/format.js";

const ctx: ToolContext = { session_id: "test", agent_name: "test" };

function mock() {
  return {
    issues: { listForRepo: vi.fn(), get: vi.fn() },
    pulls: { get: vi.fn(), listReviews: vi.fn() },
    checks: { listForRef: vi.fn() },
    repos: { getCombinedStatusForRef: vi.fn(), listForOrg: vi.fn(), listForUser: vi.fn() },
  };
}
let octokit: ReturnType<typeof mock>;
// Safe: each tool only touches the methods the mock defines above.
const as = (): Octokit => octokit as unknown as Octokit;

beforeEach(() => {
  octokit = mock();
});

const issue = (n: number) => ({ number: n, title: `Issue ${n}`, state: "open", labels: [], html_url: `u/${n}` });
const pr = (n: number) => ({ number: n, title: `PR ${n}`, state: "open", labels: [], html_url: `u/${n}`, pull_request: {} });

describe("list_issues across pages", () => {
  it("reads on when the first page is mostly pull requests", async () => {
    // limit 20 reads 60 per page; page 1 holds 5 issues among 55 PRs, page 2 holds 30 more issues.
    octokit.issues.listForRepo.mockImplementation(async ({ page = 1 }: { page?: number }) => ({
      data:
        page === 1
          ? [...Array.from({ length: 5 }, (_, i) => issue(i + 1)), ...Array.from({ length: 55 }, (_, i) => pr(100 + i))]
          : Array.from({ length: 30 }, (_, i) => issue(200 + i)),
    }));
    const tool = createListIssuesTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "o", repo: "r" }), ctx);
    expect(result.content).toContain("20 open issues");
    expect(result.content).toContain("#204");
  });

  it("does not claim only pull requests exist when a later page has issues", async () => {
    octokit.issues.listForRepo.mockImplementation(async ({ page = 1 }: { page?: number }) => ({
      data: page === 1 ? Array.from({ length: 60 }, (_, i) => pr(i + 1)) : [issue(900)],
    }));
    const tool = createListIssuesTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "o", repo: "r" }), ctx);
    expect(result.content).not.toContain("only pull requests");
    expect(result.content).toContain("#900");
  });

  it("says when more issues exist than were returned", async () => {
    octokit.issues.listForRepo.mockResolvedValue({ data: Array.from({ length: 50 }, (_, i) => issue(i + 1)) });
    const tool = createListIssuesTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "o", repo: "r", limit: 5 }), ctx);
    expect(result.content).toContain("more issues exist");
  });
});

function runs(from: number, count: number, conclusion = "success") {
  return Array.from({ length: count }, (_, i) => ({
    id: from + i,
    name: `job ${from + i}`,
    status: "completed",
    conclusion,
    html_url: null,
    output: { title: null, summary: null },
  }));
}

describe("list_pull_request_checks across pages", () => {
  beforeEach(() => {
    octokit.pulls.get.mockResolvedValue({ data: { number: 7, head: { ref: "f", sha: "abc" } } });
    octokit.repos.getCombinedStatusForRef.mockResolvedValue({ data: { state: "success", total_count: 0, statuses: [] } });
  });

  it("reports failing when the failed check is on the second page", async () => {
    octokit.checks.listForRef.mockImplementation(async ({ page = 1 }: { page?: number }) => ({
      data: { total_count: 101, check_runs: page === 1 ? runs(1, 100) : runs(101, 1, "failure") },
    }));
    const tool = createListPullRequestChecksTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "o", repo: "r", pr_number: 7 }), ctx);
    expect(result.content).toContain("100 passed, 1 failed");
    expect(result.content).toContain("(verdict: failing)");
  });

  it("is never green when it could not read every check", async () => {
    octokit.checks.listForRef.mockResolvedValue({ data: { total_count: 250, check_runs: runs(1, 3) } });
    const tool = createListPullRequestChecksTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "o", repo: "r", pr_number: 7 }), ctx);
    expect(result.content).not.toContain("(verdict: green)");
    expect(result.content).toContain("incomplete");
  });
});

describe("get_pull_request reviews", () => {
  const review = (id: number) => ({ id, state: "COMMENTED", user: { login: "u" }, commit_id: null, submitted_at: "2026-01-01T00:00:00Z" });
  const PR = {
    number: 1, title: "T", state: "open", merged: false, user: { login: "a" }, head: { ref: "h", sha: "s" },
    base: { ref: "main" }, changed_files: 1, additions: 1, deletions: 1, comments: 0, review_comments: 0, html_url: "u", body: "b",
  };

  it("shows the latest reviews, not the oldest, when there are more than a page", async () => {
    octokit.pulls.get.mockResolvedValue({ data: PR });
    octokit.pulls.listReviews.mockImplementation(async ({ page = 1 }: { page?: number }) => ({
      data: page === 1 ? Array.from({ length: 100 }, (_, i) => review(i + 1)) : Array.from({ length: 50 }, (_, i) => review(101 + i)),
    }));
    const tool = createGetPullRequestTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "o", repo: "r", pr_number: 1 }), ctx);
    expect(result.content).toContain("Reviews: 150 (showing the latest 100)");
    expect(result.content).toContain("(review 150)");
    expect(result.content).not.toContain("(review 1)");
  });

  it("caps a huge description", async () => {
    octokit.pulls.get.mockResolvedValue({ data: { ...PR, body: "x".repeat(MAX_BODY_CHARS * 3) } });
    octokit.pulls.listReviews.mockResolvedValue({ data: [] });
    const tool = createGetPullRequestTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "o", repo: "r", pr_number: 1 }), ctx);
    expect(result.content.length).toBeLessThan(MAX_BODY_CHARS + 2000);
    expect(result.content).toContain("Description cut");
  });
});

describe("get_issue", () => {
  it("caps a huge description", async () => {
    octokit.issues.get.mockResolvedValue({
      data: { number: 1, title: "T", state: "open", user: null, labels: [], assignees: [], comments: 0, html_url: "u", created_at: "d", body: "y".repeat(MAX_BODY_CHARS * 2) },
    });
    const tool = createGetIssueTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "o", repo: "r", issue_number: 1 }), ctx);
    expect(result.content).toContain("Description cut");
  });
});

describe("capBody", () => {
  it("leaves a short body alone", () => {
    expect(capBody("short")).toBe("short");
  });
});

describe("list_repositories fallback", () => {
  const withStatus = (status: number) => Object.assign(new Error("boom"), { status });

  it("does not retry as a user when the organisation call is rate limited", async () => {
    octokit.repos.listForOrg.mockRejectedValue(withStatus(403));
    const tool = createListRepositoriesTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "o" }), ctx);
    expect(result.is_error).toBe(true);
    expect(octokit.repos.listForUser).not.toHaveBeenCalled();
  });

  it("falls back to a user on 404", async () => {
    octokit.repos.listForOrg.mockRejectedValue(withStatus(404));
    octokit.repos.listForUser.mockResolvedValue({ data: [{ name: "a", description: null, stargazers_count: 1, language: null }] });
    const tool = createListRepositoriesTool(as());
    const result = await tool.execute(tool.parameters.parse({ owner: "u", type: "private" }), ctx);
    expect(result.content).toContain("public, not private");
  });
});

describe("ghErrorMessage on 403", () => {
  const forbidden = (message: string, headers: Record<string, string> = {}) =>
    Object.assign(new Error(message), { status: 403, response: { headers } });

  it("names a permission problem rather than a rate limit", () => {
    const text = ghErrorMessage(forbidden("Resource not accessible by personal access token"), "o/r");
    expect(text).not.toMatch(/likely rate limited/);
    expect(text).toContain("permission problem");
  });

  it("reports an exhausted primary limit with its reset time", () => {
    const text = ghErrorMessage(forbidden("API rate limit exceeded", { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1800000000" }));
    expect(text).toContain("rate limit exhausted");
    expect(text).toContain("2027-01-15");
  });

  it("tells the caller to wait on a secondary limit", () => {
    const text = ghErrorMessage(forbidden("You have exceeded a secondary rate limit", { "retry-after": "60" }));
    expect(text).toContain("Wait 60 seconds");
    expect(text).toContain("do not retry in a loop");
  });
});
