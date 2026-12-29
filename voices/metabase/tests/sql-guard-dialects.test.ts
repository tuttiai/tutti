import { describe, expect, it } from "vitest";

import { checkReadOnly } from "../src/index.js";

/** The reason a text is refused, or "ok". */
function verdict(sql: string): string {
  const result = checkReadOnly(sql);
  return result.ok ? "ok" : result.reason;
}

// Each case is text one database reads differently from another, or from the guard's lexer,
// so that a statement or a function could sit where the guard sees a comment or a string.
describe("checkReadOnly refuses text a database could read differently", () => {
  it.each([
    ["a backslash that MySQL reads as escaping the quote", "SELECT 'x\\' , ' ; DELETE FROM t; -- '", "backslash"],
    ["a backslash in an E string", "SELECT E'\\x41'", "backslash"],
    ["dollar quoting hiding a quote", "SELECT $$ ' $$; DELETE FROM t; -- '", "$"],
    ["a $1 parameter", "SELECT * FROM t WHERE id = $1", "$"],
    ["-- with no space after it", "SELECT 1 --x\nFROM t", "space"],
    ["a MySQL executable comment", "SELECT 1 /*! ; DELETE FROM t */", "executable"],
    ["a MariaDB executable comment", "SELECT 1 /*M! ; DELETE FROM t */", "executable"],
    ["an unclosed comment", "SELECT 1 /* open", "never closed"],
    ["an unclosed string", "SELECT 'open", "never closed"],
    ["an unclosed quoted name", 'SELECT "open', "never closed"],
    ["a quoted ] inside brackets", "SELECT [x'] ; DELETE t; --']", "]"],
  ])("%s", (_label, sql, word) => {
    expect(verdict(sql)).toContain(word);
  });

  it.each([
    ["a nested comment opening a quote that hides a statement", "SELECT 1 /* /* */ ' */ DROP TABLE x; SELECT 1 /* ' */", "nest"],
    ["a nested comment hiding pg_sleep", "SELECT 1 /* /* */ ' */ , pg_sleep(10) /* ' */", "nest"],
    ["a # comment hiding INTO OUTFILE", "SELECT 1 # '\n INTO OUTFILE '/tmp/x' -- '", "#"],
    ["a # comment hiding sleep", "SELECT 1 # '\n , sleep(10) -- '", "#"],
    ["a // comment hiding a function", "SELECT 1 // '\n , SYSTEM_WAIT(10) -- '", "//"],
    ["a ]] escape inside brackets", "SELECT 1 AS [a]]'b]; DROP TABLE x --'", "]]"],
    ["a Unicode escape spelling nextval", 'SELECT U&"nextv!0061l" UESCAPE \'!\' (\'s\')', "Unicode"],
    ["a Unicode escape spelling pg_sleep", 'SELECT U&"pg!005fsleep" UESCAPE \'!\' (10)', "Unicode"],
    ["a Unicode string", "SELECT U&'d!0061t!+000061' UESCAPE '!'", "Unicode"],
    ["-- before a no-break space", "SELECT 1 --\u00a0, sleep(10)", "space"],
    ["a lone carriage return in a comment", "SELECT 1 -- '\r , pg_sleep(1) -- '", "carriage return"],
    ["an optimiser hint", "SELECT /*+ SET_VAR(sort_buffer_size = 1) */ 1", "hint"],
    ["Oracle q-quoting", "SELECT q'[ ' ]' , x , ' ]' FROM dual -- '", "q'"],
    ["a variable assignment", "SELECT @a := 1", ":="],
    ["a JDBC escape", "SELECT {fn now()}", "{"],
    ["a Metabase snippet", "SELECT 1 {{snippet: x}}", "{{"],
    ["a Metabase card reference", "SELECT * FROM {{#123}}", "{{"],
    ["a tag inside a string", "SELECT '{{x}}'", "{{"],
    ["an optional clause", "SELECT * FROM t [[ WHERE x = 1 ]]", "[["],
    ["a block comment inside a bracketed name", "SELECT 1 AS [a/*]; DROP TABLE x; SELECT 1 AS [*/]", "inside [ ]"],
    ["a block comment inside a bracketed name hiding a function", "SELECT 1 AS [a/*], pg_sleep(1), 2 AS [*/]", "inside [ ]"],
    ["a line comment inside a bracketed name", "SELECT 1 AS [a-- ], pg_sleep(1) AS [b]", "inside [ ]"],
    ["a BigQuery triple-quoted string", "SELECT ''' ' , pg_sleep(1) , ' '''", "triple"],
  ])("%s", (_label, sql, word) => {
    expect(verdict(sql)).toContain(word);
  });
});
