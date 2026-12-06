import { z } from "zod";
import type { Octokit } from "@octokit/rest";
import type { Tool } from "@tuttiai/types";
import { formatNumber, truncate, ghErrorMessage, httpStatus } from "../utils/format.js";

const parameters = z.object({
  owner: z.string().describe("Username or org name"),
  type: z.enum(["all", "public", "private"]).default("public").describe("Repo type filter"),
  limit: z.number().int().min(1).max(100).default(20).describe("Max results"),
});

export function createListRepositoriesTool(octokit: Octokit): Tool<z.infer<typeof parameters>> {
  return {
    name: "list_repositories",
    description: "List repositories for a user or organization",
    parameters,
    execute: async (input) => {
      try {
        // Try as org first, fall back to user
        let repos;
        let viaUser = false;
        try {
          const { data } = await octokit.repos.listForOrg({
            org: input.owner,
            type: input.type === "private" ? "private" : input.type === "all" ? "all" : "public",
            per_page: input.limit,
            sort: "updated",
          });
          repos = data;
        } catch (error) {
          // Only "not an organisation" means try a user. A rate limit, a bad token or a GitHub
          // outage would fail the same way again, and retrying hides the real reason.
          const status = httpStatus(error);
          if (status !== undefined && status !== 404) throw error;
          viaUser = true;
          const { data } = await octokit.repos.listForUser({
            username: input.owner,
            type: input.type === "private" ? "owner" : input.type === "all" ? "all" : "owner",
            per_page: input.limit ?? 20,
            sort: "updated",
          });
          repos = data;
        }

        if (repos.length === 0) {
          return { content: `No ${input.type} repositories found for ${input.owner}` };
        }

        const lines = repos.map((r) => {
          const desc = r.description ? `  ${truncate(r.description, 50)}` : "";
          const lang = r.language ?? "";
          const stars = formatNumber(r.stargazers_count ?? 0);
          return `  ${r.name}  ★${stars}  ${lang}${desc}`;
        });

        const notes = [
          viaUser && input.type === "private"
            ? "[GitHub lists only public repositories for a user account, so these are public, not private.]"
            : "",
          repos.length === input.limit ? `[Showing ${repos.length}, most recently updated first; more may exist. Raise limit (max 100) to see more.]` : "",
        ].filter((n) => n !== "");
        return {
          content: [`${input.owner}: repositories:`, ...lines, ...notes].join("\n"),
        };
      } catch (error) {
        return { content: ghErrorMessage(error, input.owner), is_error: true };
      }
    },
  };
}
