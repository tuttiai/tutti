import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { GcloudContext } from "../context.js";
import { entryLine } from "../utils/entries.js";
import { balanceProblem, checkWindow, composeFilter } from "../utils/filter.js";
import { failure, success } from "../utils/format.js";
import { EntriesAnswerSchema } from "../utils/schemas.js";

/** The line that says a read stopped at one page. */
const MORE_EXIST = "More entries exist than were returned. Narrow the filter or the window, then read again.";

/** The shape of the tool's parameters. */
type Shape = {
  filter: z.ZodString;
  from: z.ZodString;
  to: z.ZodString;
  limit: z.ZodOptional<z.ZodNumber>;
  order: z.ZodOptional<z.ZodEnum<{ newest: "newest"; oldest: "oldest" }>>;
};

/** The tool's parameters, with `limit` bounded by the voice's `max_entries`. */
function parametersFor(maxEntries: number): z.ZodObject<Shape, z.core.$strict> {
  return z
    .object({
      filter: z.string().trim().min(1).max(2000).describe('A Cloud Logging filter, such as severity>=ERROR AND resource.type="cloud_run_revision". The time window is added for you.'),
      from: z.string().datetime({ offset: true }).describe("Start of the window, inclusive, ISO 8601 such as 2026-12-30T08:00:00Z."),
      to: z.string().datetime({ offset: true }).describe("End of the window, exclusive, ISO 8601."),
      limit: z.number().int().min(1).max(maxEntries).optional().describe(`How many entries to return, newest or oldest first. At most ${String(maxEntries)}.`),
      order: z.enum(["newest", "oldest"]).optional().describe("Which end of the window to read first. Defaults to newest."),
    })
    .strict();
}

/** What the tool was asked, checked. */
type Input = z.infer<ReturnType<typeof parametersFor>>;

/**
 * `read_log_entries`: one page of Cloud Logging entries in a time window.
 *
 * @param context - The voice's client, project, log view and caps.
 * @returns The tool.
 */
export function createReadLogEntriesTool(context: GcloudContext): Tool<Input> {
  return {
    name: "read_log_entries",
    description:
      "Read log entries from Google Cloud Logging in a time window, one page only. Takes a Cloud Logging filter, from and to (ISO 8601, at most the configured window), an optional limit and order. Returns one line per entry: time, severity, log id, resource, HTTP request and payload. Say so when more entries exist than were returned.",
    parameters: parametersFor(context.maxEntries),
    execute: async (input) => {
      const window = checkWindow(input, context.maxWindowHours);
      if (!window.ok) return failure(window.message);
      const problem = balanceProblem(input.filter);
      if (problem !== undefined) return failure(`The filter was refused because ${problem}, which could step outside the time window. Balance the parentheses and quotes, then try again.`);
      const body = {
        resourceNames: [`projects/${context.project}/${context.logView}`],
        filter: composeFilter(input.filter, window.data),
        orderBy: input.order === "oldest" ? "timestamp asc" : "timestamp desc",
        pageSize: input.limit ?? context.maxEntries,
      };
      const answer = await context.client.call({ api: "logging", path: "/v2/entries:list", body, what: "the log entries" }, EntriesAnswerSchema);
      if (!answer.ok) return failure(answer.message);
      const entries = answer.data.entries ?? [];
      const head = `${String(entries.length)} entries, ${input.order === "oldest" ? "oldest" : "newest"} first, from ${window.data.from} to ${window.data.to}`;
      return success([head, ...entries.map(entryLine)], context.maxChars, answer.data.nextPageToken === undefined ? "" : MORE_EXIST);
    },
  };
}
