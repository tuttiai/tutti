import type { ChatRequest } from "@tuttiai/types";

import { buildReplySchema, buildSystemPrompt } from "./claude-code-protocol.js";

// One StructuredOutput call plus room for a stray native tool attempt.
const MAX_TURNS = "4";

/**
 * The CLI arguments for one call, before the session flags.
 *
 * @param request - The chat request being served.
 * @param streaming - Whether the call carries media and so uses `stream-json` input.
 * @returns The arguments.
 */
export function buildArgs(request: ChatRequest, streaming: boolean): string[] {
  // stream-json input needs stream-json output, which in turn needs --verbose.
  const format = streaming ? ["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"] : ["--output-format", "json"];
  return [
    "-p",
    ...format,
    "--model", request.model ?? "",
    "--system-prompt", buildSystemPrompt(request),
    "--json-schema", buildReplySchema(request),
    "--tools", "",
    "--strict-mcp-config",
    "--safe-mode",
    "--max-turns", MAX_TURNS,
  ];
}
