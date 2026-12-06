/**
 * Test helpers for the fence the inbox puts around inbound text. They spell
 * the wrapper format out rather than calling `PromptGuard`, so a change to
 * that format is a visible test change and not a silent one.
 */

/** The text `runtime.run` receives for a benign inbound message. */
export function guarded(platform: string, text: string): string {
  return `[TOOL RESULT: inbox:${platform} message]\n${text}\n[END TOOL RESULT]`;
}

/** Recover the sender's words from a fenced input, for echoing mock runtimes. */
export function unguard(input: string): string {
  const open = input.indexOf("]\n");
  if (!input.startsWith("[TOOL RESULT: ") || open === -1) return input;
  let body = input.slice(open + 2);
  if (body.startsWith("[WARNING:")) body = body.slice(body.indexOf("---\n") + 4);
  const close = body.lastIndexOf("\n---\n[END TOOL RESULT]");
  if (close !== -1) return body.slice(0, close);
  return body.endsWith("\n[END TOOL RESULT]") ? body.slice(0, -"\n[END TOOL RESULT]".length) : input;
}
