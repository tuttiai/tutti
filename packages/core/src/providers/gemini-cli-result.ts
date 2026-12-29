import { z } from "zod";
import type { TokenUsage } from "@tuttiai/types";

import { AuthenticationError, ProviderError, RateLimitError, RunAbortedError } from "../errors.js";
import { logger } from "../logger.js";
import { SecretsManager } from "../secrets.js";
import type { CliRunResult } from "./cli-process.js";

const PROVIDER = "gemini-cli";
const SIGN_IN = "Sign in once, interactively: GEMINI_CLI_HOME=<home> gemini (the same home the provider uses).";

const TokensSchema = z.object({
  prompt: z.number().default(0),
  candidates: z.number().default(0),
  cached: z.number().default(0),
  thoughts: z.number().default(0),
});
const OutputSchema = z.object({
  session_id: z.string().optional(),
  response: z.string().optional(),
  stats: z.object({ models: z.record(z.string(), z.object({ tokens: TokensSchema.optional() })) }).optional(),
  error: z.object({ type: z.string().optional(), message: z.string().default(""), code: z.union([z.number(), z.string()]).optional() }).optional(),
});

/** What a successful `gemini -o json` run produced. */
export interface GeminiReply {
  id: string;
  /** The model's text, which should hold the JSON reply. */
  text: string;
  usage: TokenUsage;
}

/** Exit codes are the HTTP status modulo 256; these are the ones that mean something. */
const EXIT_STATUS = new Map([[41, 41], [145, 401], [147, 403], [173, 429]]);

/**
 * Validate a CLI run and map its failures onto Tutti's errors.
 *
 * @param run - The CLI run.
 * @param command - The CLI that was run, for the not-found hint.
 * @returns The reply text and usage.
 * @throws {ProviderError} When the CLI could not start, timed out, failed or printed no reply.
 * @throws {AuthenticationError} When the CLI has no usable Google login.
 * @throws {RateLimitError} When the quota is exhausted (HTTP 429).
 * @throws {RunAbortedError} When the run's signal stopped the process.
 */
export function parseGeminiRun(run: CliRunResult, command: string): GeminiReply {
  if (run.spawn_error) {
    const hint = run.spawn_error.code === "ENOENT"
      ? `"${SecretsManager.redact(command)}" was not found. Install Gemini CLI (npm install -g @google/gemini-cli) or set the command option.`
      : SecretsManager.redact(run.spawn_error.message);
    throw new ProviderError(`Could not start Gemini CLI: ${hint}`, { provider: PROVIDER });
  }
  if (run.aborted === true) throw new RunAbortedError("the Gemini CLI process was stopped by the run's signal");
  if (run.timed_out) {
    throw new ProviderError("Gemini CLI did not answer in time. Raise timeout_ms, or check the CLI runs.", { provider: PROVIDER });
  }
  const parsed = OutputSchema.safeParse(readJson(run.stdout));
  if (parsed.success && parsed.data.error === undefined && parsed.data.response !== undefined) {
    return { id: parsed.data.session_id ?? "", text: parsed.data.response, usage: toUsage(parsed.data.stats) };
  }
  throw mapFailure(run, parsed.success ? parsed.data.error : undefined);
}

function toUsage(stats: z.infer<typeof OutputSchema>["stats"]): TokenUsage {
  let input = 0;
  let cached = 0;
  let output = 0;
  for (const model of Object.values(stats?.models ?? {})) {
    const t = model.tokens;
    if (t === undefined) continue;
    // `prompt` already includes `cached`; thoughts are billed as output.
    input += t.prompt;
    cached += t.cached;
    output += t.candidates + t.thoughts;
  }
  return { input_tokens: input, output_tokens: output, cache_read_input_tokens: cached };
}

function mapFailure(run: CliRunResult, error: { message: string; code?: number | string | undefined } | undefined): Error {
  const message = SecretsManager.redact(error?.message || run.stderr.trim() || run.stdout.trim() || "no output").slice(0, 500);
  const code = Number(error?.code ?? EXIT_STATUS.get(run.exit_code ?? -1));
  logger.error({ provider: PROVIDER, code, exit_code: run.exit_code, error: message }, "Provider request failed");
  const noCreds = /manual authorization is required|non-interactive|set an auth method/i.test(message);
  if (code === 41 || code === 401 || code === 403 || noCreds) {
    const auth = new AuthenticationError(PROVIDER);
    return Object.assign(auth, { message: `Gemini CLI is not signed in or its login was rejected: ${message}\n${SIGN_IN}` });
  }
  if (code === 429) return new RateLimitError(PROVIDER);
  const how = run.exit_code === null ? "was killed by a signal" : `exited ${String(run.exit_code)}`;
  return new ProviderError(`Gemini CLI ${how}: ${message}`, { provider: PROVIDER, ...(Number.isFinite(code) && { status: code }) });
}

function readJson(stdout: string): unknown {
  // The CLI may print notices before the JSON object, so read from the first brace.
  const start = stdout.indexOf("{");
  if (start === -1) return undefined;
  try {
    return JSON.parse(stdout.slice(start)) as unknown; // validated by OutputSchema before use
  } catch {
    return undefined;
  }
}
