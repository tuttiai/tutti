import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Octokit } from "@octokit/rest";
import type { ToolContext } from "@tuttiai/types";
import { createListReviewThreadsTool } from "../src/tools/list-review-threads.js";
import { graphqlErrorTypes, isPermissionDenied, trimText } from "../src/utils/format.js";

const ctx: ToolContext = { session_id: "test", agent_name: "test" };

function createMockOctokit() {
  return { graphql: vi.fn() };
}

let octokit: ReturnType<typeof createMockOctokit>;

// Safe: list_review_threads only calls octokit.graphql, which the mock defines.
const asOctokit = (): Octokit => octokit as unknown as Octokit;

beforeEach(() => {
  octokit = createMockOctokit();
});

type Author = { __typename: string; login: string };

const comment = (id: string, author: Author | string, body: string) => ({
  fullDatabaseId: id,
  body,
  author: typeof author === "string" ? { __typename: "User", login: author } : author,
  originalCommit: { oid: "abc1234def5678" },
});

type Comment = ReturnType<typeof comment>;

const thread = (id: string, comments: Comment[], over: Record<string, unknown> = {}) => ({
  id,
  isResolved: false,
  isOutdated: false,
  path: "src/a.ts",
  line: 12,
  originalLine: 10,
  comments: { totalCount: comments.length, nodes: comments },
  ...over,
});

const page = (nodes: unknown[], opts: { total?: number; previous?: boolean; cursor?: string | null } = {}) => ({
  repository: {
    pullRequest: {
      reviewThreads: {
        totalCount: opts.total ?? nodes.length,
        pageInfo: { hasPreviousPage: opts.previous ?? false, startCursor: opts.cursor ?? null },
        nodes,
      },
    },
  },
});

// One resolved, one outdated with no current line, one with two replies and long bodies.
const three = [
  thread("PRRT_resolved", [comment("1001", "alice", "Rename this.")], { isResolved: true }),
  thread("PRRT_outdated", [comment("1002", "bob", "Old point.")], { isOutdated: true, path: "src/b.ts", line: null, originalLine: 20 }),
  thread("PRRT_replies", [comment("1003", "alice", "x".repeat(500)), comment("1004", "bob", "y".repeat(350)), comment("1005", "alice", "Fixed.")], {
    path: "src/c.ts",
    line: 5,
    originalLine: 5,
  }),
];

const graphqlError = (type: string) =>
  Object.assign(new Error(`Request failed due to following response errors:\n - ${type}`), {
    name: "GraphqlResponseError",
    errors: [{ type, message: type }],
  });

const run = (input: Record<string, unknown> = {}) => {
  const t = createListReviewThreadsTool(asOctokit());
  return t.execute(t.parameters.parse({ owner: "o", repo: "r", pr_number: 7, ...input }), ctx);
};

describe("list_review_threads", () => {
  it("returns every thread with its ids, flags and trimmed bodies", async () => {
    octokit.graphql.mockResolvedValue(page(three));
    const { content, is_error } = await run();
    expect(is_error).toBeUndefined();
    expect(content).toContain("Review threads on pull request #7 in o/r: 3 shown, 3 on the pull request.");
    expect(content).toContain("thread_id: PRRT_resolved · comment_id: 1001 · resolved: yes · outdated: no");
    expect(content).toContain("thread_id: PRRT_outdated · comment_id: 1002 · resolved: no · outdated: yes");
    expect(content).toContain("thread_id: PRRT_replies · comment_id: 1003 · resolved: no · outdated: no");
    expect(content).toContain("src/a.ts (line 12, original line 10, original commit abc1234)");
    expect(content).toContain("src/b.ts (no current line, original line 20, original commit abc1234)");
    expect(content).toContain(`alice: ${"x".repeat(400)}… [cut at 400 of 500 characters]`);
    expect(content).toContain(`↳ bob: ${"y".repeat(300)}… [cut at 300 of 350 characters]`);
    expect(content).toContain("↳ alice: Fixed.");
    expect(content).not.toContain("List cut");
    expect(octokit.graphql).toHaveBeenCalledWith(expect.stringContaining("reviewThreads(last: $last, before: $before)"), {
      owner: "o",
      repo: "r",
      pr: 7,
      last: 50,
      before: null,
      comments: 20,
    });
  });

  it("keeps only the threads a given author started", async () => {
    octokit.graphql.mockResolvedValue(page(three));
    const { content } = await run({ author: "Alice" });
    expect(content).toContain("2 shown, 3 on the pull request");
    expect(content).toContain("Filtered to threads started by Alice.");
    expect(content).toContain("PRRT_resolved");
    expect(content).toContain("PRRT_replies");
    expect(content).not.toContain("PRRT_outdated");
  });

  it("matches a GitHub App's login with or without the [bot] REST adds", async () => {
    const bot = { __typename: "Bot", login: "tutti-review" };
    octokit.graphql.mockResolvedValue(page([thread("PRRT_bot", [comment("2001", bot, "Old finding.")]), ...three]));
    const { content } = await run({ author: "tutti-review[bot]" });
    expect(content).toContain("1 shown");
    expect(content).toContain("tutti-review[bot]: Old finding.");
  });

  it("leaves resolved threads out when include_resolved is false", async () => {
    octokit.graphql.mockResolvedValue(page(three));
    const { content } = await run({ include_resolved: false });
    expect(content).toContain("2 shown, 3 on the pull request");
    expect(content).toContain("Filtered to threads unresolved only.");
    expect(content).not.toContain("PRRT_resolved");
  });

  it("reads older pages until there are none and lists the threads oldest first", async () => {
    octokit.graphql
      .mockResolvedValueOnce(page([three[2]], { total: 2, previous: true, cursor: "c1" }))
      .mockResolvedValueOnce(page([three[0]], { total: 2 }));
    const { content } = await run();
    expect(octokit.graphql).toHaveBeenCalledTimes(2);
    expect(octokit.graphql.mock.calls[1]?.[1]).toMatchObject({ before: "c1" });
    expect(content.indexOf("PRRT_resolved")).toBeLessThan(content.indexOf("PRRT_replies"));
  });

  it("stops at the page cap and says the list was cut", async () => {
    const full = Array.from({ length: 50 }, (_, i) => thread(`PRRT_${String(i)}`, [comment(String(i), "a", "b")]));
    octokit.graphql.mockResolvedValue(page(full, { total: 500, previous: true, cursor: "older" }));
    const { content } = await run();
    expect(octokit.graphql).toHaveBeenCalledTimes(4);
    expect(content).toContain("200 shown, 500 on the pull request");
    expect(content).toContain("List cut: read the newest 200 of 500 threads; the 300 oldest were not read.");
  });

  it("says how many replies of a long thread were not read", async () => {
    const comments = Array.from({ length: 20 }, (_, i) => comment(String(i), "a", "b"));
    octokit.graphql.mockResolvedValue(page([{ ...thread("PRRT_long", comments), comments: { totalCount: 25, nodes: comments } }]));
    expect((await run()).content).toContain("↳ 5 more replies not shown");
  });

  it("says so when no thread is left to show", async () => {
    octokit.graphql.mockResolvedValue(page([]));
    expect((await run()).content).toContain("No threads to show.");
  });

  it("explains a pull request GitHub cannot find", async () => {
    octokit.graphql.mockRejectedValue(graphqlError("NOT_FOUND"));
    const result = await run();
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("[NOT_FOUND] Pull request #7 was not found in o/r.");
  });

  it("refuses an answer in a shape it does not know, without throwing", async () => {
    octokit.graphql.mockResolvedValue({ repository: { pullRequest: { reviewThreads: { nodes: "?" } } } });
    const result = await run();
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("shape this tool does not read");
  });

  it("passes other failures to the shared formatter", async () => {
    octokit.graphql.mockRejectedValue(Object.assign(new Error("Bad credentials"), { status: 401 }));
    expect((await run()).content).toContain("[401] GitHub authentication failed");
  });

  it("is read-only", () => {
    expect(createListReviewThreadsTool(asOctokit()).destructive).toBeUndefined();
  });
});

describe("format helpers for review threads", () => {
  it("trimText keeps short text and names the length of text it cuts", () => {
    expect(trimText("short", 10)).toBe("short");
    expect(trimText("a".repeat(12), 10)).toBe(`${"a".repeat(10)}… [cut at 10 of 12 characters]`);
  });

  it("graphqlErrorTypes reads the type of each GraphQL error and nothing else", () => {
    expect(graphqlErrorTypes(graphqlError("FORBIDDEN"))).toEqual(["FORBIDDEN"]);
    expect(graphqlErrorTypes(new Error("plain"))).toEqual([]);
    expect(graphqlErrorTypes({ errors: [{ message: "no type" }, "junk"] })).toEqual([]);
  });

  it("isPermissionDenied tells a permission refusal from a rate limit", () => {
    const forbidden = (headers: Record<string, string>, message = "Resource not accessible") =>
      Object.assign(new Error(message), { status: 403, response: { headers } });
    expect(isPermissionDenied(graphqlError("FORBIDDEN"))).toBe(true);
    expect(isPermissionDenied(forbidden({}))).toBe(true);
    expect(isPermissionDenied(forbidden({ "retry-after": "30" }))).toBe(false);
    expect(isPermissionDenied(forbidden({ "x-ratelimit-remaining": "0" }))).toBe(false);
    expect(isPermissionDenied(forbidden({}, "API rate limit exceeded"))).toBe(false);
    expect(isPermissionDenied(Object.assign(new Error("Not Found"), { status: 404 }))).toBe(false);
  });
});
