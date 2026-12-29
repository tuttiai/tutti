import { z } from "zod";
import type { Octokit } from "@octokit/rest";
import { SecretsManager } from "@tuttiai/core";
import type { Tool } from "@tuttiai/types";
import { ghErrorMessage, httpStatus } from "../utils/format.js";

const parameters = z.object({
  owner: z.string().describe("Repo owner or org"),
  repo: z.string().describe("Repository name"),
  pr_number: z.number().int().describe("Pull request number"),
  comment_id: z
    .number()
    .int()
    .positive()
    .describe("A thread's comment_id from list_review_threads: its first comment. GitHub takes no reply to a reply."),
  body: z.string().min(1).describe("The reply (markdown)"),
});

type Input = z.infer<typeof parameters>;

function describeFailure(error: unknown, input: Input): string {
  const where = `${input.owner}/${input.repo}`;
  if (httpStatus(error) !== 404) return ghErrorMessage(error, where);
  return SecretsManager.redact(
    `[404] Review comment ${String(input.comment_id)} on pull request #${String(input.pr_number)} in ${where} is gone: ` +
      `it was deleted, or it is not a comment on this pull request.\n` +
      `List the threads again with list_review_threads and reply to a thread's comment_id.`,
  );
}

/**
 * Build the `reply_to_review_comment` tool.
 *
 * Posts a reply in an existing review thread, under its first comment, so a
 * reviewer can answer an author or confirm a fix in the thread itself
 * rather than raising the point again in a new review.
 *
 * Marked `destructive` so it gates on human approval by default, like every
 * other tool in this voice that posts to a pull request since `create_review`.
 *
 * @param octokit - Authenticated Octokit client.
 * @returns The tool, ready to add to a voice's `tools` array.
 */
export function createReplyToReviewCommentTool(octokit: Octokit): Tool<Input> {
  return {
    name: "reply_to_review_comment",
    description:
      "Reply in a review thread on a pull request, under the thread's first comment (comment_id from " +
      "list_review_threads). Returns the reply's URL.",
    parameters,
    destructive: true,
    execute: async (input) => {
      try {
        const { data: reply } = await octokit.pulls.createReplyForReviewComment({
          owner: input.owner,
          repo: input.repo,
          pull_number: input.pr_number,
          comment_id: input.comment_id,
          body: input.body,
        });
        return {
          content: `Replied to review comment ${String(input.comment_id)} on pull request #${String(input.pr_number)}\nURL: ${reply.html_url}`,
        };
      } catch (error) {
        return { content: describeFailure(error, input), is_error: true };
      }
    },
  };
}
