import { describe, expect, it } from "vitest";

import { fakeMetabase, run, voiceWith } from "./fake-metabase.js";

const DATABASES = [
  { id: 2, name: "Storefront", engine: "postgres" },
  { id: 3, name: "Marketplace", engine: "postgres" },
];

const TABLES = {
  id: 2,
  name: "Storefront",
  tables: [
    { id: 11, name: "stores", schema: "public", description: "One row per store", active: true, visibility_type: null },
    { id: 12, name: "audit", schema: "internal", active: true, visibility_type: null },
    { id: 13, name: "old_stores", schema: "public", active: false, visibility_type: null },
    { id: 14, name: "django_migrations", schema: "public", active: true, visibility_type: "technical" },
  ],
};

const METADATA = {
  id: 11,
  db_id: 2,
  name: "stores",
  schema: "public",
  description: "One row per store",
  fields: [
    { name: "id", database_type: "int8", base_type: "type/BigInteger", semantic_type: "type/PK" },
    { name: "brand_id", database_type: "int8", semantic_type: "type/FK", fk_target_field_id: 90, target: { name: "id", table_id: 20, table: { name: "brands", schema: "public" } } },
    { name: "zone_id", database_type: "int8", fk_target_field_id: 91 },
    { name: "uber_direct_enabled", database_type: "bool", description: "Uber Direct on | off" },
  ],
};

describe("list_databases", () => {
  it.each([
    ["the newer { data } shape", { data: DATABASES }],
    ["the older bare array", DATABASES],
  ])("lists every database the key sees, from %s", async (_label, answer) => {
    const { fetch } = fakeMetabase({ "GET /api/database": answer });
    const result = await run(voiceWith(fetch), "list_databases");
    expect(result.content).toBe("2 databases\nid | name | engine\n2 | Storefront | postgres\n3 | Marketplace | postgres");
  });

  it("shows only the databases the voice is limited to", async () => {
    const { fetch } = fakeMetabase({ "GET /api/database": { data: DATABASES } });
    const result = await run(voiceWith(fetch, { databases: [3] }), "list_databases");
    expect(result.content).toContain("Marketplace");
    expect(result.content).not.toContain("Storefront");
  });
});

describe("list_tables", () => {
  it("lists the visible tables in schema and name order", async () => {
    const { fetch, calls } = fakeMetabase({ "GET /api/database/2": TABLES });
    const result = await run(voiceWith(fetch), "list_tables", { database: 2 });
    expect(calls.at(0)?.url.searchParams.get("include")).toBe("tables");
    expect(result.content).toBe("2 tables in Storefront (database 2)\nid | schema | name | description\n12 | internal | audit | \n11 | public | stores | One row per store");
  });

  it("narrows to one schema", async () => {
    const { fetch } = fakeMetabase({ "GET /api/database/2": TABLES });
    const result = await run(voiceWith(fetch), "list_tables", { database: 2, schema: "public" });
    expect(result.content).toContain("1 table in");
    expect(result.content).not.toContain("audit");
  });

  it("refuses a database outside the list without calling Metabase", async () => {
    const { fetch, calls } = fakeMetabase({ "GET /api/database/2": TABLES });
    const result = await run(voiceWith(fetch, { databases: [3] }), "list_tables", { database: 2 });
    expect(result).toMatchObject({ is_error: true });
    expect(result.content).toContain("limited to Metabase database 3");
    expect(calls).toHaveLength(0);
  });
});

describe("describe_table", () => {
  it("describes columns, types, references and descriptions", async () => {
    const { fetch } = fakeMetabase({ "GET /api/table/11/query_metadata": METADATA });
    const result = await run(voiceWith(fetch), "describe_table", { table: 11 });
    expect(result.content).toBe(
      [
        "Table public.stores (id 11, database 2), 4 columns: One row per store",
        "column | type | semantic | references | description",
        "id | int8 | type/PK |  | ",
        "brand_id | int8 | type/FK | public.brands.id | ",
        "zone_id | int8 |  | field 91 | ",
        "uber_direct_enabled | bool |  |  | Uber Direct on \\| off",
      ].join("\n"),
    );
  });

  it("shows nothing of a table in a database outside the list", async () => {
    const { fetch } = fakeMetabase({ "GET /api/table/11/query_metadata": METADATA });
    const result = await run(voiceWith(fetch, { databases: [3] }), "describe_table", { table: 11 });
    expect(result).toMatchObject({ is_error: true });
    expect(result.content).not.toContain("uber_direct_enabled");
  });
});

describe("search", () => {
  const HITS = {
    data: [
      { model: "card", id: 7, name: "Delivery providers by store", database_id: 2, description: "Uber Direct and own delivery" },
      { model: "dataset", id: 8, name: "Stores model", database_id: 3 },
      { model: "table", id: 11, name: "stores", table_schema: "public", table_name: "stores", table_db_id: 2 },
      { model: "dashboard", id: 9, name: "Ops", database_id: 2 },
    ],
  };

  it("asks for questions, models, metrics and tables, and lists what it finds", async () => {
    const { fetch, calls } = fakeMetabase({ "GET /api/search": HITS });
    const result = await run(voiceWith(fetch), "search", { query: "uber direct" });
    expect(calls.at(0)?.url.searchParams.get("q")).toBe("uber direct");
    expect(calls.at(0)?.url.searchParams.getAll("models")).toEqual(["card", "dataset", "metric", "table"]);
    expect(result.content).toBe(
      [
        "3 matches",
        "kind | id | name | database | description",
        "question | 7 | Delivery providers by store | 2 | Uber Direct and own delivery",
        "model | 8 | Stores model | 3 | ",
        "table | 11 | public.stores | 2 | ",
      ].join("\n"),
    );
  });

  it("drops hits in databases outside the list", async () => {
    const { fetch } = fakeMetabase({ "GET /api/search": HITS });
    const result = await run(voiceWith(fetch, { databases: [2] }), "search", { query: "stores", kinds: ["dataset", "table"] });
    expect(result.content).not.toContain("Stores model");
    expect(result.content).toContain("public.stores");
  });
});
