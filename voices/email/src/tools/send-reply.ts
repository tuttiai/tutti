import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import type { EmailClient } from "../index.js";
import { guardClient } from "../utils/guard.js";
import { emailErrorMessage, describeSendResult } from "../utils/format.js";
import {
  MAX_REFERENCES,
  checkRecipientCount,
  mailboxSchema,
  singleLine,
} from "../utils/validate.js";

const parameters = z.object({
  to: z
    .union([mailboxSchema, z.array(mailboxSchema).min(1)])
    .describe("Recipient address(es). Typically the original sender's address."),
  subject: singleLine(
    z
      .string()
      .min(1)
      .max(998),
  )
    .describe(
      "Reply subject. Convention is 'Re: <original>'. The agent is responsible for the prefix — this tool does not auto-prepend.",
    ),
  text: z.string().min(1).max(200_000).describe("Plain-text body of the reply."),
  in_reply_to: singleLine(z.string().min(3).max(998))
    .describe(
      "RFC 5322 Message-ID of the message you're replying to (with surrounding angle brackets). Comes from `list_inbox` or from the inbox event payload.",
    ),
  references: z
    .array(singleLine(z.string().min(3).max(998)))
    .max(MAX_REFERENCES)
    .optional()
    .describe(
      "RFC 5322 References chain (oldest first). When omitted, the reply uses just `in_reply_to` — fine for the first reply in a thread; pass the full chain to keep multi-turn threads stitched together in mail clients.",
    ),
});

export function createSendReplyTool(client: EmailClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "send_reply",
    description:
      "Reply to an existing email thread. Sets the In-Reply-To and References headers so providers (Gmail, Outlook, …) thread the conversation. Use `send_email` for a fresh, unthreaded message.",
    parameters,
    destructive: true,
    execute: async (input) => {
      const blocked = guardClient(client);
      if (blocked) return blocked;
      if (client.kind !== "ready") return { content: "unreachable", is_error: true };
      const tooMany = checkRecipientCount([input.to]);
      if (tooMany) return { content: tooMany, is_error: true };
      try {
        const refsArr = input.references ?? [];
        // Append the parent if the agent didn't already include it —
        // mail clients expect the chain to end with the message we're
        // replying to.
        const references = refsArr.includes(input.in_reply_to)
          ? refsArr
          : [...refsArr, input.in_reply_to];
        const info = await client.wrapper.send({
          to: input.to,
          subject: input.subject,
          text: input.text,
          inReplyTo: input.in_reply_to,
          references,
        });
        return {
          content: describeSendResult(
            "reply",
            info,
            Array.isArray(input.to) ? input.to.join(", ") : input.to,
            ` (in-reply-to ${input.in_reply_to})`,
          ),
        };
      } catch (err) {
        return {
          content: emailErrorMessage(err, `reply to ${input.in_reply_to}`, client.secrets),
          is_error: true,
        };
      }
    },
  };
}
