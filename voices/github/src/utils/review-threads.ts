import { z } from "zod";
import type { Octokit } from "@octokit/rest";

/** Threads asked for in one GraphQL request. */
export const THREADS_PER_PAGE = 50;

/** Most pages read, so a pull request with a huge history cannot loop for long: 200 threads. */
export const MAX_THREAD_PAGES = 4;

/** Comments read per thread: the first one and up to 19 replies. A longer thread says how many were left out. */
export const COMMENTS_PER_THREAD = 20;

// `last`/`before` walks back from the newest thread, so when the cap cuts the list it is the
// oldest threads that go, as get_pull_request keeps the latest reviews. `fullDatabaseId` is the
// REST id the replies endpoint takes; the schema no longer offers `databaseId` on a review comment.
const QUERY = `query($owner: String!, $repo: String!, $pr: Int!, $last: Int!, $before: String, $comments: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $pr) {
      reviewThreads(last: $last, before: $before) {
        totalCount
        pageInfo { hasPreviousPage startCursor }
        nodes {
          id isResolved isOutdated path line originalLine
          comments(first: $comments) {
            totalCount
            nodes { fullDatabaseId body author { __typename login } originalCommit { oid } }
          }
        }
      }
    }
  }
}`;

const CommentSchema = z.object({
  fullDatabaseId: z.union([z.string(), z.number()]).nullable(),
  body: z.string(),
  author: z.object({ __typename: z.string(), login: z.string() }).nullable(),
  originalCommit: z.object({ oid: z.string() }).nullable(),
});

const ThreadSchema = z.object({
  id: z.string(),
  isResolved: z.boolean(),
  isOutdated: z.boolean(),
  path: z.string(),
  line: z.number().nullable(),
  originalLine: z.number().nullable(),
  comments: z.object({ totalCount: z.number(), nodes: z.array(CommentSchema.nullable()) }),
});

const ConnectionSchema = z.object({
  totalCount: z.number(),
  pageInfo: z.object({ hasPreviousPage: z.boolean(), startCursor: z.string().nullable() }),
  nodes: z.array(ThreadSchema.nullable()),
});

const PageSchema = z.object({
  repository: z.object({ pullRequest: z.object({ reviewThreads: ConnectionSchema }).nullable() }).nullable(),
});

type Connection = z.infer<typeof ConnectionSchema>;

/** One review comment as GraphQL returns it. */
export type ThreadComment = z.infer<typeof CommentSchema>;

/** One review thread as GraphQL returns it. */
export type ReviewThread = z.infer<typeof ThreadSchema>;

/** The threads read, oldest first, and how many the pull request holds in all. */
export interface ThreadList {
  threads: ReviewThread[];
  total: number;
}

/** The pull request whose threads are read. */
export interface PullRef {
  owner: string;
  repo: string;
  pr_number: number;
}

function isPresent<T>(value: T | null): value is T {
  return value !== null;
}

async function readPage(octokit: Octokit, pr: PullRef, before: string | null): Promise<Connection> {
  const raw = await octokit.graphql<unknown>(QUERY, {
    owner: pr.owner,
    repo: pr.repo,
    pr: pr.pr_number,
    last: THREADS_PER_PAGE,
    before,
    comments: COMMENTS_PER_THREAD,
  });
  const parsed = PageSchema.safeParse(raw);
  if (!parsed.success) throw new Error("GitHub returned review threads in a shape this tool does not read");
  const connection = parsed.data.repository?.pullRequest?.reviewThreads;
  if (connection === undefined) throw new Error(`Pull request #${pr.pr_number} was not found in ${pr.owner}/${pr.repo}`);
  return connection;
}

/**
 * Read a pull request's review threads, newest pages first, up to {@link MAX_THREAD_PAGES} pages.
 *
 * @param octokit - Authenticated Octokit client.
 * @param pr - The pull request.
 * @returns The threads read, in the order GitHub created them, and the pull request's total.
 * @throws When GitHub refuses the query or answers in a shape this reader does not know.
 */
export async function readReviewThreads(octokit: Octokit, pr: PullRef): Promise<ThreadList> {
  const threads: ReviewThread[] = [];
  let before: string | null = null;
  let total = 0;
  for (let page = 0; page < MAX_THREAD_PAGES; page++) {
    const connection = await readPage(octokit, pr, before);
    total = connection.totalCount;
    threads.unshift(...connection.nodes.filter(isPresent));
    if (!connection.pageInfo.hasPreviousPage || connection.pageInfo.startCursor === null) break;
    before = connection.pageInfo.startCursor;
  }
  return { threads, total };
}

/**
 * The comments of a thread that GraphQL returned, without the null entries it may hold.
 *
 * @param thread - A thread from {@link readReviewThreads}.
 * @returns Its comments, first comment first.
 */
export function commentsOf(thread: ReviewThread): ThreadComment[] {
  return thread.comments.nodes.filter(isPresent);
}
