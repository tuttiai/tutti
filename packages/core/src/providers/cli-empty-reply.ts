import type { ChatResponse } from "@tuttiai/types";

import { ProviderError } from "../errors.js";
import { logger } from "../logger.js";
import { addUsage } from "../usage.js";

/*
 * A reply with no text and no tool call would end the agent's work with
 * nothing to show, and its run would still count as a success. This is the
 * guard ClaudeCodeProvider gained in #229. The Codex and Gemini providers keep
 * no session, so the second call sends the whole conversation again, with the
 * note after it.
 */

/**
 * What the model is told when its reply carried no text and no tool call:
 * why the host saw nothing, and how to answer again.
 */
export const CLI_EMPTY_REPLY_RETRY =
  'Your last reply had an empty "text" and no "tool_calls", so the host received nothing. ' +
  "Reply to the same message again, as one JSON object: host tool requests in \"tool_calls\", " +
  'and everything you mean to say, including any line your instructions ask for, in "text".';

/** The provider answering, as the log line and the error name it. */
export interface CliReplier {
  /** The provider id, such as `codex-cli`. */
  provider: string;
  /** The CLI as a message names it, such as `Codex`. */
  label: string;
}

/**
 * Run one call and, when its reply carries no text and no tool call, run it
 * once more with {@link CLI_EMPTY_REPLY_RETRY} after the prompt. The usage of
 * both calls is reported, since both were spent.
 *
 * @param who - The provider answering.
 * @param ask - Runs one call, with `note` after the prompt when one is given.
 * @returns The first reply that carries something.
 * @throws {ProviderError} When the second reply is empty too.
 *
 * @example
 * return answerOrAskAgain({ provider: "codex-cli", label: "Codex" }, (note) => this.once(request, note));
 */
export async function answerOrAskAgain(
  who: CliReplier,
  ask: (note?: string) => Promise<ChatResponse>,
): Promise<ChatResponse> {
  const first = await ask();
  if (first.content.length > 0) return first;
  logger.warn({ provider: who.provider }, `${who.label} replied with no text and no tool call; asking again`);
  const second = await ask(CLI_EMPTY_REPLY_RETRY);
  if (second.content.length === 0) {
    throw new ProviderError(`${who.label} replied with no text and no tool call, twice.`, { provider: who.provider });
  }
  addUsage(second.usage, first.usage);
  return second;
}

/**
 * The prompt with a note after it, or the prompt alone.
 *
 * @param prompt - The prompt written to the CLI's stdin.
 * @param note - What to add after it, if anything.
 * @returns The text to send.
 */
export function withNote(prompt: string, note: string | undefined): string {
  return note === undefined ? prompt : `${prompt}\n\n${note}`;
}
