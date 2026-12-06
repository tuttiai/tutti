import { afterAll, afterEach, describe, it, expect, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";
import { createFakePage } from "./mocks/fake-page.js";

// The launcher is mocked so no test needs a Chromium binary: Playwright's
// real browser is only an output boundary here, and each tool's own logic
// (arguments, formatting, error mapping) is what these tests cover.
const launch = vi.fn();
vi.mock("playwright", () => ({ chromium: { launch } }));

const { PlaywrightVoice } = await import("../src/index.js");
const { BrowserManager } = await import("../src/browser.js");
const { createNavigateTool } = await import("../src/tools/navigate.js");
const { createScreenshotTool } = await import("../src/tools/screenshot.js");
const { createGetTextTool } = await import("../src/tools/get-text.js");
const { createGetPageContentTool } = await import("../src/tools/get-page-content.js");
const { createCheckElementTool } = await import("../src/tools/check-element.js");
const { createGetAttributeTool } = await import("../src/tools/get-attribute.js");
const { createEvaluateTool } = await import("../src/tools/evaluate.js");
const { createScrollTool } = await import("../src/tools/scroll.js");

const ctx: ToolContext = { session_id: "test", agent_name: "test" };
const TEST_URL = "https://example.test/";

const browser = new BrowserManager({ headless: true });

launch.mockImplementation(async () => ({
  newPage: async () => createFakePage(),
  close: async () => undefined,
}));

afterAll(async () => {
  await browser.close();
});

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// PlaywrightVoice
// ---------------------------------------------------------------------------

describe("PlaywrightVoice", () => {
  it("implements Voice with 12 tools", () => {
    const voice = new PlaywrightVoice();
    expect(voice.name).toBe("playwright");
    expect(voice.tools).toHaveLength(12);
    const names = voice.tools.map((t) => t.name);
    expect(names).toEqual([
      "navigate",
      "click",
      "type",
      "screenshot",
      "get_text",
      "get_page_content",
      "wait_for",
      "select_option",
      "check_element",
      "scroll",
      "evaluate",
      "get_attribute",
    ]);
  });

  it("has a teardown method", () => {
    const voice = new PlaywrightVoice();
    expect(typeof voice.teardown).toBe("function");
  });
});

describe("navigate", () => {
  it("navigates to a URL and returns title", async () => {
    const tool = createNavigateTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ url: TEST_URL }),
      ctx,
    );

    expect(result.is_error).toBeUndefined();
    expect(result.content).toContain("Test Page");
  });

  function navigateWith(response: { status: () => number } | null): ReturnType<typeof createNavigateTool> {
    // Safe: navigate calls only goto, title and url on the page.
    const page = { goto: async () => response, title: async () => "T", url: () => "https://example.com/x" };
    return createNavigateTool({ getPage: async () => page } as unknown as typeof browser);
  }

  it.each([[200, "HTTP status: 200"], [301, "HTTP status: 301"]])("reports status %i without an error note", async (status, line) => {
    const tool = navigateWith({ status: () => status });
    const result = await tool.execute(tool.parameters.parse({ url: TEST_URL }), ctx);
    expect(result.is_error).toBeUndefined();
    expect(result.content).toBe(`Navigated to https://example.com/x\nTitle: T\n${line}`);
  });

  it.each([[404, "client error"], [500, "server error"]])("says so on %i but stays a success", async (status, kind) => {
    const tool = navigateWith({ status: () => status });
    const result = await tool.execute(tool.parameters.parse({ url: TEST_URL }), ctx);
    expect(result.is_error).toBeUndefined();
    expect(result.content).toContain(`HTTP status: ${status} (${kind}`);
    expect(result.content).toContain("Title: T");
  });

  it("omits the status line when there is no response", async () => {
    const tool = navigateWith(null);
    const result = await tool.execute(tool.parameters.parse({ url: TEST_URL }), ctx);
    expect(result.content).toBe("Navigated to https://example.com/x\nTitle: T");
  });
});

describe("get_text", () => {
  it("gets text content of an element", async () => {
    const tool = createGetTextTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ selector: "#heading" }),
      ctx,
    );

    expect(result.content).toBe("Hello Tutti");
  });

  it("gets text from all matching elements", async () => {
    const tool = createGetTextTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ selector: "h1, p.info", all: true }),
      ctx,
    );

    expect(result.content).toContain("Hello Tutti");
    expect(result.content).toContain("This is a test page.");
  });
});

describe("get_page_content", () => {
  it("returns URL, title, and body text", async () => {
    const tool = createGetPageContentTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({}),
      ctx,
    );

    expect(result.content).toContain("Title: Test Page");
    expect(result.content).toContain("Hello Tutti");
    expect(result.content).toContain("This is a test page.");
  });
});

describe("check_element", () => {
  it("returns element properties when found", async () => {
    const tool = createCheckElementTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ selector: "#heading" }),
      ctx,
    );

    expect(result.content).toContain("Element: <h1>");
    expect(result.content).toContain("Exists: true");
    expect(result.content).toContain("Visible: true");
    expect(result.content).toContain("Hello Tutti");
  });

  it("reports when element is not found", async () => {
    const tool = createCheckElementTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ selector: "#nonexistent" }),
      ctx,
    );

    expect(result.content).toContain("not found");
  });
});

describe("get_attribute", () => {
  it("returns an attribute value", async () => {
    const tool = createGetAttributeTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ selector: "#link", attribute: "href" }),
      ctx,
    );

    expect(result.content).toBe("https://tutti-ai.com");
  });

  it("reports missing attribute", async () => {
    const tool = createGetAttributeTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ selector: "#heading", attribute: "href" }),
      ctx,
    );

    expect(result.content).toContain("does not have attribute");
  });
});

describe("evaluate", () => {
  it("executes JS and returns the result", async () => {
    const tool = createEvaluateTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ script: "document.title" }),
      ctx,
    );

    expect(result.content).toBe("Test Page");
  });

  it("handles object return values", async () => {
    const tool = createEvaluateTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ script: "({ x: 1, y: 2 })" }),
      ctx,
    );

    expect(result.content).toContain('"x": 1');
    expect(result.content).toContain('"y": 2');
  });
});

describe("scroll", () => {
  it("scrolls without error", async () => {
    const tool = createScrollTool(browser);
    const result = await tool.execute(
      tool.parameters.parse({ direction: "down" }),
      ctx,
    );

    expect(result.is_error).toBeUndefined();
    expect(result.content).toContain("Scrolled down");
  });
});

describe("screenshot", () => {
  it("asks the page for a screenshot at the given path", async () => {
    const path = "/tmp/tutti-pw-test.png";
    const tool = createScreenshotTool(browser);
    const result = await tool.execute(tool.parameters.parse({ path }), ctx);

    expect(result.is_error).toBeUndefined();
    expect(result.content).toContain("Screenshot saved");
    expect(result.content).toContain("1280x720");
    const page = await browser.getPage();
    expect(page.screenshot).toHaveBeenCalledWith(expect.objectContaining({ path }));
  });
});
