import { PromptGuard } from "@tuttiai/core";
import type { ToolResult } from "@tuttiai/types";

import type { IssueCard } from "./schemas.js";

/**
 * Shorten text, saying so when it was cut.
 *
 * @param text - The text.
 * @param limit - The most characters to keep.
 * @returns The text, or its first `limit` characters and a marker.
 */
export function truncate(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit)}\n[... ${text.length - limit} more characters cut]`;
}

/**
 * A successful result whose text carries issue titles, descriptions, comments or names that
 * other people wrote. Wrapped so the model reads it as data.
 *
 * @param tool - The tool's name, shown in the wrapper.
 * @param value - What to show; serialised as indented JSON.
 * @returns The tool result.
 */
export function untrusted(tool: string, value: unknown): ToolResult {
  return { content: PromptGuard.wrap(`linear.${tool}`, JSON.stringify(value, null, 2)) };
}

/**
 * A failed result.
 *
 * @param message - The sentence, already scrubbed and carrying a fix hint.
 * @returns The tool result.
 */
export function failure(message: string): ToolResult {
  return { content: message, is_error: true };
}

/**
 * An issue card as the model reads it.
 *
 * @param card - The issue as Linear answered.
 * @returns Identifier, title, state, label names, link and update time.
 */
export function cardOf(card: IssueCard): Record<string, unknown> {
  return {
    identifier: card.identifier,
    title: card.title,
    state: `${card.state.name} (${card.state.type})`,
    labels: card.labels.nodes.map((label) => label.name),
    url: card.url,
    updatedAt: card.updatedAt,
  };
}
