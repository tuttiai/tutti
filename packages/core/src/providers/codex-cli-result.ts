import { z } from "zod";
import type { TokenUsage } from "@tuttiai/types";

import { AuthenticationError, ProviderError, RateLimitError, RunAbortedError } from "../errors.js";
import { logger } from "../logger.js";
import { SecretsManager } from "../secrets.js";
import type { CliRunResult } from "./cli-process.js";

const PROVIDER = "codex-cli";

const EventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("item.completed"),
    item: z.object({ type: z.string(), text: z.string().optional() }),
  }),
  z.object({
    type: z.literal("turn.completed"),
    usage: z
      .object({
        input_tokens: z.number().default(0),
        cached_input_tokens: z.number().default(0),
        cache_write_input_tokens: z.number().default(0),
        output_tokens: z.number().default(0),
      })
      .optional(),
  }),
  z.object({ type: z.literal("error"), message: z.string().default("") }),
  z.object({ type: z.literal("turn.failed"), error: z.object({ message: z.string() }).optional() }),
]);

/** What a successful `codex exec --json` run produced. */
export interface CodexReply {
  /** The text of the last `agent_message`: the model's JSON reply. */
  text: string;
  usage: TokenUsage;
}

/**
 * Validate a CLI run and map its failures onto Tutti's errors.
 *
 * @param run - The CLI run.
 * @param command - The CLI that was run, for the not-found hint.
 * @returns The reply text and usage.
 * @throws {ProviderError} When the CLI could not start, timed out, failed or printed no reply.
 * @throws {AuthenticationError} When the CLI is not signed in or its login was revoked.
 * @throws {RateLimitError} When the account's usage limit is reached.
 * @throws {RunAbortedError} When the run's signal stopped the process.
 */
export function parseCodexRun(run: CliRunResult, command: string): CodexReply {
  if (run.spawn_error) {
    const hint = run.spawn_error.code === "ENOENT"
      ? `"${SecretsManager.redact(command)}" was not found. Install Codex (npm install -g @openai/codex) or set the command option.`
      : SecretsManager.redact(run.spawn_error.message);
    throw new ProviderError(`Could not start Codex: ${hint}`, { provider: PROVIDER });
  }
  if (run.aborted === true) throw new RunAbortedError("the Codex process was stopped by the run's signal");
  if (run.timed_out) {
    throw new ProviderError("Codex did not answer in time. Raise timeout_ms, or check the CLI runs.", { provider: PROVIDER });
  }
  const scan = scanEvents(run.stdout);
  if (scan.failed || run.exit_code !== 0 || scan.text === undefined) {
    throw mapFailure(scan.failure ?? run.stderr.trim(), run);
  }
  return { text: scan.text, usage: scan.usage };
}

interface Scan { text?: string; usage: TokenUsage; failure?: string; failed: boolean }

function scanEvents(stdout: string): Scan {
  const events = stdout.split("\n").flatMap((line) => {
    const parsed = EventSchema.safeParse(safeJson(line.trim()));
    return parsed.success ? [parsed.data] : [];
  });
  const scan: Scan = { usage: { input_tokens: 0, output_tokens: 0 }, failed: false };
  for (const event of events) {
    if (event.type === "item.completed" && event.item.type === "agent_message") scan.text = event.item.text ?? "";
    if (event.type === "turn.completed" && event.usage) scan.usage = toUsage(event.usage);
    if (event.type === "error") scan.failure = event.message;
    if (event.type === "turn.failed") {
      scan.failed = true;
      scan.failure ??= event.error?.message;
    }
  }
  return scan;
}

function toUsage(u: { input_tokens: number; cached_input_tokens: number; cache_write_input_tokens: number; output_tokens: number }): TokenUsage {
  // Responses API counting: input_tokens already holds the cached part, so nothing is added.
  return {
    input_tokens: u.input_tokens,
    output_tokens: u.output_tokens,
    cache_read_input_tokens: u.cached_input_tokens,
    cache_creation_input_tokens: u.cache_write_input_tokens,
  };
}

function mapFailure(raw: string, run: CliRunResult): Error {
  const message = SecretsManager.redact(raw || run.stdout.trim() || "no output").slice(0, 500);
  logger.error({ provider: PROVIDER, exit_code: run.exit_code, error: message }, "Provider request failed");
  if (/refresh_token_reused/i.test(message)) {
    return renewLogin("its login was already used elsewhere and must be renewed: a ChatGPT login cannot be copied to two places, so run `codex login` again and share one CODEX_HOME instead");
  }
  if (/not logged in|\b401\b|unauthorized/i.test(message)) {
    return renewLogin("it is not signed in: run `codex login` (or `codex login --device-auth`), or set CODEX_HOME to a signed-in directory");
  }
  if (/usage limit|\b429\b|rate limit/i.test(message)) return new RateLimitError(PROVIDER);
  const how = run.exit_code === null ? "was killed by a signal" : `exited ${String(run.exit_code)}`;
  return new ProviderError(
    `Codex ${how}: ${message}\nCheck that \`codex login status\` succeeds and that the pinned CLI version is installed.`,
    { provider: PROVIDER },
  );
}

function renewLogin(why: string): AuthenticationError {
  const error = new AuthenticationError(PROVIDER);
  return Object.assign(error, { message: `Codex authentication failed: ${why}.` });
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown; // validated by EventSchema before use
  } catch {
    return undefined;
  }
}
