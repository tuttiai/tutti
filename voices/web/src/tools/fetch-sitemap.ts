import { z } from "zod";
import { createLogger } from "@tuttiai/core";
import type { Tool, ToolResult } from "@tuttiai/types";
import { assertSafeUrl } from "../utils/url-guard.js";
import { safeFetch } from "../utils/safe-fetch.js";
import { readBodyText } from "../utils/read-body.js";
import { cacheKey, getCached, setCached, FETCH_TTL_MS } from "../cache.js";

const logger = createLogger("tutti-web-sitemap");

const SITEMAP_TIMEOUT_MS = 10_000;

const parameters = z.object({
  url: z
    .string()
    .url()
    .describe("URL of a sitemap.xml file (or the site root — /sitemap.xml is appended)"),
});

type FetchSitemapInput = z.infer<typeof parameters>;

/** Unwrap CDATA and decode the five predefined XML entities, as sitemaps escape `&` in URLs. */
function decodeXml(raw: string): string {
  return raw
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1")
    .replace(/&(lt|gt|quot|apos|amp);/g, (_m, name: string) => XML_ENTITIES.get(name) ?? _m)
    .trim();
}

const XML_ENTITIES = new Map([["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"], ["amp", "&"]]);

/** Most URLs listed in one result, so a large sitemap cannot flood the model's context. */
const MAX_LISTED_URLS = 1_000;

/**
 * Extract `<loc>` entries from a sitemap XML string.
 *
 * Handles both `<urlset>` sitemaps and `<sitemapindex>` index files.
 * Uses a lightweight regex approach — no XML parser needed for this
 * well-defined subset.
 */
function extractUrls(xml: string): string[] {
  const matches = xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi);
  const urls: string[] = [];
  for (const m of matches) {
    const href = decodeXml(m[1] ?? "");
    if (href) urls.push(href);
  }
  return urls;
}

/**
 * Create the `fetch_sitemap` tool.
 *
 * Fetches a sitemap.xml and returns all URLs listed in it.
 */
export function createFetchSitemapTool(): Tool<FetchSitemapInput> {
  return {
    name: "fetch_sitemap",
    description:
      "Fetch a sitemap.xml and return all URLs listed in it. " +
      "If the URL doesn't end in .xml, /sitemap.xml is appended.",
    parameters,
    execute: async (input): Promise<ToolResult> => {
      let base = input.url;
      while (base.endsWith("/")) base = base.slice(0, -1);
      const raw = input.url.endsWith(".xml") ? input.url : base + "/sitemap.xml";

      const key = cacheKey("sitemap", raw);
      const cached = getCached<string[]>(key);
      if (cached) {
        return { content: formatSitemap(cached, raw, true) };
      }

      try {
        const parsed = assertSafeUrl(raw);

        const response = await safeFetch(parsed, {
          headers: { "User-Agent": "tuttiai-web/0.1" },
          signal: AbortSignal.timeout(SITEMAP_TIMEOUT_MS),
        });

        if (!response.ok) {
          return {
            content: `HTTP ${response.status} fetching ${raw}`,
            is_error: true,
          };
        }

        const body = await readBodyText(response);
        const urls = extractUrls(body);

        if (urls.length > 0) {
          setCached(key, urls, FETCH_TTL_MS);
        }

        return { content: formatSitemap(urls, raw, false) };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.warn({ url: raw, error: message }, "fetch_sitemap failed");
        return {
          content: "Failed to fetch sitemap " + raw + ": " + message,
          is_error: true,
        };
      }
    },
  };
}

function formatSitemap(urls: string[], source: string, fromCache: boolean): string {
  if (urls.length === 0) {
    return "No URLs found in " + source;
  }
  const label = fromCache ? " (cached)" : "";
  const list = urls.slice(0, MAX_LISTED_URLS).map((u, i) => `${i + 1}. ${u}`).join("\n");
  const note =
    urls.length > MAX_LISTED_URLS
      ? `\n\n[list truncated: showing ${MAX_LISTED_URLS} of ${urls.length} URLs]`
      : "";
  return `${urls.length} URLs from ${source}${label}:\n\n${list}${note}`;
}
