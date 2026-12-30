import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { GcloudContext } from "../context.js";
import { failure, success } from "../utils/format.js";
import { DryRunAnswerSchema, QueryAnswerSchema } from "../utils/schemas.js";
import { renderTable } from "../utils/table.js";

const parameters = z
  .object({ sql: z.string().trim().min(1).max(8000).describe("One GoogleSQL SELECT over the linked log dataset. Filter on the timestamp column to keep the scan small.") })
  .strict();

/** The dry run's findings that matter, or the sentence for the first rule that fails. */
type DryRun = z.infer<typeof DryRunAnswerSchema>;

const NO_DATASET =
  "No BigQuery dataset is configured, so query_logs cannot run. Set dataset in the voice's options to the dataset linked to the log bucket, or use read_log_entries.";

/** The first rule the dry run breaks, as a sentence, or undefined when the query may run. */
function dryRunProblem(dry: DryRun, context: GcloudContext): string | undefined {
  const stats = dry.statistics?.query;
  const type = stats?.statementType;
  if (type !== "SELECT") {
    return `query_logs runs a single SELECT statement and BigQuery classifies this as ${type ?? "an unknown statement type"}. Send one SELECT, with no script, DDL or DML.`;
  }
  const foreign = (stats?.referencedTables ?? []).find((table) => table.projectId !== context.project || table.datasetId !== context.dataset);
  if (foreign !== undefined) {
    return `The query reads ${foreign.projectId ?? "?"}.${foreign.datasetId ?? "?"}, outside the configured dataset ${context.project}.${context.dataset ?? "?"}. Query only the linked log dataset.`;
  }
  const reported = stats?.totalBytesProcessed;
  const bytes = reported !== undefined && /^\d{1,16}$/.test(reported) ? Number(reported) : Number.NaN;
  if (Number.isNaN(bytes)) return "BigQuery did not give a usable byte count for the scan, so it was not run. Try again, and report it if it repeats.";
  if (bytes > context.maxBytesScanned) {
    return `The query would scan ${String(bytes)} bytes and this voice allows at most ${String(context.maxBytesScanned)}. A tighter timestamp window in the WHERE clause is the fix.`;
  }
  return undefined;
}

/** The request body of the real run. */
function runBody(sql: string, context: GcloudContext, dry: DryRun): Record<string, unknown> {
  const body: Record<string, unknown> = {
    query: sql,
    useLegacySql: false,
    defaultDataset: { projectId: context.project, datasetId: context.dataset },
    maximumBytesBilled: String(context.maxBytesScanned),
    timeoutMs: context.queryTimeoutMs,
    maxResults: context.maxRows,
  };
  const location = dry.jobReference?.location;
  if (location !== undefined) body["location"] = location;
  return body;
}

/** The dry run, then the checks; the sentence when it fails or the query is refused. */
async function dryRun(sql: string, context: GcloudContext): Promise<DryRun | string> {
  const defaultDataset = { projectId: context.project, datasetId: context.dataset };
  const body = { configuration: { dryRun: true, query: { query: sql, useLegacySql: false, defaultDataset } } };
  const request = { api: "bigquery", path: `/bigquery/v2/projects/${context.project}/jobs`, body, what: "the dry run of the query" } as const;
  const answer = await context.client.call(request, DryRunAnswerSchema);
  if (!answer.ok) return answer.message;
  return dryRunProblem(answer.data, context) ?? answer.data;
}

/**
 * `query_logs`: one GoogleSQL SELECT over the linked log dataset, dry-run first.
 *
 * @param context - The voice's client, project, dataset and caps.
 * @returns The tool.
 */
export function createQueryLogsTool(context: GcloudContext): Tool<z.infer<typeof parameters>> {
  return {
    name: "query_logs",
    description:
      "Run one GoogleSQL SELECT over the BigQuery dataset linked to the log bucket, for counts, groupings and aggregates that a filter cannot give. A dry run first refuses anything that is not a single SELECT, reads another dataset, or would scan more than the configured bytes. Filter on the timestamp column.",
    parameters,
    execute: async (input) => {
      if (context.dataset === undefined) return failure(NO_DATASET);
      const dry = await dryRun(input.sql, context);
      if (typeof dry === "string") return failure(dry);
      const request = { api: "bigquery", path: `/bigquery/v2/projects/${context.project}/queries`, body: runBody(input.sql, context, dry), what: "the query", timeout_ms: context.queryTimeoutMs + 10_000 } as const;
      const ran = await context.client.call(request, QueryAnswerSchema);
      if (!ran.ok) return failure(ran.message);
      if (!ran.data.jobComplete) {
        return failure(`The query ran past the ${String(context.queryTimeoutMs)} ms limit and was not finished. Narrow the timestamp window or simplify the query, then try again.`);
      }
      const table = renderTable({ columns: (ran.data.schema?.fields ?? []).map((field) => field.name), rows: (ran.data.rows ?? []).map((row) => row.f), maxRows: context.maxRows });
      const summary = `${String(table.shown)} of ${ran.data.totalRows ?? String(table.shown)} rows shown, ${ran.data.totalBytesProcessed ?? "?"} bytes scanned`;
      return success(table.lines, context.maxChars, summary);
    },
  };
}
