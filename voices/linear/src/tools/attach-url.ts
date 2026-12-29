import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { LinearClient } from "../client.js";
import { CREATE_ATTACHMENT } from "../documents.js";
import { failure } from "../utils/format.js";
import { resolveIssue } from "../utils/resolve.js";
import { AttachmentMutationSchema } from "../utils/schemas.js";

const parameters = z
  .object({
    issue: z.string().min(1).max(100).describe("Issue identifier such as PAT-123, or its id."),
    url: z.string().url().max(2000).refine((u) => /^https?:\/\//i.test(u), "must be http or https").describe("The link to attach, such as a Slack permalink."),
    title: z.string().min(1).max(255).describe("Text shown for the link."),
  })
  .strict();

/**
 * `attach_url`: link a URL, such as a Slack thread, to an issue.
 *
 * @param client - The Linear client.
 * @returns The tool.
 */
export function createAttachUrlTool(client: LinearClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "attach_url",
    description: "Attach a link (for example the Slack permalink of the support thread) to a Linear issue under a title. Linking the same URL again updates the existing attachment.",
    parameters,
    destructive: true,
    execute: async (input) => {
      const issue = await resolveIssue(client, input.issue);
      if (!issue.ok) return failure(issue.message);
      const body = { issueId: issue.data.id, title: input.title, url: input.url };
      const answer = await client.graphql({ document: CREATE_ATTACHMENT, variables: { input: body }, what: `attachment on ${input.issue}` }, AttachmentMutationSchema);
      if (!answer.ok) return failure(answer.message);
      if (!answer.data.attachmentCreate.success) return failure(`Linear did not attach the link to ${input.issue}. Check the url and the API key user's access.`);
      return { content: `Attached "${input.title}" to ${input.issue}.` };
    },
  };
}
