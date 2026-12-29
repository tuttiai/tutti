import { SecretsManager } from "@tuttiai/core";
import type { ToolResult } from "@tuttiai/types";

/** Env values shorter than this are not scrubbed: "1" or "true" are not secrets and would mangle messages. */
const MIN_SECRET_LENGTH = 4;

/**
 * Remove secrets from text that may leave the voice in an error or a result.
 * Runs `SecretsManager.redact` for key-shaped strings, then removes every
 * value of the server's `env` literally, because a token with no known prefix
 * only gives itself away by matching the value the voice passed in.
 *
 * @param text - The text to clean.
 * @param env - The environment the voice gave the server process.
 * @returns The text with secrets replaced by `[REDACTED]`.
 */
export function redactText(text: string, env: Readonly<Record<string, string>> | undefined): string {
  let clean = SecretsManager.redact(text);
  const values = Object.values(env ?? {})
    .filter((value) => value.length >= MIN_SECRET_LENGTH)
    .sort((a, b) => b.length - a.length);
  for (const value of values) clean = clean.split(value).join("[REDACTED]");
  return clean;
}

/**
 * The message of a caught value, redacted. Never carries the error's `cause`
 * or stack, which can hold the raw text.
 *
 * @param error - Anything that was thrown.
 * @param env - The environment the voice gave the server process.
 * @returns The redacted message.
 */
export function errorMessage(error: unknown, env: Readonly<Record<string, string>> | undefined): string {
  return redactText(error instanceof Error ? error.message : String(error), env);
}

/**
 * Redact the content of an error result. A successful result is returned as
 * it is: it is the tool's output, not a message the voice wrote.
 *
 * @param result - The tool result.
 * @param env - The environment the voice gave the server process.
 * @returns The same result, or a copy with its content redacted.
 */
export function redactErrorResult(result: ToolResult, env: Readonly<Record<string, string>> | undefined): ToolResult {
  return result.is_error === true ? { ...result, content: redactText(result.content, env) } : result;
}
