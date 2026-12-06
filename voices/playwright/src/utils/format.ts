/** Extract a short, human-readable error message from a Playwright error. */
export function pwErrorMessage(error: unknown, context?: string): string {
  const where = context ? ` (${context})` : "";
  if (error instanceof Error) {
    // Playwright errors often have verbose messages — take the first line
    const firstLine = error.message.split("\n")[0];
    return `Browser error${where}: ${firstLine}`;
  }
  return `Browser error${where}: ${String(error)}`;
}

/** Most characters of page text returned to the model from one tool call. */
export const MAX_TEXT_CHARS = 100_000;

/** Cut `text` to {@link MAX_TEXT_CHARS}, appending a marker saying how much was dropped. */
export function capText(text: string, max = MAX_TEXT_CHARS): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n\n[truncated: ${text.length - max} more characters not shown]`;
}
