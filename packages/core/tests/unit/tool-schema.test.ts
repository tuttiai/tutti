import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import { modelJsonSchema, toolInputSchema } from "../../src/tool-schema.js";

/** The web voice's `fetch_url` parameters, whose `.positive()` Anthropic refused. */
const FETCH_URL = z.object({
  url: z.string().url().describe("URL to fetch"),
  timeout_ms: z.number().int().positive().optional().describe("HTTP timeout in ms"),
});

/** Every key of a schema, at any depth. */
function keysOf(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(keysOf);
  if (node === null || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, value]) => [key, ...keysOf(value)]);
}

describe("toolInputSchema", () => {
  it("writes an exclusive lower bound as a number, the form draft 2020-12 accepts", () => {
    const schema = toolInputSchema(FETCH_URL);
    expect(schema).toMatchObject({ properties: { timeout_ms: { type: "integer", exclusiveMinimum: 0 } } });
    expect(schema).not.toHaveProperty("properties.timeout_ms.minimum");
  });

  it("writes an exclusive upper bound the same way", () => {
    expect(toolInputSchema(z.object({ ratio: z.number().lt(1) }))).toMatchObject({ properties: { ratio: { exclusiveMaximum: 1 } } });
  });

  it("leaves inclusive bounds as they are", () => {
    const schema = toolInputSchema(z.object({ limit: z.number().int().min(1).max(20) }));
    expect(schema).toMatchObject({ properties: { limit: { minimum: 1, maximum: 20 } } });
    expect(keysOf(schema)).not.toContain("exclusiveMinimum");
  });

  it("leaves no boolean exclusive bound anywhere, however deep", () => {
    const nested = z.object({ pages: z.array(z.object({ size: z.number().positive(), weight: z.number().negative() })) });
    const schema = toolInputSchema(nested);
    expect(JSON.stringify(schema)).not.toMatch(/"exclusive(Minimum|Maximum)":(true|false)/);
    expect(schema).toMatchObject({ properties: { pages: { items: { properties: { size: { exclusiveMinimum: 0 }, weight: { exclusiveMaximum: 0 } } } } } });
  });

  it("keeps the OpenAPI shape the Gemini translation reads: an object with properties and required", () => {
    const schema = toolInputSchema(FETCH_URL);
    expect(schema).toMatchObject({ type: "object", required: ["url"] });
    expect(schema).not.toHaveProperty("$schema");
  });

  it("closes every object that declares no catchall, as zod 3's converter did", () => {
    const schema = toolInputSchema(z.object({ inner: z.object({ a: z.string() }), open: z.looseObject({ b: z.string() }) }));
    expect(schema).toMatchObject({ additionalProperties: false, properties: { inner: { additionalProperties: false } } });
    expect(schema).not.toHaveProperty("properties.open.additionalProperties", false);
  });

  it("keeps a defaulted field optional, because the model writes the input side", () => {
    const schema = toolInputSchema(z.object({ q: z.string(), limit: z.number().int().default(10) }));
    expect(schema).toMatchObject({ required: ["q"], properties: { limit: { type: "integer", default: 10 } } });
  });

  it("drops the safe-integer bounds zod 4 writes for every .int()", () => {
    const schema = toolInputSchema(z.object({ count: z.number().int() }));
    expect(schema).toEqual(expect.objectContaining({ properties: { count: { type: "integer" } } }));
  });

  it("writes a type JSON Schema cannot express as {} rather than throwing mid-run", () => {
    expect(toolInputSchema(z.object({ when: z.date() }))).toMatchObject({ properties: { when: {} } });
  });

  it("writes a schema used twice out in full, never as a $ref Gemini cannot resolve", () => {
    const id = z.string().describe("A message id");
    const schema = toolInputSchema(z.object({ before: id, after: id }));
    expect(JSON.stringify(schema)).not.toContain("$ref");
    expect(schema).toMatchObject({ properties: { after: { type: "string", description: "A message id" } } });
  });
});

describe("modelJsonSchema", () => {
  it("refuses a zod 3 schema by name instead of failing inside the converter", () => {
    // Safe: a stand-in for what a voice built on zod 3 hands over, with zod 3's `_def` and no `_zod`.
    const zod3 = { _def: { typeName: "ZodObject" } } as unknown as Tool["parameters"];
    expect(() => toolInputSchema(zod3, "send_email")).toThrow(/^Tool "send_email" was built with zod 3/);
    expect(() => modelJsonSchema(zod3, "Agent \"triage\"'s outputSchema")).toThrow(expect.objectContaining({ code: "SCHEMA_UNSUPPORTED" }));
  });

  it("converts an output schema the way it converts tool parameters", () => {
    const verdict = z.object({ verdict: z.enum(["pass", "fail"]), score: z.number().positive() });
    expect(modelJsonSchema(verdict)).toEqual(toolInputSchema(verdict));
    expect(modelJsonSchema(verdict)).toMatchObject({ properties: { score: { exclusiveMinimum: 0 } } });
  });
});
