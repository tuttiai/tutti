import { z } from "zod";
import type { Octokit } from "@octokit/rest";
import { SecretsManager } from "@tuttiai/core";
import type { Tool } from "@tuttiai/types";
import { ghErrorMessage, httpStatus, trimText } from "../utils/format.js";

const parameters = z.object({
  owner: z.string().describe("Repo owner or org"),
  repo: z.string().describe("Repository name"),
  pr_number: z.number().int().describe("Pull request number"),
  review_id: z.number().int().positive().describe("The review's id, as get_pull_request lists it: (review <id>)"),
});

type Input = z.infer<typeof parameters>;

/** Longest review body shown, in characters. A marker line at the top always survives the cut. */
const REVIEW_BODY_CHARS = 2_000;

function describeFailure(error: unknown, input: Input): string {
  const where = `${input.owner}/${input.repo}`;
  if (httpStatus(error) !== 404) return ghErrorMessage(error, where);
  return SecretsManager.redact(
    `[404] Review ${String(input.review_id)} was not found on pull request #${String(input.pr_number)} in ${where}.\n` +
      `Take a review id from get_pull_request's list of reviews on that pull request.`,
  );
}

/**
 * Build the `get_review` tool.
 *
 * Reads one pull request review: its state, author, the commit it was given
 * on and its body, trimmed to 2,000 characters. `get_pull_request` lists
 * reviews without their bodies, so a reviewer that writes a marker at the top
 * of its review, such as the head it reviewed, reads it back with this.
 * Read-only.
 *
 * @param octokit - Authenticated Octokit client.
 * @returns The tool, ready to add to a voice's `tools` array.
 */
export function createGetReviewTool(octokit: Octokit): Tool<Input> {
  return {
    name: "get_review",
    description:
      "Get one pull request review by id: its state, author, the commit it was given on, and its body. Take the id " +
      "from get_pull_request.",
    parameters,
    execute: async (input) => {
      try {
        const { data: review } = await octokit.pulls.getReview({
          owner: input.owner,
          repo: input.repo,
          pull_number: input.pr_number,
          review_id: input.review_id,
        });
        const lines = [
          `Review ${String(review.id)} on pull request #${String(input.pr_number)}: ${review.state.toLowerCase().replace(/_/g, " ")}`,
          `Author: ${review.user?.login ?? "unknown"}`,
          `Commit: ${review.commit_id ?? "unknown"}`,
          `Submitted: ${review.submitted_at ?? "not yet (pending)"}`,
          `URL: ${review.html_url}`,
          "",
          review.body === "" ? "(no body)" : trimText(review.body, REVIEW_BODY_CHARS),
        ];
        return { content: lines.join("\n") };
      } catch (error) {
        return { content: describeFailure(error, input), is_error: true };
      }
    },
  };
}
