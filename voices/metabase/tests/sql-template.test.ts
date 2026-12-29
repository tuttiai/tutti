import { describe, expect, it } from "vitest";

import { checkTemplatedSql } from "../src/utils/sql-template.js";

/** The reason a saved question's SQL is refused, or "ok". */
function verdict(sql: string): string {
  const result = checkTemplatedSql(sql);
  return result.ok ? "ok" : result.reason;
}

describe("checkTemplatedSql", () => {
  it.each([
    ["no template syntax", "SELECT id FROM stores"],
    ["a variable", "SELECT * FROM providers WHERE store_id = {{store_id}}"],
    ["a variable with spaces", "SELECT * FROM providers WHERE store_id = {{ store_id }}"],
    ["a field filter", "SELECT * FROM stores WHERE {{store}}"],
    ["an optional clause", "SELECT * FROM stores WHERE TRUE [[ AND id = {{store_id}} ]]"],
    ["two optional clauses", "SELECT * FROM t WHERE TRUE [[AND a = {{a}}]] [[AND b = {{b}}]]"],
    ["a variable inside a string", "SELECT * FROM t WHERE name LIKE '%' || {{name}} || '%'"],
    ["a variable after a spaced minus", "SELECT 5 - {{n}} FROM t"],
    ["eight optional clauses", `SELECT 1 WHERE TRUE ${"[[ AND x = {{x}} ]] ".repeat(8)}`],
  ])("accepts %s", (_label, sql) => {
    expect(verdict(sql)).toBe("ok");
  });

  it.each([
    ["a snippet", "SELECT * FROM t WHERE {{snippet: live stores}}", "snippet"],
    ["a question reference", "SELECT * FROM {{#123-live-stores}}", "#123"],
    ["a write inside an optional clause", "SELECT * FROM t [[ ; DELETE FROM t ]]", "more than one statement"],
    ["a write outside the template", "WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d WHERE {{x}}", "DELETE"],
    ["a quote opened in one clause and closed in another", "SELECT * FROM t [[ ' ]] , pg_sleep(1) [[ ' ]]", "pg_sleep"],
    ["a comment opened in a clause", "SELECT * FROM t [[ /* ]] , pg_sleep(1) [[ */ ]]", "pg_sleep"],
    ["a -- clause that hides a later clause only when kept", "SELECT 1 [[ -- {{a}} ]] [[ , pg_sleep({{c}}) ]]", "pg_sleep"],
    ["a comment joined across a dropped middle clause", "SELECT 1 [[x -]][[y]][[- z]] ' \n , pg_sleep(1) -- '", "pg_sleep"],
    ["a keyword joined across a dropped middle clause", "WITH d AS ([[DEL]][[x]][[ETE]] FROM t RETURNING *) SELECT * FROM d", "DELETE"],
    ["a lock that appears once a clause is dropped", "SELECT * FROM t FOR [[ x ]] SHARE", "locking clause"],
    ["a variable straight after a minus", "SELECT 5-{{n}} FROM t", "negative number"],
    ["many unclosed optional clauses", `SELECT 1 ${"[[ x ".repeat(5000)}`, "more than 8"],
    ["too many optional clauses", `SELECT 1 ${"[[ AND x = {{x}} ]] ".repeat(9)}`, "more than 8"],
    ["a stray brace", "SELECT * FROM t WHERE {{x}", "{"],
  ])("refuses %s", (_label, sql, word) => {
    expect(verdict(sql)).toContain(word);
  });
});
