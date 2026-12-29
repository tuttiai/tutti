import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import type { TwitterClient } from "../client.js";
import { guardClient } from "../utils/guard.js";
import { renderTweetList } from "../utils/render.js";
import { twErrorMessage } from "../utils/format.js";
import { cursorSchema, tweetIdSchema } from "../utils/schemas.js";

const parameters = z.object({
  tweet_id: tweetIdSchema.describe("ID of the tweet whose replies you want"),
  max_results: z
    .number()
    .int()
    .min(10)
    .max(100)
    .default(20)
    .describe("How many replies to return (min 10 — Twitter API floor)"),
  next_token: cursorSchema
    .optional()
    .describe("next_token from an earlier result, to fetch the following page"),
});

export function createListRepliesTool(client: TwitterClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "list_replies",
    description: "List replies to a specific tweet (uses conversation_id search).",
    parameters,
    execute: async (input) => {
      const blocked = guardClient(client, { need_write: false });
      if (blocked) return blocked;
      if (client.kind !== "ready") return { content: "unreachable", is_error: true };

      try {
        const page = await client.api.v2.search(`conversation_id:${input.tweet_id}`, {
          max_results: input.max_results,
          "tweet.fields": ["public_metrics", "author_id", "created_at", "in_reply_to_user_id"],
          expansions: ["author_id"],
          "user.fields": ["username", "name"],
          ...(input.next_token ? { next_token: input.next_token } : {}),
        });

        const tweets = page.tweets ?? [];
        if (tweets.length === 0) {
          return { content: `No replies found for tweet ${input.tweet_id} (or older than 7 days).` };
        }

        const users = page.includes?.users ?? [];
        const header = (n: number): string => `${n} repl${n === 1 ? "y" : "ies"} to tweet ${input.tweet_id}:`;
        const content = renderTweetList(header, tweets, users, {
          max: input.max_results,
          next_token: page.meta?.next_token,
        });
        return { content };
      } catch (error) {
        return { content: twErrorMessage(error, `tweet ${input.tweet_id}`, client.secrets), is_error: true };
      }
    },
  };
}
