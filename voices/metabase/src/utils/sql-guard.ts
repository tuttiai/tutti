import { lexSql, type SqlToken } from "./sql-lexer.js";
import {
  BLOCKED_FUNCTIONS, BLOCKED_PREFIXES, BLOCKED_SCHEMAS, LOCKING_AFTER_FOR, REFUSED_ANYWHERE, REFUSED_WORD_PAIRS, STARTERS,
  WRITE_KEYWORDS,
} from "./sql-words.js";

/**
 * The read-only guard for native SQL. Metabase does not make a native query read-only: it runs
 * whatever the database user it connects as may run. So the voice refuses, before anything is
 * sent, every text that is not exactly one SELECT or WITH statement free of write and lock
 * keywords and of functions that write, sleep, lock, read server files or run SQL held in a string.
 *
 * This is a guard, not the boundary. The boundary is a read-only database user behind each of
 * Metabase's connections, which the README asks for.
 */

/** The guard's verdict. */
export type GuardVerdict = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** The one non-empty statement, or why there is not exactly one. */
function singleStatement(tokens: readonly SqlToken[]): readonly SqlToken[] | string {
  const statements: SqlToken[][] = [[]];
  for (const token of tokens) {
    if (token.kind === "end") statements.push([]);
    else statements.at(-1)?.push(token);
  }
  const filled = statements.filter((statement) => statement.length > 0);
  if (filled.length === 0) return "there is no statement in it.";
  if (filled.length > 1) return "it holds more than one statement. Send one SELECT, with nothing after its ;.";
  return filled[0] ?? [];
}

/** Whether a name is a blocked function, compared case-insensitively. */
function isBlockedFunction(name: string): boolean {
  const lower = name.toLowerCase();
  return BLOCKED_FUNCTIONS.has(lower) || BLOCKED_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/** The text of a word or a quoted name, else undefined. */
function nameOf(token: SqlToken | undefined): string | undefined {
  return token?.kind === "word" || token?.kind === "quoted" ? token.text : undefined;
}

/** Why one token is refused, or undefined. A quoted name can still be called as a function, so it is checked for those. */
function tokenRefusal(token: SqlToken): string | undefined {
  const name = nameOf(token);
  if (name === undefined) return undefined;
  if (isBlockedFunction(name)) {
    return `${name} is refused, because it can write, sleep, lock, reach server files or other servers, or run SQL held in a string.`;
  }
  if (token.kind === "word" && WRITE_KEYWORDS.has(name.toUpperCase())) {
    return `${name.toUpperCase()} is a write, schema, lock or session keyword. If it is a column or table name, put it in double quotes, such as "${name.toLowerCase()}".`;
  }
  return undefined;
}

/** Why a token is refused given the one after it, or undefined: a locking FOR clause, NEXT VALUE FOR, or a blocked schema's function. */
function pairRefusal(token: SqlToken, next: SqlToken | undefined): string | undefined {
  const name = nameOf(token);
  if (name === undefined || next === undefined) return undefined;
  if (token.kind === "word" && next.kind === "word") {
    const first = name.toUpperCase();
    const second = next.text.toUpperCase();
    if (first === "FOR" && LOCKING_AFTER_FOR.has(second)) {
      return "a locking clause (FOR UPDATE, FOR SHARE, FOR KEY SHARE, FOR NO KEY UPDATE) is refused, because it takes row locks. Leave it out.";
    }
    const refused = REFUSED_WORD_PAIRS.get(`${first} ${second}`);
    if (refused !== undefined) return refused;
  }
  if (BLOCKED_SCHEMAS.has(name.toLowerCase()) && next.kind === "other" && next.text === ".") {
    return `functions in ${name} are refused, because they run SQL or reach other services.`;
  }
  return undefined;
}

/** Why the raw text is refused before it is read, or undefined. */
function rawRefusal(sql: string): string | undefined {
  for (const [text, reason] of REFUSED_ANYWHERE) if (sql.includes(text)) return reason;
  return undefined;
}

/**
 * Check that a native SQL text is one read-only statement.
 *
 * @param sql - The SQL the model wrote.
 * @returns `{ ok: true }`, or the reason it is refused, worded for the model to fix.
 *
 * @example
 * checkReadOnly("SELECT id FROM stores"); // { ok: true }
 * checkReadOnly("WITH d AS (DELETE FROM stores RETURNING id) SELECT * FROM d"); // { ok: false, reason: "DELETE is a write ..." }
 */
export function checkReadOnly(sql: string): GuardVerdict {
  const raw = rawRefusal(sql);
  if (raw !== undefined) return { ok: false, reason: raw };
  const lexed = lexSql(sql);
  if (!lexed.ok) return { ok: false, reason: lexed.reason };
  const statement = singleStatement(lexed.tokens);
  if (typeof statement === "string") return { ok: false, reason: statement };
  const first = statement.at(0);
  if (first?.kind !== "word" || !STARTERS.has(first.text.toUpperCase())) {
    return { ok: false, reason: "only a statement starting with SELECT or WITH is run." };
  }
  for (const [index, token] of statement.entries()) {
    const reason = tokenRefusal(token) ?? pairRefusal(token, statement.at(index + 1));
    if (reason !== undefined) return { ok: false, reason };
  }
  return { ok: true };
}
