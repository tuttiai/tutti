import type { Voice } from "@tuttiai/types";
import { ScoreValidationError } from "./errors.js";

/**
 * Refuse an agent whose voices expose the same tool name.
 *
 * The runtime resolves a tool call by name and takes the first match, so a
 * second voice with the same tool name (two MCP servers, or an MCP server and
 * another voice) would never be called, and the model's call would go to the
 * wrong one without any sign. Run after voice setup, because an MCP voice only
 * knows its tool names once it has connected.
 *
 * @param agent_name - The agent the voices belong to, for the message.
 * @param voices - The agent's voices, in the order the runtime searches them.
 * @throws {ScoreValidationError} Naming the tool and both voices.
 */
export function assertNoToolCollisions(agent_name: string, voices: readonly Voice[]): void {
  const owners = new Map<string, Voice>();
  for (const voice of voices) {
    for (const tool of voice.tools) {
      const first = owners.get(tool.name);
      if (first === undefined) {
        owners.set(tool.name, voice);
      } else if (first !== voice) {
        throw new ScoreValidationError(
          `Agent "${agent_name}" has two voices that both provide a tool named "${tool.name}": ` +
            `"${first.name}" and "${voice.name}". A call would go to the first one only.\n` +
            `Remove one of the voices from the agent, or give one server's tools distinct names.`,
          { field: `agents.${agent_name}.voices`, value: tool.name },
        );
      }
    }
  }
}
