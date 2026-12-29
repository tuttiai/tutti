import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import type { SlackClient, SlackClientLike, SlackMessageLike } from "../client.js";
import { guardClient } from "../utils/guard.js";
import { channelIdSchema, tsSchema } from "../utils/schemas.js";
import { UNTRUSTED_NOTICE } from "../utils/render.js";
import { renderFiles } from "../utils/file-render.js";
import { authorLabel, formatTs, slackErrorMessage, truncate } from "../utils/format.js";

const parameters = z.object({
  channel: channelIdSchema.describe("Channel ID containing the thread"),
  ts: tsSchema.describe("Timestamp ID of the thread's parent message (its thread_ts)"),
});

/** Replies asked for per call. Slack's guidance is no more than 200. */
const PAGE_SIZE = 200;

/** The most pages one call reads: 1,000 messages, far past any support thread. */
const MAX_PAGES = 5;

/** Longest single message body in the output. */
const MAX_BODY = 2000;

/**
 * The text budget for the rendered messages. The runner cuts a long result from its end, which
 * would drop the newest replies, the ones a caller most needs, so this tool chooses what to drop
 * itself: it keeps the parent and the newest replies, and omits from the middle.
 */
const MAX_TOTAL = 7000;

/** What reading the thread found, oldest first, and whether the page cap stopped it. */
interface ThreadRead {
  readonly messages: readonly SlackMessageLike[];
  readonly capped: boolean;
}

/** Read every page of the thread, up to {@link MAX_PAGES}. Throws what the Slack client throws. */
async function readThread(c: SlackClientLike, channel: string, ts: string): Promise<ThreadRead> {
  const messages: SlackMessageLike[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await c.conversations.replies({ channel, ts, limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) });
    messages.push(...(res.messages ?? []));
    cursor = res.response_metadata?.next_cursor || undefined;
    if (!cursor) return { messages, capped: false };
  }
  return { messages, capped: true };
}

/** Render one message as a block: ts, author (with a bot badge), time, text and files. */
function renderEntry(msg: SlackMessageLike, parentTs: string): string {
  const role = msg.ts === parentTs ? "parent" : "reply";
  const head = `${msg.ts} · ${role} · @${authorLabel(msg)}${msg.bot_id ? " [bot]" : ""} · ${formatTs(msg.ts)}`;
  return `${head}\n${truncate(msg.text || "(no text content)", MAX_BODY)}${renderFiles(msg.files)}`;
}

/** The parent, then the replies oldest first, each once. Slack may repeat the parent on later pages. */
function orderThread(messages: readonly SlackMessageLike[], parentTs: string): { readonly parent: SlackMessageLike | undefined; readonly replies: readonly SlackMessageLike[] } {
  const byTs = new Map<string, SlackMessageLike>();
  for (const msg of messages) byTs.set(msg.ts, msg);
  const replies = [...byTs.values()].filter((m) => m.ts !== parentTs).sort((a, b) => (a.ts < b.ts ? -1 : 1));
  return { parent: byTs.get(parentTs), replies };
}

/** The newest blocks that fit in `budget`, oldest first, and how many older ones were left out. */
function newestThatFit(blocks: readonly string[], budget: number): { readonly kept: readonly string[]; readonly omitted: number } {
  const kept: string[] = [];
  let used = 0;
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks.at(index) ?? "";
    if (used + block.length > budget) break;
    kept.unshift(block);
    used += block.length;
  }
  return { kept, omitted: blocks.length - kept.length };
}

/** Build the tool's text from a thread read: the parent, then the newest replies that fit. */
function renderThread(input: { readonly channel: string; readonly ts: string }, read: ThreadRead): string {
  const { parent, replies } = orderThread(read.messages, input.ts);
  const count = `${replies.length} repl${replies.length === 1 ? "y" : "ies"}`;
  const header = `Thread ${input.ts} in ${input.channel}: ${parent ? "the parent and " : "(parent not returned) "}${count}, oldest first.`;
  const parentBlock = parent ? [renderEntry(parent, input.ts)] : [];
  const budget = MAX_TOTAL - (parentBlock[0]?.length ?? 0);
  const { kept, omitted } = newestThatFit(replies.map((m) => renderEntry(m, input.ts)), budget);
  const gap = omitted > 0 ? [`(${omitted} earlier repl${omitted === 1 ? "y" : "ies"} left out to fit.)`] : [];
  const cap = read.capped ? [`(The thread is longer than ${PAGE_SIZE * MAX_PAGES} messages; only the oldest were read.)`] : [];
  return [UNTRUSTED_NOTICE, header, ...parentBlock, ...gap, ...kept, ...cap].join("\n\n");
}

/**
 * `get_thread`: read a whole Slack thread, the parent and its replies, by channel and the
 * parent's ts. `conversations.history` never returns thread replies, so this is the only tool
 * that can read what was said in a thread.
 *
 * @param client - The voice's Slack client.
 * @returns The tool.
 */
export function createGetThreadTool(client: SlackClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "get_thread",
    description:
      "Read a Slack thread: the parent message and its replies, oldest first, by channel + the parent's ts. Bot posts carry a [bot] badge. A long thread keeps the parent and the newest replies.",
    parameters,
    execute: async (input) => {
      const blocked = guardClient(client);
      if (blocked) return blocked;
      if (client.kind !== "ready") return { content: "unreachable", is_error: true };
      try {
        const read = await readThread(await client.wrapper.getClient(), input.channel, input.ts);
        if (read.messages.length === 0) {
          return { content: `Thread ${input.ts} not found in ${input.channel}. Pass the parent message's ts.`, is_error: true };
        }
        return { content: renderThread(input, read) };
      } catch (error) {
        return { content: slackErrorMessage(error, `thread ${input.ts}`), is_error: true };
      }
    },
  };
}
