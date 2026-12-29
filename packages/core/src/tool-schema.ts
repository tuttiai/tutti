import { z } from "zod";

import type { Tool } from "@tuttiai/types";

import { TuttiError } from "./errors.js";

/**
 * A tool's parameters as the JSON Schema every provider is sent.
 *
 * Converted with the `openapi-3.0` target, which the Gemini provider's
 * translation relies on, and then made valid for JSON Schema draft 2020-12,
 * which Anthropic validates every tool against. The one place the two
 * disagree is an exclusive bound: OpenAPI 3.0 writes `z.number().positive()`
 * as `{ minimum: 0, exclusiveMinimum: true }`, draft-04's form, and Anthropic
 * refuses the whole request with `input_schema: JSON schema is invalid`. So
 * a single `.positive()` anywhere in a voice made every agent holding it
 * unusable. The bound is rewritten as `{ exclusiveMinimum: 0 }`, which both
 * draft 2020-12 and OpenAPI 3.1 read the same way.
 *
 * The schema is the one the model must write, so it is converted from the
 * input side: a `.default()` field stays optional and a transform shows the
 * type it accepts. Three things keep it as zod 3's converter wrote it: an
 * object is closed with `additionalProperties: false` unless it declares a
 * catchall, the ±`Number.MAX_SAFE_INTEGER` bounds zod 4 writes for every
 * `.int()` are dropped, and a type JSON Schema cannot express becomes `{}`
 * rather than throwing mid-run. A schema used twice is written out twice
 * rather than as a `$ref`, which the Gemini provider does not resolve.
 */

/** A JSON value, as the schema walk sees it. */
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Each draft-04 exclusive flag, and the inclusive bound it qualifies. */
const BOUNDS = [
  ["exclusiveMinimum", "minimum"],
  ["exclusiveMaximum", "maximum"],
] as const;

/** The bounds zod 4 writes for every `.int()`, which say nothing to a model. */
const SAFE_INTEGER_BOUNDS = [
  ["minimum", Number.MIN_SAFE_INTEGER],
  ["maximum", Number.MAX_SAFE_INTEGER],
] as const;

/** A copy of the schema with every exclusive bound in its draft 2020-12 form. */
function normalise(node: Json): Json {
  if (Array.isArray(node)) return node.map(normalise);
  if (node === null || typeof node !== "object") return node;
  const entries = new Map(Object.entries(node).map(([key, value]) => [key, normalise(value)]));
  if (entries.get("type") === "integer") {
    for (const [key, bound] of SAFE_INTEGER_BOUNDS) if (entries.get(key) === bound) entries.delete(key);
  }
  for (const [exclusive, inclusive] of BOUNDS) {
    const flag = entries.get(exclusive);
    if (typeof flag !== "boolean") continue;
    entries.delete(exclusive);
    const bound = entries.get(inclusive);
    if (flag && typeof bound === "number") {
      entries.set(exclusive, bound);
      entries.delete(inclusive);
    }
  }
  return Object.fromEntries(entries);
}

/** Close every object that declares no catchall, as zod 3's converter did for input schemas. */
function closeObjects(ctx: { zodSchema: z.core.$ZodTypes; jsonSchema: z.core.JSONSchema.BaseSchema }): void {
  const { def } = ctx.zodSchema._zod;
  if (def.type === "object" && def.catchall === undefined && ctx.jsonSchema.additionalProperties === undefined) {
    ctx.jsonSchema.additionalProperties = false;
  }
}

/**
 * Refuse a schema built with zod 3, which a voice published before the move
 * to zod 4 still hands over, by name rather than with a TypeError from inside
 * the converter.
 */
function assertZod4(schema: z.core.$ZodType, owner: string): void {
  if ("_zod" in schema) return;
  throw new TuttiError(
    "SCHEMA_UNSUPPORTED",
    `${owner} was built with zod 3, which this version of Tutti cannot read. ` +
      "Upgrade the voice that provides it, or rebuild the schema with zod 4.",
    { owner },
  );
}

/**
 * Convert a Zod schema to the JSON Schema a model is asked to write against.
 *
 * Shared by tool definitions and an agent's `outputSchema` instruction, so
 * both read the same way to every provider.
 *
 * @param schema - The schema the model's output is parsed with.
 * @param owner - What the schema belongs to, named in the error for a zod 3 schema.
 * @returns A JSON Schema object valid under draft 2020-12 and OpenAPI 3.
 * @throws {TuttiError} `SCHEMA_UNSUPPORTED` when the schema was built with zod 3.
 *
 * @example
 * modelJsonSchema(z.object({ verdict: z.enum(["pass", "fail"]) }));
 * // { type: "object", properties: { verdict: { type: "string", enum: ["pass", "fail"] } }, ... }
 */
export function modelJsonSchema(schema: z.core.$ZodType, owner = "A schema"): Record<string, unknown> {
  assertZod4(schema, owner);
  const converted = z.toJSONSchema(schema, {
    target: "openapi-3.0",
    io: "input",
    unrepresentable: "any",
    override: closeObjects,
  });
  // Safe: the converter's output is plain JSON by construction, and a JSON round trip can only yield a Json value.
  const parsed = JSON.parse(JSON.stringify(converted)) as Json;
  const normalised = normalise(parsed);
  return typeof normalised === "object" && normalised !== null && !Array.isArray(normalised) ? normalised : {};
}

/**
 * Convert a tool's Zod parameters to the JSON Schema its definition carries.
 *
 * @param parameters - The tool's parameter schema.
 * @param toolName - The tool's name, for the error a zod 3 schema raises.
 * @returns A JSON Schema object valid under draft 2020-12 and OpenAPI 3.
 * @throws {TuttiError} `SCHEMA_UNSUPPORTED` when the schema was built with zod 3.
 *
 * @example
 * toolInputSchema(z.object({ timeout_ms: z.number().int().positive() }));
 * // { type: "object", properties: { timeout_ms: { type: "integer", exclusiveMinimum: 0 } }, ... }
 */
export function toolInputSchema(parameters: Tool["parameters"], toolName?: string): Record<string, unknown> {
  return modelJsonSchema(parameters, toolName === undefined ? "A tool's parameters" : `Tool "${toolName}"`);
}
