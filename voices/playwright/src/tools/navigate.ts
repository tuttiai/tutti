import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import type { BrowserManager } from "../browser.js";
import { pwErrorMessage } from "../utils/format.js";
import { UrlSanitizer } from "../utils/sanitize.js";

const parameters = z.object({
  url: z.string().url().describe("Full URL including protocol"),
  wait_until: z
    .enum(["load", "domcontentloaded", "networkidle"])
    .default("load")
    .describe("When to consider navigation complete"),
});

/** Label 4xx and 5xx statuses so the caller knows the page is an error page. */
function statusNote(status: number): string {
  if (status >= 500) return " (server error: the page loaded but the request failed)";
  if (status >= 400) return " (client error: the page loaded but the request failed)";
  return "";
}

export function createNavigateTool(browser: BrowserManager): Tool<z.infer<typeof parameters>> {
  return {
    name: "navigate",
    description: "Navigate the browser to a URL",
    parameters,
    execute: async (input) => {
      try {
        UrlSanitizer.validate(input.url);
        const page = await browser.getPage();
        const response = await page.goto(input.url, { waitUntil: input.wait_until });
        const title = await page.title();
        const finalUrl = page.url();
        const status = response?.status();
        const statusLine = status === undefined ? "" : `\nHTTP status: ${status}${statusNote(status)}`;
        return { content: `Navigated to ${finalUrl}\nTitle: ${title}${statusLine}` };
      } catch (error) {
        return { content: pwErrorMessage(error, input.url), is_error: true };
      }
    },
  };
}
