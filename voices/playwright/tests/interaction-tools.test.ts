import { describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";
import type { BrowserManager } from "../src/browser.js";
import { createClickTool } from "../src/tools/click.js";
import { createTypeTool } from "../src/tools/type.js";
import { createSelectOptionTool } from "../src/tools/select-option.js";
import { createWaitForTool } from "../src/tools/wait-for.js";
import { createScreenshotTool } from "../src/tools/screenshot.js";
import { createScrollTool } from "../src/tools/scroll.js";
import { createCheckElementTool } from "../src/tools/check-element.js";
import { capText, pwErrorMessage } from "../src/utils/format.js";

const ctx: ToolContext = { session_id: "s", agent_name: "a" };

function managerFor(page: Record<string, unknown>): BrowserManager {
  // Safe: each tool under test calls only the page methods supplied by its test.
  return { getPage: async () => page } as unknown as BrowserManager;
}

describe("click", () => {
  it("waits for the element, clicks it and reports its tag and label", async () => {
    const locator = {
      waitFor: vi.fn(async () => undefined),
      click: vi.fn(async () => undefined),
      evaluate: vi.fn(async () => "button"),
      innerText: vi.fn(async () => "Buy now"),
    };
    const tool = createClickTool(managerFor({ locator: () => locator }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#buy" }), ctx);
    expect(result.content).toBe('Clicked <button> "Buy now"');
    expect(locator.waitFor).toHaveBeenCalledWith({ state: "visible" });
  });

  it("returns the failure instead of throwing", async () => {
    const locator = { waitFor: async () => Promise.reject(new Error("Timeout 10000ms exceeded\nlog line")) };
    const tool = createClickTool(managerFor({ locator: () => locator }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#gone" }), ctx);
    expect(result.is_error).toBe(true);
    expect(result.content).toBe("Browser error (#gone): Timeout 10000ms exceeded");
  });
});

describe("type", () => {
  it("clears first by default, then fills", async () => {
    const locator = { waitFor: vi.fn(async () => undefined), clear: vi.fn(async () => undefined), fill: vi.fn(async () => undefined) };
    const tool = createTypeTool(managerFor({ locator: () => locator }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#q", text: "hello" }), ctx);
    expect(locator.clear).toHaveBeenCalledTimes(1);
    expect(locator.fill).toHaveBeenCalledWith("hello");
    expect(result.is_error).toBeUndefined();
  });

  it("reports the selector and character count, never the typed text", async () => {
    const locator = { waitFor: async () => undefined, clear: async () => undefined, fill: vi.fn(async () => undefined) };
    const tool = createTypeTool(managerFor({ locator: () => locator }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#password", text: "hunter2-secret" }), ctx);
    expect(result.content).toBe("Typed 14 characters into #password");
    expect(result.content).not.toContain("hunter2");
    expect(locator.fill).toHaveBeenCalledWith("hunter2-secret");
    const single = await tool.execute(tool.parameters.parse({ selector: "#q", text: "x" }), ctx);
    expect(single.content).toBe("Typed 1 character into #q");
  });

  it("does not clear when clear_first is false, and reports a fill failure", async () => {
    const locator = {
      waitFor: async () => undefined,
      clear: vi.fn(async () => undefined),
      fill: async () => Promise.reject(new Error("not editable")),
    };
    const tool = createTypeTool(managerFor({ locator: () => locator }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#q", text: "x", clear_first: false }), ctx);
    expect(locator.clear).not.toHaveBeenCalled();
    expect(result.is_error).toBe(true);
  });
});

describe("select_option", () => {
  const options = [
    { value: "a", label: "Apple" },
    { value: "banana", label: "Banana" },
  ];

  function selectLocator(selectOption: ReturnType<typeof vi.fn>): Record<string, unknown> {
    return { evaluate: vi.fn(async () => options), selectOption };
  }

  it("selects by label", async () => {
    const selectOption = vi.fn(async () => ["a"]);
    const tool = createSelectOptionTool(managerFor({ locator: () => selectLocator(selectOption) }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#s", value: "Apple" }), ctx);
    expect(selectOption).toHaveBeenCalledTimes(1);
    expect(selectOption).toHaveBeenCalledWith({ label: "Apple" });
    expect(result.content).toBe('Selected "Apple" from #s (1 option)');
  });

  it("selects by value in a single call, without a failed label attempt first", async () => {
    const selectOption = vi.fn(async () => ["banana", "banana"]);
    const tool = createSelectOptionTool(managerFor({ locator: () => selectLocator(selectOption) }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#s", value: "banana" }), ctx);
    expect(selectOption).toHaveBeenCalledTimes(1);
    expect(selectOption).toHaveBeenCalledWith({ value: "banana" });
    expect(result.content).toContain("(2 options)");
  });

  it("prefers the label when a label and a value both match", async () => {
    const selectOption = vi.fn(async () => ["a"]);
    const tool = createSelectOptionTool(
      managerFor({
        locator: () => ({
          evaluate: async () => [
            { value: "x", label: "y" },
            { value: "y", label: "z" },
          ],
          selectOption,
        }),
      }),
    );
    await tool.execute(tool.parameters.parse({ selector: "#s", value: "y" }), ctx);
    expect(selectOption).toHaveBeenCalledWith({ label: "y" });
  });

  it("returns an error without selecting when neither label nor value matches", async () => {
    const selectOption = vi.fn(async () => ["a"]);
    const tool = createSelectOptionTool(managerFor({ locator: () => selectLocator(selectOption) }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#s", value: "zzz" }), ctx);
    expect(result.is_error).toBe(true);
    expect(result.content).toContain('No option with label or value "zzz"');
    expect(selectOption).not.toHaveBeenCalled();
  });

  it("returns the failure instead of throwing when the element cannot be read", async () => {
    const locator = { evaluate: async () => Promise.reject(new Error("Timeout 10000ms exceeded")) };
    const tool = createSelectOptionTool(managerFor({ locator: () => locator }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#s", value: "a" }), ctx);
    expect(result.is_error).toBe(true);
    expect(result.content).toBe("Browser error (#s): Timeout 10000ms exceeded");
  });
});

describe("wait_for", () => {
  it("waits on a selector in the requested state", async () => {
    const waitFor = vi.fn(async () => undefined);
    const tool = createWaitForTool(managerFor({ locator: () => ({ waitFor }) }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#x", state: "hidden", timeout: 1000 }), ctx);
    expect(waitFor).toHaveBeenCalledWith({ state: "hidden", timeout: 1000 });
    expect(result.content).toBe('Element "#x" is now hidden');
  });

  it("waits for the timeout when there is no selector", async () => {
    const waitForTimeout = vi.fn(async () => undefined);
    const tool = createWaitForTool(managerFor({ waitForTimeout }));
    const result = await tool.execute(tool.parameters.parse({ timeout: 250 }), ctx);
    expect(waitForTimeout).toHaveBeenCalledWith(250);
    expect(result.content).toBe("Waited 250ms");
  });

  it("reports a timeout as an error", async () => {
    const waitFor = async (): Promise<void> => Promise.reject(new Error("Timeout"));
    const tool = createWaitForTool(managerFor({ locator: () => ({ waitFor }) }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#x" }), ctx);
    expect(result.is_error).toBe(true);
  });
});

describe("screenshot", () => {
  it("captures an element and reports its size", async () => {
    const locator = { screenshot: vi.fn(async () => Buffer.alloc(0)), boundingBox: async () => ({ x: 0, y: 0, width: 10.4, height: 20.6 }) };
    const tool = createScreenshotTool(managerFor({ locator: () => locator }));
    const result = await tool.execute(tool.parameters.parse({ path: "a.png", selector: "#e" }), ctx);
    expect(result.content).toBe('Screenshot of "#e" saved to a.png (10x21)');
  });

  it("reports an error when capturing fails", async () => {
    const page = { screenshot: async () => Promise.reject(new Error("closed")), viewportSize: () => null };
    const tool = createScreenshotTool(managerFor(page));
    const result = await tool.execute(tool.parameters.parse({ path: "a.png" }), ctx);
    expect(result.is_error).toBe(true);
  });

  it("reports unknown dimensions without a viewport", async () => {
    const page = { screenshot: async () => Buffer.alloc(0), viewportSize: () => null };
    const tool = createScreenshotTool(managerFor(page));
    const result = await tool.execute(tool.parameters.parse({ path: "a.png" }), ctx);
    expect(result.content).toContain("(unknown)");
  });
});

describe("scroll", () => {
  it.each([
    ["down", undefined, "window.scrollBy(0, 500)"],
    ["top", undefined, "window.scrollTo(0, 0)"],
    ["bottom", undefined, "window.scrollTo(0, document.body.scrollHeight)"],
    ["bottom", "#list", 'const el = document.querySelector("#list"); el.scrollTo(0, el.scrollHeight)'],
  ] as const)("%s on %s", async (direction, selector, expected) => {
    const evaluate = vi.fn(async () => undefined);
    const tool = createScrollTool(managerFor({ evaluate }));
    await tool.execute(tool.parameters.parse({ direction, ...(selector ? { selector } : {}) }), ctx);
    expect(evaluate).toHaveBeenCalledWith(expected);
  });

  it("returns an error when the script fails", async () => {
    const tool = createScrollTool(managerFor({ evaluate: async () => Promise.reject(new Error("boom")) }));
    const result = await tool.execute(tool.parameters.parse({ direction: "down" }), ctx);
    expect(result.is_error).toBe(true);
  });
});

describe("check_element", () => {
  it("says so when nothing matches", async () => {
    const tool = createCheckElementTool(managerFor({ locator: () => ({ count: async () => 0 }) }));
    const result = await tool.execute(tool.parameters.parse({ selector: "#none" }), ctx);
    expect(result.content).toBe('Element "#none" not found on the page');
  });

  it("returns an error when the lookup fails", async () => {
    const tool = createCheckElementTool(managerFor({ locator: () => ({ count: async () => Promise.reject(new Error("bad selector")) }) }));
    const result = await tool.execute(tool.parameters.parse({ selector: "<<" }), ctx);
    expect(result.is_error).toBe(true);
  });
});

describe("format helpers", () => {
  it("pwErrorMessage handles a non-Error value and a missing context", () => {
    expect(pwErrorMessage("plain")).toBe("Browser error: plain");
  });

  it("capText keeps the head and says how much was dropped", () => {
    expect(capText("abcdef", 3)).toBe("abc\n\n[truncated: 3 more characters not shown]");
  });
});
