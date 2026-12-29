import type { ChatRequest, ToolDefinition } from "@tuttiai/types";

/*
 * The pieces every CLI provider's prompt is built from. Claude Code, Codex and
 * Gemini each word their reply protocol differently, but list host tools and
 * the transcript the same way, so those live here rather than in one
 * provider's protocol file.
 */

/**
 * One compact JSON line per message. Compact because indentation is paid for
 * in tokens on every turn and tells the model nothing.
 *
 * @param messages - The messages as the prompt shows them.
 * @returns The lines, joined.
 */
export function oneLinePerMessage(messages: readonly unknown[]): string {
  return messages.map((message) => JSON.stringify(message)).join("\n");
}

/** @returns Whether the request offers any host tool. */
export function hasTools(request: ChatRequest): boolean {
  return (request.tools?.length ?? 0) > 0;
}

/** @returns The tool as the prompt lists it. */
export function describeTool(tool: ToolDefinition): Record<string, unknown> {
  return { name: tool.name, description: tool.description, input_schema: tool.input_schema };
}
