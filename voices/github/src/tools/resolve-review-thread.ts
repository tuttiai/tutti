import { z } from "zod";
import type { Octokit } from "@octokit/rest";
import { SecretsManager } from "@tuttiai/core";
import type { Tool } from "@tuttiai/types";
import { ghErrorMessage, graphqlErrorTypes, isPermissionDenied } from "../utils/format.js";

const parameters = z.object({
  thread_id: z.string().min(1).describe("A thread_id from list_review_threads (a node id such as PRRT_kwDO…)"),
  resolved: z.boolean().describe("true resolves the thread; false reopens a resolved one"),
});

type Input = z.infer<typeof parameters>;

// REST has no notion of a review thread, so resolving one is GraphQL only.
const RESOLVE = `mutation($id: ID!) { resolveReviewThread(input: { threadId: $id }) { thread { id isResolved } } }`;
const UNRESOLVE = `mutation($id: ID!) { unresolveReviewThread(input: { threadId: $id }) { thread { id isResolved } } }`;

function describeFailure(error: unknown, input: Input): string {
  const verb = input.resolved ? "resolve" : "reopen";
  if (isPermissionDenied(error)) {
    return SecretsManager.redact(
      `[403] GitHub refused to ${verb} review thread ${input.thread_id}: the token cannot write to this pull request.\n` +
        `The token needs pull request write access: "Pull requests: Read and write" on a fine-grained token or ` +
        `GitHub App, or the repo scope on a classic token.`,
    );
  }
  if (graphqlErrorTypes(error).includes("NOT_FOUND")) {
    return SecretsManager.redact(
      `[NOT_FOUND] No review thread ${input.thread_id}, or the token cannot see it.\n` +
        `List the threads again with list_review_threads and use a thread_id from there.`,
    );
  }
  return ghErrorMessage(error, `review thread ${input.thread_id}`);
}

/**
 * Build the `resolve_review_thread` tool.
 *
 * Resolves a review thread, or reopens one, so a reviewer can close a point
 * the author has fixed or answered instead of raising it again. Uses the
 * GraphQL API, because REST has no endpoint for it.
 *
 * Marked `destructive` so it gates on human approval by default, like every
 * other tool in this voice that changes a pull request since `create_review`.
 *
 * @param octokit - Authenticated Octokit client.
 * @returns The tool, ready to add to a voice's `tools` array.
 */
export function createResolveReviewThreadTool(octokit: Octokit): Tool<Input> {
  return {
    name: "resolve_review_thread",
    description:
      "Resolve a review thread on a pull request (resolved: true), or reopen it (resolved: false). Takes a thread_id " +
      "from list_review_threads.",
    parameters,
    destructive: true,
    execute: async (input) => {
      try {
        await octokit.graphql(input.resolved ? RESOLVE : UNRESOLVE, { id: input.thread_id });
        return { content: `${input.resolved ? "Resolved" : "Reopened"} review thread ${input.thread_id}.` };
      } catch (error) {
        return { content: describeFailure(error, input), is_error: true };
      }
    },
  };
}
