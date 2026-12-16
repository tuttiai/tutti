import { describe, expect, it } from "vitest";

import { checkReadOnly } from "../src/index.js";
import { lexSql } from "../src/utils/sql-lexer.js";

/** The reason a text is refused, or "ok". */
function verdict(sql: string): string {
  const result = checkReadOnly(sql);
  return result.ok ? "ok" : result.reason;
}

describe("checkReadOnly", () => {
  describe("accepts one read-only statement", () => {
    it.each([
      ["a plain select", "SELECT id, name FROM stores WHERE id = 4"],
      ["lowercase", "select s.id from stores s where s.name ilike '%perfect%'"],
      ["one trailing semicolon", "SELECT 1;"],
      ["empty statements after it", "SELECT 1;; ;"],
      ["a CTE", "WITH live AS (SELECT id FROM stores WHERE active) SELECT * FROM live"],
      ["a recursive CTE", "WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t WHERE n < 5) SELECT * FROM t"],
      ["a leading comment", "/* who: support */ SELECT 1"],
      ["write words inside a line comment", "SELECT 1 -- ; DELETE FROM stores"],
      ["write words inside a block comment", "SELECT 1 /* ; DROP TABLE stores */"],
      ["write words inside a string", "SELECT 'DELETE FROM x; DROP TABLE y' AS note"],
      ["a doubled quote inside a string", "SELECT 'it''s' AS word"],
      ["a quoted name that is a keyword", 'SELECT "update", "comment" FROM audit'],
      ["a jsonb subscript", "SELECT config['uber'] FROM stores"],
      ["a non-ASCII name", "SELECT naïve FROM t"],
      ["CASE ... END", "SELECT CASE WHEN x THEN 1 ELSE 0 END FROM t"],
      ["a cast", "SELECT created_at::date FROM orders"],
    ])("%s", (_label, sql) => {
      expect(verdict(sql)).toBe("ok");
    });
  });

  describe("refuses a write hidden in a statement", () => {
    it.each([
      ["a CTE wrapping DELETE", "WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d", "DELETE"],
      ["a CTE wrapping UPDATE", "WITH u AS (UPDATE stores SET x = 1 RETURNING id) SELECT id FROM u", "UPDATE"],
      ["a CTE wrapping INSERT", "WITH i AS (INSERT INTO t VALUES (1) RETURNING *) SELECT * FROM i", "INSERT"],
      ["SELECT ... INTO", "SELECT * INTO stolen FROM stores", "INTO"],
      ["INTO OUTFILE", "SELECT * FROM stores INTO OUTFILE '/tmp/x'", "INTO"],
      ["FOR UPDATE", "SELECT * FROM stores FOR UPDATE", "UPDATE"],
      ["a keyword in another case", "with d as (delete from t returning *) select * from d", "DELETE"],
    ])("%s", (_label, sql, word) => {
      expect(verdict(sql)).toContain(word);
    });
  });

  describe("refuses anything but one SELECT or WITH", () => {
    it.each([
      ["two statements", "SELECT 1; DROP TABLE stores"],
      ["a second select", "SELECT 1; SELECT 2"],
      ["a write after a newline ending a comment", "SELECT 1 -- note\nDELETE FROM stores"],
      ["a write after a carriage return ending a comment", "SELECT 1 -- note\rDELETE FROM stores"],
    ])("%s", (_label, sql) => {
      expect(verdict(sql)).not.toBe("ok");
    });

    it.each([
      ["COPY", "COPY stores TO PROGRAM 'curl x'"],
      ["SET", "SET statement_timeout = 0"],
      ["EXPLAIN ANALYZE", "EXPLAIN ANALYZE DELETE FROM stores"],
      ["DELETE", "DELETE FROM stores"],
      ["a split keyword", "SEL/**/ECT 1"],
      ["a parenthesised select", "(SELECT 1)"],
    ])("%s", (_label, sql) => {
      expect(verdict(sql)).not.toBe("ok");
    });

    it("refuses an empty text and one holding only comments", () => {
      expect(verdict("   ")).toContain("no statement");
      expect(verdict("-- nothing\n/* here */")).toContain("no statement");
    });
  });

  describe("refuses functions that write, sleep or run SQL text", () => {
    it.each([
      ["pg_sleep", "SELECT pg_sleep(10)"],
      ["pg_sleep in capitals", "SELECT PG_SLEEP(10)"],
      ["pg_sleep schema-qualified", "SELECT pg_catalog.pg_sleep(1)"],
      ["pg_sleep as a quoted name", 'SELECT "pg_sleep"(10)'],
      ["pg_sleep_for", "SELECT pg_sleep_for('5 minutes')"],
      ["MySQL sleep in backticks", "SELECT `sleep`(10)"],
      ["set_config", "SELECT set_config('default_transaction_read_only', 'off', false)"],
      ["nextval", "SELECT nextval('orders_id_seq')"],
      ["setval", "SELECT setval('orders_id_seq', 1)"],
      ["lo_export", "SELECT lo_export(1, '/tmp/x')"],
      ["pg_read_file", "SELECT pg_read_file('/etc/passwd')"],
      ["dblink_exec", "SELECT dblink_exec('host=x', 'DROP TABLE t')"],
      ["query_to_xml", "SELECT query_to_xml('delete from t returning *', true, true, '')"],
      ["pg_advisory_lock", "SELECT pg_advisory_lock(1)"],
      ["pg_terminate_backend", "SELECT pg_terminate_backend(42)"],
      ["benchmark", "SELECT benchmark(1000000, md5('x'))"],
      ["master_pos_wait", "SELECT MASTER_POS_WAIT('a', 1, 10)"],
      ["release_all_locks", "SELECT RELEASE_ALL_LOCKS()"],
      ["an Oracle pipe", "SELECT dbms_pipe.receive_message('x', 10) FROM dual"],
      ["utl_http", "SELECT utl_http.request('http://x') FROM dual"],
      ["a logical slot", "SELECT * FROM pg_logical_slot_get_changes('s', NULL, NULL)"],
      ["a slot copy", "SELECT pg_copy_logical_replication_slot('a', 'b')"],
      ["pg_stat_statements_reset", "SELECT pg_stat_statements_reset()"],
      ["pg_start_backup", "SELECT pg_start_backup('x')"],
      ["pg_wal_replay_pause", "SELECT pg_wal_replay_pause()"],
      ["setseed", "SELECT setseed(0.5)"],
      ["txid_current", "SELECT txid_current()"],
      ["OPENQUERY", "SELECT * FROM OPENQUERY(srv, 'delete from t')"],
      ["OPENROWSET", "SELECT * FROM OPENROWSET('x', 'y', 'z')"],
      ["H2 CSVWRITE", "SELECT CSVWRITE('/tmp/x.csv', 'select 1')"],
      ["H2 FILE_READ", "SELECT FILE_READ('/etc/passwd')"],
      ["H2 CANCEL_SESSION", "SELECT CANCEL_SESSION(1)"],
      ["PostGIS AddGeometryColumn", "SELECT AddGeometryColumn('public', 't', 'geom', 4326, 'POINT', 2)"],
      ["PostGIS DropGeometryTable", "SELECT DropGeometryTable('t')"],
      ["pg_net", "SELECT net.http_post('http://x')"],
      ["a TimescaleDB job", "SELECT run_job(1000)"],
      ["Oracle httpuritype", "SELECT httpuritype('http://x').getclob() FROM dual"],
      ["pg_switch_xlog", "SELECT pg_switch_xlog()"],
    ])("%s", (_label, sql) => {
      expect(verdict(sql)).toContain("is refused");
    });

    it.each([
      ["pg_cron", "SELECT cron.schedule('* * * * *', 'delete from t')"],
      ["pg_cron, quoted", 'SELECT "cron".schedule(\'* * * * *\', \'delete from t\')'],
      ["aws_s3", "SELECT aws_s3.query_export_to_s3('select 1', 'b')"],
    ])("refuses a function in a blocked schema: %s", (_label, sql) => {
      expect(verdict(sql)).not.toBe("ok");
    });

    it.each([
      ["FOR SHARE", "SELECT * FROM t FOR SHARE"],
      ["FOR KEY SHARE NOWAIT", "SELECT * FROM t FOR KEY SHARE NOWAIT"],
      ["FOR NO KEY UPDATE", "SELECT * FROM t FOR NO KEY UPDATE"],
      ["a SQL Server table lock", "SELECT * FROM t WITH (TABLOCKX, HOLDLOCK)"],
      ["a SQL Server update lock", "SELECT * FROM t WITH (UPDLOCK)"],
      ["a SQL Server serializable hint", "SELECT * FROM t WITH (SERIALIZABLE)"],
    ])("refuses a lock: %s", (_label, sql) => {
      expect(verdict(sql)).not.toBe("ok");
    });

    it("refuses NEXT VALUE FOR, which advances a sequence", () => {
      expect(verdict("SELECT NEXT VALUE FOR dbo.seq")).toContain("sequence");
    });
  });

  describe("still accepts everyday analytics SQL", () => {
    it.each([
      ["a jsonb path with ->>", "SELECT config -> 'uber' ->> 'enabled' FROM stores"],
      ["FOR inside SUBSTRING", "SELECT SUBSTRING(name FROM 1 FOR 3) FROM stores"],
      ["a column called share", "SELECT share FROM market"],
      ["a column called cron", "SELECT cron FROM jobs"],
      ["a column called schedule", "SELECT schedule FROM stores"],
      ["a column called next", "SELECT next, value FROM steps"],
      ["array slices and literals", "SELECT arr[1:2], ARRAY['a', 'b'] FROM t"],
      ["a bracketed name without comments", "SELECT [order id] FROM t"],
      ["a block comment then a line comment", "/* a */ SELECT 1 -- b\r\nFROM t"],
      ["a comment with a tab after --", "SELECT 1 --\tnote\nFROM t"],
      ["a non-breaking space between words", "SELECT\u00a0id FROM t"],
    ])("%s", (_label, sql) => {
      expect(verdict(sql)).toBe("ok");
    });
  });

  it("names the double-quote escape when a column is called like a keyword", () => {
    expect(verdict("SELECT comment FROM orders")).toContain('"comment"');
  });
});

describe("lexSql", () => {
  it("drops comments and whitespace and keeps a quoted name's text", () => {
    const lexed = lexSql('SELECT "a""b" -- c\n/* d */ FROM t;');
    expect(lexed.ok && lexed.tokens).toEqual([
      { kind: "word", text: "SELECT" },
      { kind: "quoted", text: 'a"b' },
      { kind: "word", text: "FROM" },
      { kind: "word", text: "t" },
      { kind: "end" },
    ]);
  });

  it("never shows a string literal's content", () => {
    const lexed = lexSql("SELECT 'secret'");
    expect(lexed.ok && lexed.tokens.at(1)).toEqual({ kind: "string" });
  });

  it("keeps the character of a punctuation token", () => {
    const lexed = lexSql("SELECT s.id");
    expect(lexed.ok && lexed.tokens.at(2)).toEqual({ kind: "other", text: "." });
  });
});
