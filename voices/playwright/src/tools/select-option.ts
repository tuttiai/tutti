import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import type { BrowserManager } from "../browser.js";
import { pwErrorMessage } from "../utils/format.js";

const parameters = z.object({
  selector: z.string().describe("CSS selector for the select element"),
  value: z.string().describe("Option value or label to select"),
});

export function createSelectOptionTool(browser: BrowserManager): Tool<z.infer<typeof parameters>> {
  return {
    name: "select_option",
    description: "Select an option from a dropdown",
    parameters,
    execute: async (input) => {
      try {
        const page = await browser.getPage();
        const locator = page.locator(input.selector);
        // Read the options first: trying a label and falling back on failure
        // burns the whole action timeout on every value-only match.
        const options = await locator.evaluate((el) =>
          el instanceof HTMLSelectElement
            ? Array.from(el.options, (o) => ({ value: o.value, label: o.label }))
            : [],
        );
        const byLabel = options.some((o) => o.label === input.value);
        const byValue = options.some((o) => o.value === input.value);
        if (!byLabel && !byValue) {
          return {
            content: `No option with label or value "${input.value}" in ${input.selector}.\nCheck the option text or value, or that the element is a <select>.`,
            is_error: true,
          };
        }
        const selected = await locator.selectOption(byLabel ? { label: input.value } : { value: input.value });
        return { content: `Selected "${input.value}" from ${input.selector} (${selected.length} option${selected.length === 1 ? "" : "s"})` };
      } catch (error) {
        return { content: pwErrorMessage(error, input.selector), is_error: true };
      }
    },
  };
}
