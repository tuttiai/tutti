import { z } from "zod";
import type { Octokit } from "@octokit/rest";
import type { Tool } from "@tuttiai/types";
import { ghErrorMessage } from "../utils/format.js";

const parameters = z.object({
  owner: z.string().describe("Repo owner or org"),
  repo: z.string().describe("Repository name"),
  state: z.enum(["open", "closed", "all"]).default("open").describe("Issue state filter"),
  labels: z.array(z.string()).optional().describe("Filter by labels"),
  limit: z.number().int().min(1).max(100).default(20).describe("Max results"),
});

type Input = z.infer<typeof parameters>;

/** Most pages read to find `limit` issues among the pull requests the endpoint mixes in. */
const MAX_PAGES = 5;

interface IssuePage {
  sawAny: boolean;
  more: boolean;
  issues: Awaited<ReturnType<Octokit["issues"]["listForRepo"]>>["data"];
}

// GitHub's issues endpoint mixes pull requests in, so one page can hold fewer than `limit`
// issues even when many more exist. Read on, page by page, until `limit` issues are found.
async function fetchIssues(octokit: Octokit, input: Input): Promise<IssuePage> {
  const perPage = Math.min(Math.max(input.limit * 3, 50), 100);
  const issues: IssuePage["issues"] = [];
  let sawAny = false;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data } = await octokit.issues.listForRepo({
      owner: input.owner,
      repo: input.repo,
      state: input.state,
      labels: input.labels?.join(","),
      per_page: perPage,
      page,
    });
    if (data.length > 0) sawAny = true;
    issues.push(...data.filter((i) => !i.pull_request));
    if (issues.length > input.limit) return { sawAny, more: true, issues: issues.slice(0, input.limit) };
    if (data.length < perPage) return { sawAny, more: false, issues };
  }
  return { sawAny, more: issues.length >= input.limit, issues: issues.slice(0, input.limit) };
}

export function createListIssuesTool(octokit: Octokit): Tool<z.infer<typeof parameters>> {
  return {
    name: "list_issues",
    description: "List issues in a GitHub repository",
    parameters,
    execute: async (input) => {
      try {
        const first = await fetchIssues(octokit, input);

        if (first.sawAny === false) {
          return {
            content: `No ${input.state} issues found in ${input.owner}/${input.repo}. The repository may have no issues, or if unauthenticated, you may be rate-limited (check GITHUB_TOKEN).`,
          };
        }

        const issues = first.issues;

        if (issues.length === 0) {
          return {
            content: `No ${input.state} issues found (the results contained only pull requests). Try using list_pull_requests instead.`,
          };
        }

        const blocks = issues.map((i) => {
          const labels = i.labels
            .map((l) => (typeof l === "string" ? l : l.name))
            .filter(Boolean)
            .join(", ");
          const labelStr = labels ? ` | Labels: ${labels}` : "";
          return `#${i.number} — ${i.title}\nState: ${i.state}${labelStr}\nURL: ${i.html_url}`;
        });

        const header = `${input.owner}/${input.repo} — ${issues.length} ${input.state} issue${issues.length === 1 ? "" : "s"}:`;
        const more = first.more ? `\n\n[Showing the first ${issues.length}; more issues exist. Raise limit (max 100) to see more.]` : "";
        return { content: `${header}\n\n${blocks.join("\n\n")}${more}` };
      } catch (error) {
        return { content: ghErrorMessage(error, input.owner + "/" + input.repo), is_error: true };
      }
    },
  };
}
