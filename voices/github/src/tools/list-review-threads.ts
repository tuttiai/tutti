import { z } from "zod";
import type { Octokit } from "@octokit/rest";
import { SecretsManager } from "@tuttiai/core";
import type { Tool } from "@tuttiai/types";
import { ghErrorMessage, graphqlErrorTypes, trimText } from "../utils/format.js";
import {
  commentsOf,
  readReviewThreads,
  type ReviewThread,
  type ThreadComment,
  type ThreadList,
} from "../utils/review-threads.js";

const parameters = z.object({
  owner: z.string().describe("Repo owner or org"),
  repo: z.string().describe("Repository name"),
  pr_number: z.number().int().describe("Pull request number"),
  author: z
    .string()
    .min(1)
    .optional()
    .describe("Only threads started by this login (the author of the first comment). Case and a [bot] suffix are ignored."),
  include_resolved: z
    .boolean()
    .default(true)
    .describe("Include resolved threads. Default true; false lists only the unresolved ones."),
});

type Input = z.infer<typeof parameters>;

/** Longest first comment shown, in characters. */
const FIRST_COMMENT_CHARS = 400;

/** Longest reply shown, in characters. */
const REPLY_CHARS = 300;

// GraphQL names a GitHub App by its bare login, while REST, and so get_pull_request, adds
// "[bot]". Without folding both, an author copied from one tool never matches the other.
function loginKey(login: string): string {
  return login.toLowerCase().replace(/\[bot\]$/, "");
}

function authorName(comment: ThreadComment): string {
  if (comment.author === null) return "unknown";
  return comment.author.__typename === "Bot" ? `${comment.author.login}[bot]` : comment.author.login;
}

function keeps(input: Input, thread: ReviewThread): boolean {
  if (!input.include_resolved && thread.isResolved) return false;
  if (input.author === undefined) return true;
  const first = commentsOf(thread)[0];
  return first !== undefined && first.author !== null && loginKey(first.author.login) === loginKey(input.author);
}

function yesNo(flag: boolean): string {
  return flag ? "yes" : "no";
}

// Continuation lines of a markdown body are indented under the thread they belong to.
function indented(text: string): string {
  return text.replace(/\n/g, "\n     ");
}

function location(thread: ReviewThread, first: ThreadComment | undefined): string {
  const now = thread.line === null ? "no current line" : `line ${String(thread.line)}`;
  const then = thread.originalLine === null ? "" : `, original line ${String(thread.originalLine)}`;
  const sha = first?.originalCommit?.oid;
  return `${thread.path} (${now}${then}${sha === undefined ? "" : `, original commit ${sha.slice(0, 7)}`})`;
}

function formatThread(thread: ReviewThread, index: number): string[] {
  const comments = commentsOf(thread);
  const [first, ...replies] = comments;
  const id = first?.fullDatabaseId ?? "unknown";
  const lines = [
    `${String(index)}. ${location(thread, first)}`,
    `   thread_id: ${thread.id} · comment_id: ${String(id)} · resolved: ${yesNo(thread.isResolved)} · outdated: ${yesNo(thread.isOutdated)}`,
  ];
  if (first !== undefined) lines.push(`   ${authorName(first)}: ${indented(trimText(first.body, FIRST_COMMENT_CHARS))}`);
  for (const reply of replies) lines.push(`   ↳ ${authorName(reply)}: ${indented(trimText(reply.body, REPLY_CHARS))}`);
  const unread = thread.comments.totalCount - comments.length;
  if (unread > 0) lines.push(`   ↳ ${String(unread)} more ${unread === 1 ? "reply" : "replies"} not shown`);
  return lines;
}

function header(input: Input, shown: number, list: ThreadList): string[] {
  const where = `pull request #${String(input.pr_number)} in ${input.owner}/${input.repo}`;
  const lines = [`Review threads on ${where}: ${String(shown)} shown, ${String(list.total)} on the pull request.`];
  const filters = [
    ...(input.author === undefined ? [] : [`started by ${input.author}`]),
    ...(input.include_resolved ? [] : ["unresolved only"]),
  ];
  if (filters.length > 0) lines.push(`Filtered to threads ${filters.join(", ")}.`);
  const unread = list.total - list.threads.length;
  if (unread > 0) {
    lines.push(`List cut: read the newest ${String(list.threads.length)} of ${String(list.total)} threads; the ${String(unread)} oldest were not read.`);
  }
  return lines;
}

function describeFailure(error: unknown, input: Input): string {
  const where = `${input.owner}/${input.repo}`;
  if (!graphqlErrorTypes(error).includes("NOT_FOUND")) return ghErrorMessage(error, where);
  return SecretsManager.redact(
    `[NOT_FOUND] Pull request #${String(input.pr_number)} was not found in ${where}.\n` +
      `Check the owner, repo and number; a private repository the token cannot see also reads as not found.`,
  );
}

/**
 * Build the `list_review_threads` tool.
 *
 * Lists a pull request's review threads, the conversations on lines of its
 * diff, so a reviewer can follow up on its own earlier review instead of
 * raising the same point again. Each thread gives its `thread_id` for
 * `resolve_review_thread`, its first comment's `comment_id` for
 * `reply_to_review_comment`, where it sits, the commit it was written on,
 * whether it is resolved or outdated, and its comments, trimmed. Reads the
 * newest 200 threads at most and says when it read fewer than the pull
 * request holds. Uses the GraphQL API, because REST has no notion of a thread
 * or of resolving one. Read-only.
 *
 * @param octokit - Authenticated Octokit client.
 * @returns The tool, ready to add to a voice's `tools` array.
 */
export function createListReviewThreadsTool(octokit: Octokit): Tool<Input> {
  return {
    name: "list_review_threads",
    description:
      "List the review threads on a pull request's diff: where each sits, whether it is resolved or outdated, its first " +
      "comment and replies. Each gives a thread_id for resolve_review_thread and a comment_id for reply_to_review_comment.",
    parameters,
    execute: async (input) => {
      try {
        const list = await readReviewThreads(octokit, input);
        const kept = list.threads.filter((t) => keeps(input, t));
        const body = kept.length === 0 ? ["", "No threads to show."] : kept.flatMap((t, i) => ["", ...formatThread(t, i + 1)]);
        return { content: [...header(input, kept.length, list), ...body].join("\n") };
      } catch (error) {
        return { content: describeFailure(error, input), is_error: true };
      }
    },
  };
}
