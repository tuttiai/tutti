import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { LinearClient } from "../client.js";
import { CREATE_COMMENT } from "../documents.js";
import { failure } from "../utils/format.js";
import { resolveIssue } from "../utils/resolve.js";
import { CommentMutationSchema } from "../utils/schemas.js";

const parameters = z
  .object({
    issue: z.string().min(1).max(100).describe("Issue identifier such as PAT-123, or its id."),
    body: z.string().min(1).max(50000).describe("Markdown comment."),
  })
  .strict();

/**
 * `add_comment`: a markdown comment on an issue.
 *
 * @param client - The Linear client.
 * @returns The tool.
 */
export function createAddCommentTool(client: LinearClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "add_comment",
    description: "Add a markdown comment to a Linear issue, as the API key's user. Returns the comment's link.",
    parameters,
    destructive: true,
    execute: async (input) => {
      const issue = await resolveIssue(client, input.issue);
      if (!issue.ok) return failure(issue.message);
      const answer = await client.graphql({ document: CREATE_COMMENT, variables: { input: { issueId: issue.data.id, body: input.body } }, what: `comment on ${input.issue}` }, CommentMutationSchema);
      if (!answer.ok) return failure(answer.message);
      const comment = answer.data.commentCreate.comment;
      if (!answer.data.commentCreate.success || comment === null) return failure(`Linear did not add the comment to ${input.issue}. Check the API key user's access and try again.`);
      return { content: `Commented on ${input.issue}: ${comment.url}` };
    },
  };
}
