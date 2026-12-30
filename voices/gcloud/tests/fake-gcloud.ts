import { generateKeyPairSync } from "node:crypto";

import { vi } from "vitest";
import type { Tool, ToolResult } from "@tuttiai/types";

import { GcloudVoice, type GcloudVoiceConfig, type GoogleFetch } from "../src/index.js";

export const PROJECT = "my-project-123";
export const DATASET = "logs_linked";
export const EMAIL = "reader@my-project-123.iam.gserviceaccount.com";
export const TOKEN = "ya29.FAKEaccessTOKEN0123456789abcdef";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const ENTRIES_URL = "https://logging.googleapis.com/v2/entries:list";
export const JOBS_URL = `https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT}/jobs`;
export const QUERIES_URL = `https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT}/queries`;
export const CONTEXT = { session_id: "s", agent_name: "a" };

/** A throwaway key pair, generated when the tests start. Nothing here is ever a real credential. */
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
export const PRIVATE_PEM = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
export const PUBLIC_PEM = pair.publicKey.export({ type: "spki", format: "pem" }).toString();

/** A service account key file's text. Pass overrides to break a field, or `null` to drop one. */
export function keyText(overrides: Record<string, unknown> = {}, indent?: number): string {
  const base: Record<string, unknown> = { type: "service_account", project_id: PROJECT, client_email: EMAIL, private_key: PRIVATE_PEM, token_uri: TOKEN_URL };
  const merged = { ...base, ...overrides };
  for (const [name, value] of Object.entries(merged)) if (value === null) delete merged[name];
  return JSON.stringify(merged, null, indent);
}

/** A JSON answer. */
export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** A recorded call. */
export interface Call {
  readonly method: string;
  readonly url: string;
  readonly init: RequestInit;
  /** The JSON body, or the form fields for the token endpoint. */
  readonly body: Record<string, unknown>;
}

/** What a route answers: a body sent as 200 JSON, or a function making the response. */
export type Answer = unknown;

const DEFAULTS: Record<string, Answer> = { [TOKEN_URL]: { access_token: TOKEN, expires_in: 3600 } };

function bodyOf(init: RequestInit): Record<string, unknown> {
  if (typeof init.body !== "string") return {};
  if (init.body.includes("grant_type=")) return Object.fromEntries(new URLSearchParams(init.body));
  return JSON.parse(init.body) as Record<string, unknown>; // The voice sends JSON it built itself.
}

/**
 * A fake `fetch` answering by full URL. The token endpoint answers by default; anything not
 * routed answers 404.
 *
 * @param routes - Answers by URL.
 */
export function fakeGoogle(routes: Record<string, Answer> = {}): { fetch: GoogleFetch; calls: Call[] } {
  const calls: Call[] = [];
  const answers = new Map(Object.entries({ ...DEFAULTS, ...routes }));
  const fetchImpl = vi.fn<GoogleFetch>((input, init) => {
    calls.push({ method: init.method ?? "GET", url: input, init, body: bodyOf(init) });
    const answer = answers.get(input);
    if (answer === undefined) return Promise.resolve(json(404, { error: { message: "not found" } }));
    return typeof answer === "function" ? Promise.resolve((answer as () => Response)()) : Promise.resolve(json(200, answer));
  });
  return { fetch: fetchImpl, calls };
}

/** A voice over a fake `fetch`, a throwaway key and a fixed clock. */
export function voiceWith(fetchImpl: GoogleFetch, config: Partial<GcloudVoiceConfig> = {}, now: () => number = () => 1_800_000_000_000): GcloudVoice {
  return new GcloudVoice({ project: PROJECT, dataset: DATASET, service_account_key: keyText(), ...config }, { fetch: fetchImpl, now });
}

/** Parse raw input with the tool's own schema, as the runtime does, then run it. */
export async function run(voice: GcloudVoice, name: string, raw: unknown = {}): Promise<ToolResult> {
  const found: Tool | undefined = voice.tools.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`no tool ${name}`);
  return found.execute(found.parameters.parse(raw), CONTEXT);
}

/** A BigQuery dry-run answer. */
export function dryRun(options: { type?: string; bytes?: string | undefined; tables?: { projectId: string; datasetId: string }[]; location?: string } = {}): Record<string, unknown> {
  const query: Record<string, unknown> = { statementType: options.type ?? "SELECT" };
  if ("bytes" in options) {
    if (options.bytes !== undefined) query["totalBytesProcessed"] = options.bytes;
  } else {
    query["totalBytesProcessed"] = "1000";
  }
  if (options.tables !== undefined) query["referencedTables"] = options.tables;
  return { jobReference: { projectId: PROJECT, location: options.location ?? "EU" }, statistics: { query } };
}

/** A BigQuery query answer. */
export function queryAnswer(fields: string[], rows: unknown[][], extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    jobComplete: true,
    schema: { fields: fields.map((name) => ({ name, type: "STRING" })) },
    rows: rows.map((row) => ({ f: row.map((v) => ({ v })) })),
    totalRows: String(rows.length),
    totalBytesProcessed: "2048",
    ...extra,
  };
}

/** A log entry as Cloud Logging sends it. */
export function entry(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    timestamp: "2026-12-30T08:15:30.123Z",
    severity: "ERROR",
    logName: `projects/${PROJECT}/logs/run.googleapis.com%2Fstderr`,
    resource: { type: "cloud_run_revision", labels: { service_name: "api", revision_name: "api-001" } },
    textPayload: "boom",
    ...extra,
  };
}

export const WINDOW = { from: "2026-12-30T08:00:00Z", to: "2026-12-30T09:00:00Z" };
