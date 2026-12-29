import { describe, expect, it } from "vitest";

import { KEY, dataset, fakeMetabase, run, voiceWith } from "./fake-metabase.js";

const STORE_ROWS = dataset(
  ["id", "name", "uber_direct_enabled", "contact_email", "phone", "address_id"],
  [
    [1241, "Harbour Street", true, "owner@example.com", "+31 6 1234", 77],
    [1242, "Mill Lane", false, null, 31612345, null],
  ],
);

describe("query", () => {
  it("sends one native query with the row cap as a constraint", async () => {
    const { fetch, calls } = fakeMetabase({ "POST /api/dataset": dataset(["n"], [[1]]) });
    await run(voiceWith(fetch, { max_rows: 50 }), "query", { database: 2, sql: "SELECT 1 AS n" });
    expect(calls.at(0)?.body).toEqual({
      database: 2,
      type: "native",
      native: { query: "SELECT 1 AS n", "template-tags": {} },
      constraints: { "max-results": 51, "max-results-bare-rows": 51 },
    });
  });

  it("masks personal columns, keeping NULL and true or false", async () => {
    const { fetch } = fakeMetabase({ "POST /api/dataset": STORE_ROWS });
    const result = await run(voiceWith(fetch), "query", { database: 2, sql: "SELECT * FROM stores" });
    expect(result.content).toBe(
      [
        "2 rows; values masked in contact_email, phone, address_id",
        "id | name | uber_direct_enabled | contact_email | phone | address_id",
        "1241 | Harbour Street | true | [masked] | [masked] | [masked]",
        "1242 | Mill Lane | false | NULL | [masked] | NULL",
      ].join("\n"),
    );
    expect(result.content).not.toContain("owner@example.com");
    expect(result.content).not.toContain("31612345");
  });

  it("masks by display name too, and masks nothing with an empty list", async () => {
    const renamed = { status: "completed", data: { cols: [{ name: "c1", display_name: "E-mail (Email)" }], rows: [["a@b.c"]] } };
    const { fetch } = fakeMetabase({ "POST /api/dataset": renamed });
    expect((await run(voiceWith(fetch), "query", { database: 2, sql: "SELECT 1" })).content).toContain("[masked]");
    expect((await run(voiceWith(fetch, { mask_columns: [] }), "query", { database: 2, sql: "SELECT 1" })).content).toContain("a@b.c");
  });

  it("shows at most the cap, says more rows exist, and lets a call ask for fewer but not more", async () => {
    const rows = Array.from({ length: 6 }, (_, i) => [i]);
    const { fetch, calls } = fakeMetabase({ "POST /api/dataset": dataset(["n"], rows) });
    const capped = await run(voiceWith(fetch, { max_rows: 5 }), "query", { database: 2, sql: "SELECT n FROM t", max_rows: 400 });
    expect(capped.content.split("\n").at(0)).toBe("5 rows (more rows exist; showing the first 5)");
    const fewer = await run(voiceWith(fetch, { max_rows: 5 }), "query", { database: 2, sql: "SELECT n FROM t", max_rows: 2 });
    expect(fewer.content.split("\n")).toHaveLength(4);
    expect(calls.at(1)?.body).toMatchObject({ constraints: { "max-results": 3 } });
  });

  it("cuts long cells and keeps a newline or pipe from breaking the table", async () => {
    const { fetch } = fakeMetabase({ "POST /api/dataset": dataset(["note"], [["a|b\nc" + "x".repeat(300)]]) });
    const result = await run(voiceWith(fetch), "query", { database: 2, sql: "SELECT note FROM t" });
    const cell = result.content.split("\n").at(2) ?? "";
    expect(cell.startsWith("a\\|b\\nc")).toBe(true);
    expect(cell).toHaveLength(200);
  });

  it("refuses a write before anything is sent", async () => {
    const { fetch, calls } = fakeMetabase({ "POST /api/dataset": dataset(["n"], [[1]]) });
    const result = await run(voiceWith(fetch), "query", { database: 2, sql: "WITH d AS (DELETE FROM stores RETURNING *) SELECT * FROM d" });
    expect(result).toMatchObject({ is_error: true });
    expect(result.content).toContain("refused before it reached Metabase");
    expect(calls).toHaveLength(0);
  });

  it("refuses a database outside the list before anything is sent", async () => {
    const { fetch, calls } = fakeMetabase({});
    const result = await run(voiceWith(fetch, { databases: [3] }), "query", { database: 2, sql: "SELECT 1" });
    expect(result.content).toContain("database 2 is refused");
    expect(calls).toHaveLength(0);
  });

  it("passes on why Metabase could not run it, without the key", async () => {
    const failed = { status: "failed", error: `ERROR: column "nope" does not exist (key ${KEY})`, error_type: "invalid-query", row_count: 0, data: { rows: [], cols: [] } };
    const { fetch } = fakeMetabase({ "POST /api/dataset": failed });
    const result = await run(voiceWith(fetch), "query", { database: 2, sql: "SELECT nope FROM t" });
    expect(result).toMatchObject({ is_error: true });
    expect(result.content).toContain('column "nope" does not exist');
    expect(result.content).not.toContain(KEY);
  });
});

describe("run_question", () => {
  const legacyNative = (sql: string): Record<string, unknown> => ({ id: 7, name: "Providers", database_id: 2, query_type: "native", dataset_query: { type: "native", database: 2, native: { query: sql } } });
  const mbql5Native = (sql: string): Record<string, unknown> => ({ id: 7, name: "Providers", database_id: 2, dataset_query: { "lib/type": "mbql/query", database: 2, stages: [{ "lib/type": "mbql.stage/native", native: sql }] } });
  const PARAMETERS = [{ id: "p-store", type: "number/=", slug: "store_id", name: "Store", target: ["variable", ["template-tag", "store_id"]] }];

  it("runs a question with its filter values bound by slug", async () => {
    const card = { ...legacyNative("SELECT * FROM providers WHERE store_id = {{store_id}}"), parameters: PARAMETERS };
    const { fetch, calls } = fakeMetabase({ "GET /api/card/7": card, "POST /api/card/7/query": dataset(["provider", "enabled"], [["uber_direct", true]]) });
    const result = await run(voiceWith(fetch), "run_question", { question: 7, parameters: { store_id: 1241 } });
    expect(calls.at(0)?.url.searchParams.get("legacy-mbql")).toBe("true");
    expect(calls.at(1)?.body).toEqual({ parameters: [{ id: "p-store", type: "number/=", target: ["variable", ["template-tag", "store_id"]], value: 1241 }] });
    expect(result.content).toBe("1 row\nprovider | enabled\nuber_direct | true");
  });

  it("runs a question built without SQL", async () => {
    const card = { id: 8, name: "Stores", database_id: 2, query_type: "query", dataset_query: { type: "query", query: { "source-table": 11 } } };
    const { fetch } = fakeMetabase({ "GET /api/card/8": card, "POST /api/card/8/query": dataset(["id"], [[1]]) });
    expect((await run(voiceWith(fetch), "run_question", { question: 8 })).is_error).toBeUndefined();
  });

  it.each([
    ["the legacy shape", legacyNative("WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d")],
    ["the MBQL 5 shape", mbql5Native("SELECT 1; DROP TABLE stores")],
  ])("refuses a SQL question that writes, read from %s, without running it", async (_label, card) => {
    const { fetch, calls } = fakeMetabase({ "GET /api/card/7": card });
    const result = await run(voiceWith(fetch), "run_question", { question: 7 });
    expect(result).toMatchObject({ is_error: true });
    expect(result.content).toContain("not one read-only statement");
    expect(calls).toHaveLength(1);
  });

  it("refuses a SQL question whose text it cannot find", async () => {
    const { fetch } = fakeMetabase({ "GET /api/card/7": { id: 7, name: "X", database_id: 2, query_type: "native", dataset_query: { stages: [] } } });
    expect((await run(voiceWith(fetch), "run_question", { question: 7 })).content).toContain("cannot read");
  });

  it("refuses an archived question, and one in a database outside the list", async () => {
    const { fetch } = fakeMetabase({ "GET /api/card/7": { ...legacyNative("SELECT 1"), archived: true }, "GET /api/card/9": { ...legacyNative("SELECT 1"), id: 9, database_id: 3 } });
    expect((await run(voiceWith(fetch), "run_question", { question: 7 })).content).toContain("archived");
    expect((await run(voiceWith(fetch, { databases: [2] }), "run_question", { question: 9 })).content).toContain("database 3 is refused");
  });

  it("names the parameters a question takes when given an unknown one", async () => {
    const { fetch } = fakeMetabase({ "GET /api/card/7": { ...legacyNative("SELECT 1"), parameters: PARAMETERS } });
    const result = await run(voiceWith(fetch), "run_question", { question: 7, parameters: { shop: 1 } });
    expect(result.content).toContain('no parameter "shop". It takes: store_id.');
  });

  it("masks personal columns in a question's rows too", async () => {
    const { fetch } = fakeMetabase({ "GET /api/card/7": legacyNative("SELECT * FROM stores"), "POST /api/card/7/query": STORE_ROWS });
    const result = await run(voiceWith(fetch), "run_question", { question: 7 });
    expect(result.content).not.toContain("owner@example.com");
  });
});
