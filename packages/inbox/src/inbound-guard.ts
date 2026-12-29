import { PromptGuard } from "@tuttiai/core";

import type { InboxMessage } from "./types.js";

/**
 * Wrap the text of an inbound message in `PromptGuard`'s untrusted-content
 * fence before it reaches the agent.
 *
 * Anyone who can message the bot controls this text, so it is treated like a
 * tool result: the wrapper marks where it starts and ends, defuses its own
 * markers if the sender types them, and adds an injection warning when the
 * text matches a known instruction-override pattern. The sender's words are
 * kept verbatim inside the fence so the agent can still answer them.
 *
 * @param msg - The canonical inbound message from an adapter.
 * @returns The text to hand to `runtime.run`.
 *
 * @example
 * const input = guardInboundText(msg);
 * await runtime.run(agent, input, sessionId);
 */
export function guardInboundText(msg: InboxMessage): string {
  return PromptGuard.wrap(`inbox:${msg.platform} message`, msg.text);
}
