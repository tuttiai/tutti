import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import type { TwitterClient } from "../client.js";
import { guardClient } from "../utils/guard.js";
import { renderTweetList } from "../utils/render.js";
import { twErrorMessage } from "../utils/format.js";
import { cursorSchema, handleSchema } from "../utils/schemas.js";

const parameters = z.object({
  username: handleSchema
    .optional()
    .describe("Handle (without @) to fetch. Omit to fetch the authenticated user's own timeline."),
  max_results: z
    .number()
    .int()
    .min(5)
    .max(100)
    .default(20)
    .describe("How many tweets to return"),
  pagination_token: cursorSchema
    .optional()
    .describe("next_token from an earlier result, to fetch the following page"),
});

export function createGetTimelineTool(client: TwitterClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "get_timeline",
    description:
      "Fetch a user's recent tweets. Defaults to the authenticated user — requires OAuth 1.0a if username omitted.",
    parameters,
    execute: async (input) => {
      const needsOwn = input.username === undefined;
      const blocked = guardClient(client, { need_write: needsOwn });
      if (blocked) return blocked;
      if (client.kind !== "ready") return { content: "unreachable", is_error: true };

      try {
        let userId: string;
        let handle: string;

        if (input.username) {
          const handleStripped = input.username.replace(/^@/, "");
          const user = await client.api.v2.userByUsername(handleStripped);
          if (!user.data) {
            return { content: `User @${handleStripped} not found.`, is_error: true };
          }
          userId = user.data.id;
          handle = handleStripped;
        } else {
          const me = await client.api.v2.me();
          userId = me.data.id;
          handle = me.data.username;
        }

        const page = await client.api.v2.userTimeline(userId, {
          max_results: input.max_results,
          "tweet.fields": ["public_metrics", "author_id", "created_at"],
          ...(input.pagination_token ? { pagination_token: input.pagination_token } : {}),
        });
        const tweets = page.tweets ?? [];
        if (tweets.length === 0) {
          return { content: `@${handle} has no recent tweets visible.` };
        }
        const header = (n: number): string => `${n} recent tweet${n === 1 ? "" : "s"} from @${handle}:`;
        const content = renderTweetList(header, tweets, [], {
          max: input.max_results,
          next_token: page.meta?.next_token,
        });
        return { content };
      } catch (error) {
        return { content: twErrorMessage(error, undefined, client.secrets), is_error: true };
      }
    },
  };
}
