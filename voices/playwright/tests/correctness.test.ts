import { afterEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";

const launch = vi.fn();

vi.mock("playwright", () => ({ chromium: { launch } }));

const { BrowserManager } = await import("../src/browser.js");
const { createScrollTool } = await import("../src/tools/scroll.js");
const { createGetPageContentTool } = await import("../src/tools/get-page-content.js");
const { createGetTextTool } = await import("../src/tools/get-text.js");
const { createEvaluateTool } = await import("../src/tools/evaluate.js");

const ctx: ToolContext = { session_id: "s", agent_name: "a" };

interface FakePageState {
  closed: boolean;
}

function fakeBrowser(options: { newPage?: () => Promise<unknown> } = {}): {
  browser: Record<string, unknown>;
  state: FakePageState;
  close: ReturnType<typeof vi.fn>;
} {
  const state: FakePageState = { closed: false };
  const page = {
    setDefaultTimeout: vi.fn(),
    close: vi.fn(async () => undefined),
    isClosed: () => state.closed,
  };
  const close = vi.fn(async () => undefined);
  return { browser: { newPage: options.newPage ?? (async () => page), close }, state, close };
}

afterEach(() => {
  launch.mockReset();
});

describe("BrowserManager launch handling", () => {
  it("closes the browser it launched when opening the page fails, and recovers on the next call", async () => {
    const broken = fakeBrowser({ newPage: async () => Promise.reject(new Error("newPage failed")) });
    const healthy = fakeBrowser();
    launch.mockResolvedValueOnce(broken.browser).mockResolvedValueOnce(healthy.browser);
    const manager = new BrowserManager();
    await expect(manager.getPage()).rejects.toThrow("newPage failed");
    expect(broken.close).toHaveBeenCalledTimes(1);
    await expect(manager.getPage()).resolves.toBeDefined();
    expect(launch).toHaveBeenCalledTimes(2);
  });

  it("launches one browser when two tool calls ask for the page at once", async () => {
    launch.mockImplementation(async () => {
      await Promise.resolve();
      return fakeBrowser().browser;
    });
    const manager = new BrowserManager();
    const [a, b] = await Promise.all([manager.getPage(), manager.getPage()]);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it("opens a fresh browser once the page was closed or the browser crashed", async () => {
    const first = fakeBrowser();
    const second = fakeBrowser();
    launch.mockResolvedValueOnce(first.browser).mockResolvedValueOnce(second.browser);
    const manager = new BrowserManager();
    await manager.getPage();
    first.state.closed = true;
    await manager.getPage();
    expect(launch).toHaveBeenCalledTimes(2);
    expect(first.close).toHaveBeenCalledTimes(1);
  });
});

describe("scroll", () => {
  it("builds a valid script when a negative amount is given with direction up", async () => {
    const evaluate = vi.fn(async () => undefined);
    // Safe: the scroll tool calls only `evaluate` on the page.
    const manager = { getPage: async () => ({ evaluate }) } as unknown as InstanceType<typeof BrowserManager>;
    const tool = createScrollTool(manager);
    const result = await tool.execute(tool.parameters.parse({ direction: "up", amount: -100 }), ctx);
    expect(result.is_error).toBeUndefined();
    const script = String(evaluate.mock.calls[0]?.[0]);
    expect(script).not.toContain("--");
    expect(script).toContain("-100");
  });
});

describe("page text is capped before it reaches the model", () => {
  const huge = "x".repeat(500_000);

  function managerWith(page: Record<string, unknown>): InstanceType<typeof BrowserManager> {
    // Safe: the tools under test call only the page methods supplied here.
    return { getPage: async () => page } as unknown as InstanceType<typeof BrowserManager>;
  }

  it("get_page_content", async () => {
    const tool = createGetPageContentTool(
      managerWith({
        url: () => "https://example.test/",
        title: async () => "T",
        locator: () => ({ innerText: async () => huge }),
      }),
    );
    const result = await tool.execute({}, ctx);
    expect(result.content.length).toBeLessThan(120_000);
    expect(result.content).toContain("truncated");
  });

  it("get_text", async () => {
    const tool = createGetTextTool(managerWith({ locator: () => ({ innerText: async () => huge }) }));
    const result = await tool.execute(tool.parameters.parse({ selector: "body" }), ctx);
    expect(result.content.length).toBeLessThan(120_000);
    expect(result.content).toContain("truncated");
  });

  it("evaluate", async () => {
    const tool = createEvaluateTool(managerWith({ evaluate: async () => huge }));
    const result = await tool.execute(tool.parameters.parse({ script: "document.body.innerText" }), ctx);
    expect(result.content.length).toBeLessThan(120_000);
    expect(result.content).toContain("truncated");
  });

  it("leaves short text untouched", async () => {
    const tool = createGetTextTool(managerWith({ locator: () => ({ innerText: async () => "short" }) }));
    const result = await tool.execute(tool.parameters.parse({ selector: "body" }), ctx);
    expect(result.content).toBe("short");
  });
});
