import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Octokit } from "@octokit/rest";
import type { ToolContext } from "@tuttiai/types";
import { createGetReviewTool } from "../src/tools/get-review.js";
import { createReplyToReviewCommentTool } from "../src/tools/reply-to-review-comment.js";
import { createResolveReviewThreadTool } from "../src/tools/resolve-review-thread.js";

const ctx: ToolContext = { session_id: "test", agent_name: "test" };

// Mock Octokit: only the methods these three tools call.
function createMockOctokit() {
  return {
    pulls: { getReview: vi.fn(), createReplyForReviewComment: vi.fn() },
    graphql: vi.fn(),
  };
}

let octokit: ReturnType<typeof createMockOctokit>;

// Safe: each tool only touches the methods the mock defines above.
const asOctokit = (): Octokit => octokit as unknown as Octokit;

beforeEach(() => {
  octokit = createMockOctokit();
});

const httpError = (status: number, message: string, headers: Record<string, string> = {}) =>
  Object.assign(new Error(message), { status, response: { headers } });

const graphqlError = (type: string) =>
  Object.assign(new Error(`Request failed due to following response errors:\n - ${type}`), {
    name: "GraphqlResponseError",
    errors: [{ type, message: type }],
  });

describe("get_review", () => {
  const run = () => {
    const t = createGetReviewTool(asOctokit());
    return t.execute(t.parameters.parse({ owner: "o", repo: "r", pr_number: 7, review_id: 55 }), ctx);
  };
  const review = (over: Record<string, unknown>) => ({
    data: {
      id: 55,
      state: "COMMENTED",
      user: { login: "tutti-review[bot]" },
      commit_id: "abc1234def5678",
      submitted_at: "2026-12-15T09:00:00Z",
      html_url: "https://github.com/o/r/pull/7#pullrequestreview-55",
      body: "",
      ...over,
    },
  });

  it("returns the marker line at the top of a review body", async () => {
    const marker = "<!-- tutti-pr-review head=abc1234def5678 previous=0011223344 -->";
    octokit.pulls.getReview.mockResolvedValue(review({ body: `${marker}\n\nTwo findings below.` }));
    const { content } = await run();
    expect(octokit.pulls.getReview).toHaveBeenCalledWith({ owner: "o", repo: "r", pull_number: 7, review_id: 55 });
    expect(content.split("\n")).toContain(marker);
    expect(content).toContain("Review 55 on pull request #7: commented");
    expect(content).toContain("Author: tutti-review[bot]");
    expect(content).toContain("Commit: abc1234def5678");
  });

  it("trims a long body after its marker and says it was cut", async () => {
    octokit.pulls.getReview.mockResolvedValue(review({ body: `<!-- m -->\n${"z".repeat(3000)}` }));
    const { content } = await run();
    expect(content).toContain("<!-- m -->");
    expect(content).toContain("[cut at 2,000 of 3,011 characters]");
  });

  it("shows a pending review with no body as such", async () => {
    octokit.pulls.getReview.mockResolvedValue(review({ submitted_at: undefined, state: "PENDING" }));
    const { content } = await run();
    expect(content).toContain("Submitted: not yet (pending)");
    expect(content).toContain("(no body)");
  });

  it("points at get_pull_request when the review is not found", async () => {
    octokit.pulls.getReview.mockRejectedValue(httpError(404, "Not Found"));
    const result = await run();
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("[404] Review 55 was not found on pull request #7 in o/r.");
    expect(result.content).toContain("get_pull_request");
  });

  it("is read-only", () => {
    expect(createGetReviewTool(asOctokit()).destructive).toBeUndefined();
  });
});

describe("reply_to_review_comment", () => {
  const run = (input: Record<string, unknown> = {}) => {
    const t = createReplyToReviewCommentTool(asOctokit());
    return t.execute(t.parameters.parse({ owner: "o", repo: "r", pr_number: 7, comment_id: 1003, body: "Fixed, thanks.", ...input }), ctx);
  };

  it("posts to the replies endpoint of that comment and returns the reply's URL", async () => {
    octokit.pulls.createReplyForReviewComment.mockResolvedValue({ data: { html_url: "https://github.com/o/r/pull/7#discussion_r2002" } });
    const { content, is_error } = await run();
    expect(octokit.pulls.createReplyForReviewComment).toHaveBeenCalledWith({
      owner: "o",
      repo: "r",
      pull_number: 7,
      comment_id: 1003,
      body: "Fixed, thanks.",
    });
    expect(is_error).toBeUndefined();
    expect(content).toContain("URL: https://github.com/o/r/pull/7#discussion_r2002");
  });

  it("names the comment and says to list the threads again on a 404", async () => {
    octokit.pulls.createReplyForReviewComment.mockRejectedValue(httpError(404, "Not Found"));
    const result = await run();
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("Review comment 1003 on pull request #7 in o/r is gone");
    expect(result.content).toContain("list_review_threads");
  });

  it("passes other failures to the shared formatter", async () => {
    octokit.pulls.createReplyForReviewComment.mockRejectedValue(httpError(422, "Validation Failed"));
    expect((await run()).content).toContain("[422] GitHub validation failed");
  });

  it("refuses an empty reply before any request", () => {
    const t = createReplyToReviewCommentTool(asOctokit());
    expect(() => t.parameters.parse({ owner: "o", repo: "r", pr_number: 7, comment_id: 1003, body: "" })).toThrow();
  });

  it("is marked destructive", () => {
    expect(createReplyToReviewCommentTool(asOctokit()).destructive).toBe(true);
  });
});

describe("resolve_review_thread", () => {
  const run = (resolved: boolean) => {
    const t = createResolveReviewThreadTool(asOctokit());
    return t.execute(t.parameters.parse({ thread_id: "PRRT_abc", resolved }), ctx);
  };

  it("calls resolveReviewThread to resolve", async () => {
    octokit.graphql.mockResolvedValue({ resolveReviewThread: { thread: { id: "PRRT_abc", isResolved: true } } });
    const { content } = await run(true);
    const [query, variables] = octokit.graphql.mock.calls[0] ?? [];
    expect(query).toContain("resolveReviewThread(input: { threadId: $id })");
    expect(query).not.toContain("unresolveReviewThread");
    expect(variables).toEqual({ id: "PRRT_abc" });
    expect(content).toBe("Resolved review thread PRRT_abc.");
  });

  it("calls unresolveReviewThread to reopen", async () => {
    octokit.graphql.mockResolvedValue({ unresolveReviewThread: { thread: { id: "PRRT_abc", isResolved: false } } });
    const { content } = await run(false);
    expect(octokit.graphql.mock.calls[0]?.[0]).toContain("unresolveReviewThread(input: { threadId: $id })");
    expect(content).toBe("Reopened review thread PRRT_abc.");
  });

  it("says the token needs pull request write access on a GraphQL permission error", async () => {
    octokit.graphql.mockRejectedValue(graphqlError("FORBIDDEN"));
    const result = await run(true);
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("needs pull request write access");
  });

  it("says the same on an HTTP 403 that is not a rate limit, and not on one that is", async () => {
    octokit.graphql.mockRejectedValueOnce(httpError(403, "Resource not accessible by integration"));
    expect((await run(true)).content).toContain("needs pull request write access");
    octokit.graphql.mockRejectedValueOnce(httpError(403, "You have exceeded a secondary rate limit", { "retry-after": "60" }));
    const limited = (await run(true)).content;
    expect(limited).toContain("secondary rate limit");
    expect(limited).not.toContain("write access");
  });

  it("says to list the threads again when the thread is unknown", async () => {
    octokit.graphql.mockRejectedValue(graphqlError("NOT_FOUND"));
    const result = await run(false);
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("[NOT_FOUND] No review thread PRRT_abc");
    expect(result.content).toContain("list_review_threads");
  });

  it("is marked destructive", () => {
    expect(createResolveReviewThreadTool(asOctokit()).destructive).toBe(true);
  });
});
