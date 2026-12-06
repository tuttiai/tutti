import { z } from "zod";
import type { Tool, ToolResult } from "@tuttiai/types";
import type { TwitterClient } from "../client.js";
import { guardClient } from "../utils/guard.js";
import { tweetUrl, twErrorMessage } from "../utils/format.js";
import { MAX_RAW_TEXT_LENGTH, lengthProblem } from "../utils/length.js";

const parameters = z.object({
  tweets: z
    .array(z.string().min(1).max(MAX_RAW_TEXT_LENGTH))
    .min(2)
    .describe(
      "Ordered list of tweet bodies (each at most 280 as the platform counts it: URLs count as 23, emoji and CJK characters as 2). Min 2. Use post_tweet for single tweets.",
    ),
});

type ReadyClient = Extract<TwitterClient, { kind: "ready" }>;

/** First entry the platform would reject, as an error result, or null when all fit. */
function checkLengths(tweets: string[]): ToolResult | null {
  for (const [i, text] of tweets.entries()) {
    const problem = lengthProblem(text, `Tweet ${i + 1} of ${tweets.length}`);
    if (problem) return { content: `${problem} Nothing was posted.`, is_error: true };
  }
  return null;
}

/** Report a mid-thread failure with the IDs already posted, so the caller never reposts them. */
function partialFailure(client: ReadyClient, error: unknown, posted: string[], total: number): ToolResult {
  const reason = twErrorMessage(error, undefined, client.secrets);
  const done =
    posted.length === 0
      ? "Nothing was posted."
      : `Already posted (${posted.length}): ${posted.join(", ")}. Do not repost those; continue with post_tweet and reply_to ${posted[posted.length - 1]}.`;
  return {
    content: `Thread stopped at tweet ${posted.length + 1} of ${total}: ${reason}\n${done} The remaining tweets were not posted.`,
    is_error: true,
  };
}

export function createPostThreadTool(client: TwitterClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "post_thread",
    description:
      "Publish a chained thread of tweets, in order. Stops at the first failure and reports which tweets were already posted.",
    parameters,
    destructive: true,
    execute: async (input) => {
      const blocked = guardClient(client, { need_write: true });
      if (blocked) return blocked;
      if (client.kind !== "ready") return { content: "unreachable", is_error: true };
      const tooLong = checkLengths(input.tweets);
      if (tooLong) return tooLong;

      const posted: string[] = [];
      for (const text of input.tweets) {
        const previous = posted[posted.length - 1];
        try {
          const res = await client.api.v2.tweet(
            previous === undefined ? { text } : { text, reply: { in_reply_to_tweet_id: previous } },
          );
          posted.push(res.data.id);
        } catch (error) {
          return partialFailure(client, error, posted, input.tweets.length);
        }
      }
      const root = posted[0] ?? "";
      return {
        content: `Posted thread of ${posted.length} tweets. IDs: ${posted.join(", ")}\nRoot: ${tweetUrl(root)}`,
      };
    },
  };
}
