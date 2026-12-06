import { chromium, type Browser, type Page } from "playwright";

export interface BrowserOptions {
  headless?: boolean;
  slowMo?: number;
  timeout?: number;
  /** The Chromium binary to launch. Playwright's own download when absent. */
  executablePath?: string;
}

export class BrowserManager {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private opening: Promise<Page> | null = null;
  private options: BrowserOptions;

  constructor(options: BrowserOptions = {}) {
    this.options = options;
  }

  /**
   * The shared page, opening a browser on first use. Concurrent callers share
   * one launch, and a page that was closed (or whose browser crashed) is
   * replaced rather than handed out again.
   */
  async getPage(): Promise<Page> {
    if (this.page && !this.page.isClosed()) return this.page;
    this.opening ??= this.open().finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  private async open(): Promise<Page> {
    await this.close();
    const browser = await chromium.launch({
      headless: this.options.headless ?? true,
      slowMo: this.options.slowMo,
      ...(this.options.executablePath === undefined ? {} : { executablePath: this.options.executablePath }),
    });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(this.options.timeout ?? 10000);
      this.browser = browser;
      this.page = page;
      return page;
    } catch (error) {
      // A browser that never produced a page would otherwise be left running.
      await browser.close().catch(() => {});
      throw error;
    }
  }

  async close(): Promise<void> {
    await this.page?.close().catch(() => {});
    await this.browser?.close().catch(() => {});
    this.page = null;
    this.browser = null;
  }
}
