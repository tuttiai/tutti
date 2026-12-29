import { checkReadOnly, type GuardVerdict } from "./sql-guard.js";

/**
 * A saved question's SQL may hold Metabase's template syntax: `{{name}}` variables, whose values
 * Metabase binds as parameters or, for numbers, writes into the text, and `[[ ... ]]` optional
 * clauses, which it keeps or drops one by one by whether their variables have values. `query`
 * refuses both, but a saved question needs them, so its SQL is checked as Metabase could send it:
 * each variable read as `NULL` and as an inlined `-1`, and every combination of kept and dropped
 * clauses, spliced in exactly as Metabase does. Checking only "all kept" and "all dropped" is not
 * enough: dropping a clause between two kept ones joins their edges, which can form a comment,
 * a quote or a word that neither of those two readings contains.
 *
 * Snippets and references to other questions are refused, because Metabase splices their SQL in
 * after this check, and so is a variable written straight after a `-`, because an inlined
 * negative number would make `--`, a comment.
 */

const TAG = /\{\{([^{}]*)\}\}/gu;
/** An optional clause, its body captured, so that `split` alternates text and bodies. */
const CLAUSE = /\[\[([\s\S]*?)\]\]/u;
/** At most this many optional clauses, because every combination of them is checked. */
const MAX_CLAUSES = 8;
/** What each variable is read as: a value bound as a parameter, and a negative number written into the text. */
const READINGS: readonly string[] = [" NULL ", "-1"];

/** Why a tag cannot be checked, or undefined. */
function tagRefusal(sql: string): string | undefined {
  if (sql.includes("-{{")) return "a {{variable}} straight after a - is refused, because a negative number would make --, a comment. Put a space between them.";
  for (const match of sql.matchAll(TAG)) {
    const name = (match[1] ?? "").trim();
    if (name.toLowerCase().startsWith("snippet:") || name.startsWith("#")) {
      return `it uses {{${name}}}, whose SQL Metabase adds after this check, so it cannot be checked.`;
    }
  }
  return undefined;
}

/** Every text Metabase could send, one per combination of kept and dropped clauses, or undefined when there are too many. */
function splicings(valued: string): readonly string[] | undefined {
  // Counted before the split, which would otherwise scan to the end once per unclosed [[.
  if (valued.split("[[").length - 1 > MAX_CLAUSES) return undefined;
  const parts = valued.split(CLAUSE);
  const count = (parts.length - 1) / 2;
  const texts: string[] = [];
  for (let kept = 0; kept < 2 ** count; kept += 1) {
    const keeps = (index: number): boolean => Math.floor(kept / 2 ** ((index - 1) / 2)) % 2 === 1;
    texts.push(parts.map((part, index) => (index % 2 === 0 || keeps(index) ? part : "")).join(""));
  }
  return texts;
}

/** The read-only verdict on one reading of the variables, across every splicing. */
function checkReading(valued: string): GuardVerdict {
  const texts = splicings(valued);
  if (texts === undefined) return { ok: false, reason: `it has more than ${String(MAX_CLAUSES)} optional [[ ]] clauses, too many to check every combination.` };
  for (const text of texts) {
    const verdict = checkReadOnly(text);
    if (!verdict.ok) return verdict;
  }
  return { ok: true };
}

/**
 * Check a saved question's SQL, template syntax included, with the read-only guard.
 *
 * @param sql - The question's native SQL.
 * @returns `{ ok: true }`, or the reason it is refused.
 *
 * @example
 * checkTemplatedSql("SELECT * FROM stores WHERE TRUE [[ AND id = {{store_id}} ]]"); // { ok: true }
 */
export function checkTemplatedSql(sql: string): GuardVerdict {
  const tag = tagRefusal(sql);
  if (tag !== undefined) return { ok: false, reason: tag };
  for (const value of READINGS) {
    const verdict = checkReading(sql.replace(TAG, () => value));
    if (!verdict.ok) return verdict;
  }
  return { ok: true };
}
