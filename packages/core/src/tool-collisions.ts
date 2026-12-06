import type { Voice } from "@tuttiai/types";
import { logger } from "./logger.js";

/**
 * Warn about voices that expose the same tool name, without changing routing.
 *
 * The runtime resolves a tool call by name and takes the first match, so a
 * later voice with the same tool name (two MCP servers, or an MCP server and
 * another voice) is never called. That has always been the behaviour and is
 * kept; this only makes it visible, once per colliding name. Run after voice
 * setup, because an MCP voice only knows its tool names once it has connected.
 *
 * @param agent_name - The agent the voices belong to, for the message.
 * @param voices - The agent's voices, in the order the runtime searches them.
 */
export function warnOnToolCollisions(agent_name: string, voices: readonly Voice[]): void {
  const owners = new Map<string, Voice>();
  const warned = new Set<string>();
  for (const voice of voices) {
    for (const tool of voice.tools) {
      const first = owners.get(tool.name);
      if (first === undefined) {
        owners.set(tool.name, voice);
      } else if (first !== voice && !warned.has(tool.name)) {
        warned.add(tool.name);
        logger.warn(
          { agent: agent_name, tool: tool.name, first_voice: first.name, shadowed_voice: voice.name },
          `Tool "${tool.name}" is provided by both "${first.name}" and "${voice.name}": calls go to ` +
            `"${first.name}" and "${voice.name}"'s tool is never called. Remove one voice or rename a tool.`,
        );
      }
    }
  }
}
