import { describe, expect, it } from "vitest";

import { DATASET, dryRun, fakeGoogle, json, JOBS_URL, PROJECT, queryAnswer, QUERIES_URL, run, voiceWith } from "./fake-gcloud.js";

const QUERY = "query_logs";
const SQL = "SELECT severity, COUNT(*) AS n FROM `_AllLogs` GROUP BY severity";

function routes(dry: Record<string, unknown>, answer: unknown = queryAnswer(["severity", "n"], [["ERROR", "3"]])) {
  return fakeGoogle({ [JOBS_URL]: dry, [QUERIES_URL]: answer });
}

describe("query_logs", () => {
  it("dry-runs, then runs with the guards and the dry run's location", async () => {
    const fake = routes(dryRun({ tables: [{ projectId: PROJECT, datasetId: DATASET }], location: "EU" }));
    const answer = await run(voiceWith(fake.fetch, { max_rows: 50, query_timeout_ms: 20_000 }), QUERY, { sql: SQL });
    expect(answer.is_error).toBeUndefined();
    const dryCall = fake.calls.find((call) => call.url === JOBS_URL);
    expect(dryCall?.body).toEqual({ configuration: { dryRun: true, query: { query: SQL, useLegacySql: false, defaultDataset: { projectId: PROJECT, datasetId: DATASET } } } });
    const runCall = fake.calls.find((call) => call.url === QUERIES_URL);
    expect(runCall?.body).toEqual({
      query: SQL,
      useLegacySql: false,
      defaultDataset: { projectId: PROJECT, datasetId: DATASET },
      maximumBytesBilled: "21474836480",
      timeoutMs: 20_000,
      maxResults: 50,
      location: "EU",
    });
  });

  it("answers with a table, a closing line, and the untrusted notice", async () => {
    const answer = await run(voiceWith(routes(dryRun()).fetch), QUERY, { sql: SQL });
    expect(answer.content).toContain("Untrusted");
    expect(answer.content).toContain("severity | n\nERROR | 3");
    expect(answer.content).toContain("1 of 1 rows shown, 2048 bytes scanned");
  });

  it("stringifies nested values, shows nulls, caps rows and characters", async () => {
    const rows = Array.from({ length: 30 }, (_, i) => [{ a: i }, null, "z".repeat(50)]);
    const fake = routes(dryRun(), queryAnswer(["j", "n", "s"], rows, { totalRows: "9000" }));
    const answer = await run(voiceWith(fake.fetch, { max_rows: 3 }), QUERY, { sql: SQL });
    expect(answer.content).toContain('{"a":0} | null | zzz');
    expect(answer.content).toContain("3 of 9000 rows shown");
    const small = await run(voiceWith(routes(dryRun(), queryAnswer(["s"], rows)).fetch, { max_chars: 500 }), QUERY, { sql: SQL });
    expect(small.content.length).toBeLessThanOrEqual(500);
    expect(small.content).toContain("truncated");
  });

  it.each([
    ["a script", dryRun({ type: "SCRIPT" }), "SCRIPT"],
    ["an insert", dryRun({ type: "INSERT" }), "INSERT"],
    ["a missing statement type", { statistics: { query: { totalBytesProcessed: "1" } } }, "unknown statement type"],
    ["another dataset", dryRun({ tables: [{ projectId: PROJECT, datasetId: "other" }] }), "outside the configured dataset"],
    ["another project", dryRun({ tables: [{ projectId: "someone-else-1", datasetId: DATASET }] }), "outside the configured dataset"],
    ["too many bytes", dryRun({ bytes: "21474836481" }), "tighter timestamp window"],
    ["no byte count", dryRun({ bytes: undefined }), "usable byte count"],
    ["an empty byte count", dryRun({ bytes: "" }), "usable byte count"],
    ["a negative byte count", dryRun({ bytes: "-5" }), "usable byte count"],
    ["a non-numeric byte count", dryRun({ bytes: "12abc" }), "usable byte count"],
  ])("refuses %s after the dry run, without running it", async (_label, dry, words) => {
    const fake = routes(dry);
    const answer = await run(voiceWith(fake.fetch), QUERY, { sql: SQL });
    expect(answer.is_error).toBe(true);
    expect(answer.content).toContain(words);
    expect(fake.calls.some((call) => call.url === QUERIES_URL)).toBe(false);
  });

  it("names both byte figures when the scan is too big", async () => {
    const answer = await run(voiceWith(routes(dryRun({ bytes: "5000" })).fetch, { max_bytes_scanned: 1000 }), QUERY, { sql: SQL });
    expect(answer.content).toContain("5000");
    expect(answer.content).toContain("1000");
  });

  it("allows a query that references no tables: linked-dataset views report none, and the read-only credential is the boundary", async () => {
    const answer = await run(voiceWith(routes(dryRun({ tables: [] })).fetch), QUERY, { sql: SQL });
    expect(answer.is_error).toBeUndefined();
  });

  it("says the query ran past the time limit when the job is not complete", async () => {
    const fake = routes(dryRun(), { jobComplete: false });
    const answer = await run(voiceWith(fake.fetch, { query_timeout_ms: 5000 }), QUERY, { sql: SQL });
    expect(answer.is_error).toBe(true);
    expect(answer.content).toContain("5000 ms");
  });

  it("explains that no dataset is configured, without calling Google", async () => {
    const fake = fakeGoogle();
    const answer = await run(voiceWith(fake.fetch, { dataset: undefined }), QUERY, { sql: SQL });
    expect(answer.is_error).toBe(true);
    expect(answer.content).toContain("No BigQuery dataset is configured");
    expect(fake.calls).toHaveLength(0);
  });

  it("passes on BigQuery's own refusal of a linked dataset write, and maps a 403 to the roles", async () => {
    const linked = fakeGoogle({ [JOBS_URL]: () => json(400, { error: { message: "Linked datasets are read-only." } }) });
    expect((await run(voiceWith(linked.fetch), QUERY, { sql: "CREATE TABLE x (a INT64)" })).content).toContain("Linked datasets are read-only.");
    const denied = fakeGoogle({ [JOBS_URL]: () => json(403, { error: { message: "Access Denied" } }) });
    const answer = await run(voiceWith(denied.fetch), QUERY, { sql: SQL });
    expect(answer.content).toContain("BigQuery Job User");
    expect(answer.content).toContain("BigQuery Data Viewer");
  });
});
