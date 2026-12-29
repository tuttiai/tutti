import type { DatabaseScope } from "../context.js";
import type { Card, CardParameter } from "./schemas.js";
import { checkTemplatedSql } from "./sql-template.js";

/** A value the model may give one parameter of a saved question. */
export type ParameterValue = string | number | boolean | readonly (string | number)[];

/** One parameter as Metabase's query endpoint takes it. */
export interface ParameterBinding {
  readonly id: string;
  readonly type: string;
  readonly target?: unknown;
  readonly value: ParameterValue;
}

/** Look up a key of an object Metabase sent, without indexing it by a computed name. */
function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null ? new Map<string, unknown>(Object.entries(value)).get(name) : undefined;
}

/** The stages of an MBQL 5 query (Metabase 57 and later), or none. */
function stagesOf(query: unknown): readonly unknown[] {
  const stages = field(query, "stages");
  return Array.isArray(stages) ? stages : [];
}

/**
 * A saved question's SQL, in the legacy shape (`native.query`) or the MBQL 5 one (a stage whose
 * `native` is the SQL), or undefined when it holds none.
 *
 * @param query - The card's `dataset_query`.
 * @returns The SQL, or undefined.
 */
export function nativeSqlOf(query: unknown): string | undefined {
  const legacy = field(field(query, "native"), "query");
  if (typeof legacy === "string") return legacy;
  for (const stage of stagesOf(query)) {
    const sql = field(stage, "native");
    if (typeof sql === "string") return sql;
  }
  return undefined;
}

/** Whether a card is written in SQL, by any of the marks the versions use. */
function isNative(card: Card): boolean {
  if (card.query_type === "native" || field(card.dataset_query, "type") === "native") return true;
  return stagesOf(card.dataset_query).some((stage) => field(stage, "lib/type") === "mbql.stage/native");
}

/**
 * Why a saved question may not run, or undefined. It must be live, in a database the voice may
 * read, and, when written in SQL, pass the same read-only guard as `query`, with its template
 * syntax read as Metabase could send it: whoever saved it in Metabase may have had write access
 * the agent must not borrow.
 *
 * @param card - The question.
 * @param scope - The voice's database list.
 * @returns The sentence, or undefined.
 */
export function cardRefusal(card: Card, scope: DatabaseScope): string | undefined {
  if (card.archived === true) return `Question ${String(card.id)} is archived in Metabase. Search for a live one.`;
  if (!scope.allows(card.database_id)) return scope.refusal(card.database_id);
  const sql = nativeSqlOf(card.dataset_query);
  if (sql === undefined) {
    return isNative(card) ? `Question ${String(card.id)} is written in SQL this voice cannot read, so it is not run.` : undefined;
  }
  const verdict = checkTemplatedSql(sql);
  return verdict.ok ? undefined : `Question ${String(card.id)} is not run, because its SQL is not one read-only statement: ${verdict.reason}`;
}

/** The names a parameter answers to: its slug, its name, and its id. */
function namesOf(parameter: CardParameter): string[] {
  return [parameter.slug, parameter.name, parameter.id].filter((name): name is string => typeof name === "string" && name !== "");
}

/**
 * The parameters to send, matched by slug, name or id to the ones the question declares.
 *
 * @param card - The question.
 * @param given - What the model passed, by parameter name.
 * @returns The bindings, or a sentence naming the unknown parameter and the known ones.
 */
export function bindParameters(card: Card, given: Readonly<Record<string, ParameterValue>>): { readonly ok: true; readonly bindings: ParameterBinding[] } | { readonly ok: false; readonly message: string } {
  const declared = card.parameters ?? [];
  const bindings: ParameterBinding[] = [];
  for (const [name, value] of Object.entries(given)) {
    const parameter = declared.find((candidate) => namesOf(candidate).includes(name));
    if (parameter === undefined) {
      const known = declared.map((candidate) => candidate.slug ?? candidate.name ?? candidate.id).join(", ");
      return { ok: false, message: `Question ${String(card.id)} has no parameter "${name}". ${known === "" ? "It takes none." : `It takes: ${known}.`}` };
    }
    bindings.push({ id: parameter.id, type: parameter.type, ...(parameter.target === undefined ? {} : { target: parameter.target }), value });
  }
  return { ok: true, bindings };
}
