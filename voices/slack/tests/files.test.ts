import { mkdtemp, mkdir, readFile, readdir, symlink, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";

import { SlackVoice, SlackVoiceConfigSchema, SlackClientWrapper } from "../src/index.js";
import type { SlackClient, SlackClientLike, SlackFileLike, SlackMessageLike } from "../src/client.js";
import { createGetFileTool, type GetFileContext } from "../src/tools/get-file.js";
import { createGetMessageTool } from "../src/tools/get-message.js";
import { createListMessagesTool } from "../src/tools/list-messages.js";
import { createSearchMessagesTool } from "../src/tools/search-messages.js";
import { extractDocxText, MAX_DOCX_XML_BYTES } from "../src/utils/docx.js";
import { isSlackFileUrl } from "../src/utils/slack-download.js";
import { safeFileName } from "../src/utils/file-save.js";
import { makeDocx, makeZip } from "./zip.js";

const ctx: ToolContext = { session_id: "test", agent_name: "test" };
const TOKEN = "xoxb-123456789012-secret-token-value";
const FILE_URL = "https://files.slack.com/files-pri/T1-F0123ABCD/shot.png";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF = Buffer.from("%PDF-1.4 hello");

const api = {
  chat: { getPermalink: vi.fn() },
  conversations: { history: vi.fn() },
  files: { info: vi.fn() },
};

let client: SlackClient;
let fetchMock: ReturnType<typeof vi.fn>;
let dirs: string[] = [];

function slackFile(overrides: Partial<SlackFileLike> = {}): SlackFileLike {
  return { id: "F0123ABCD", name: "shot.png", mimetype: "image/png", filetype: "png", size: PNG.length, url_private_download: FILE_URL, ...overrides };
}

function respond(body: Uint8Array | string, init: ResponseInit = {}): Response {
  return new Response(typeof body === "string" ? body : new Uint8Array(body), init);
}

function tool(extra: Partial<GetFileContext> = {}): ReturnType<typeof createGetFileTool> {
  return createGetFileTool(client, { token: TOKEN, fetch: fetchMock as unknown as typeof fetch, maxBytes: 1024 * 1024, filesDir: undefined, ...extra });
}

async function run(file: SlackFileLike, body: Uint8Array | string, extra: Partial<GetFileContext> = {}, headers: Record<string, string> = {}) {
  api.files.info.mockResolvedValue({ ok: true, file });
  fetchMock.mockResolvedValue(respond(body, { status: 200, headers }));
  return tool(extra).execute({ file: file.id }, ctx);
}

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "slack-files-"));
  dirs.push(dir);
  return dir;
}

beforeEach(() => {
  vi.resetAllMocks();
  fetchMock = vi.fn();
  client = { kind: "ready", wrapper: new SlackClientWrapper(TOKEN, () => api as unknown as SlackClientLike) };
});

afterEach(async () => {
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
  dirs = [];
});

describe("attachments in message output", () => {
  const withFiles: SlackMessageLike = {
    ts: "1700000000.000100",
    user: "U1",
    text: "see attached",
    files: [slackFile(), slackFile({ id: "F0999XYZ", name: "log.txt", mimetype: "text/plain", size: 2048 })],
  };

  it("get_message lists each file's id, name, type and size", async () => {
    api.conversations.history.mockResolvedValue({ ok: true, messages: [withFiles] });
    api.chat.getPermalink.mockResolvedValue({ ok: true, permalink: "https://x" });
    const r = await createGetMessageTool(client).execute({ channel: "C1", ts: "1700000000.000100" }, ctx);
    expect(r.content).toContain("F0123ABCD · shot.png (image/png, 11 B)");
    expect(r.content).toContain("F0999XYZ · log.txt (text/plain, 2.0 KiB)");
    expect(r.content).toContain("get_file");
  });

  it("list_messages and search_messages list them too, and a message without files adds nothing", async () => {
    api.conversations.history.mockResolvedValue({ ok: true, messages: [withFiles, { ts: "1700000001.000100", user: "U2", text: "see plain" }] });
    const list = await createListMessagesTool(client).execute({ channel: "C1", limit: 10 }, ctx);
    expect(list.content).toContain("F0123ABCD");
    expect(list.content.match(/Attachments/g)).toHaveLength(1);
    const search = await createSearchMessagesTool(client).execute({ channel: "C1", query: "attached", limit: 5 }, ctx);
    expect(search.content).toContain("F0999XYZ");
  });

  it("caps the files listed per message", async () => {
    const many = Array.from({ length: 12 }, (_, i) => slackFile({ id: `F00000${String(i).padStart(2, "0")}` }));
    api.conversations.history.mockResolvedValue({ ok: true, messages: [{ ts: "1700000000.000100", files: many }] });
    const list = await createListMessagesTool(client).execute({ channel: "C1", limit: 10 }, ctx);
    expect(list.content).toContain("+2 more");
  });
});

describe("get_file by type", () => {
  it("returns an image as a media block with a text line", async () => {
    const r = await run(slackFile(), PNG);
    expect(r.is_error).toBeUndefined();
    expect(r.media).toEqual([{ type: "image", media_type: "image/png", data: PNG.toString("base64") }]);
    expect(r.content).toContain("shot.png");
    expect(fetchMock).toHaveBeenCalledWith(FILE_URL, expect.objectContaining({ headers: { Authorization: `Bearer ${TOKEN}` }, redirect: "manual" }));
  });

  it("returns a PDF as a document block", async () => {
    const r = await run(slackFile({ name: "inv.pdf", mimetype: "application/pdf", filetype: "pdf", size: PDF.length }), PDF);
    expect(r.media).toEqual([{ type: "document", media_type: "application/pdf", data: PDF.toString("base64"), name: "inv.pdf" }]);
  });

  it("returns text-like files as text, truncated", async () => {
    const csv = await run(slackFile({ name: "a.csv", mimetype: "text/csv", filetype: "csv", size: 7 }), "a,b\n1,2");
    expect(csv.content).toContain("a,b\n1,2");
    expect(csv.media).toBeUndefined();
    const big = await run(slackFile({ name: "big.log", mimetype: "text/plain", filetype: "text", size: 100_000 }), "x".repeat(100_000), { maxBytes: 200_000 });
    expect(big.content.length).toBeLessThan(41_000);
    expect(big.content).toContain("...");
  });

  it("returns a Slack post (HTML) as text without markup", async () => {
    const r = await run(slackFile({ name: "Notes", mimetype: "text/html", filetype: "space", size: 60 }), "<h1>Title</h1><script>evil()</script><p>Body &amp; more</p>");
    expect(r.content).toContain("Title");
    expect(r.content).toContain("Body & more");
    expect(r.content).not.toContain("evil");
    expect(r.content).not.toContain("<p>");
  });

  it("extracts the text of a docx", async () => {
    const docx = makeDocx("<w:p><w:r><w:t>Hello</w:t></w:r><w:tab/><w:r><w:t>world &amp; co</w:t></w:r></w:p><w:p><w:r><w:t>Second</w:t></w:r></w:p>");
    const r = await run(slackFile({ name: "r.docx", mimetype: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", filetype: "docx", size: docx.length }), docx);
    expect(r.content).toContain("Hello\tworld & co\nSecond");
  });

  it("gives metadata only for types it cannot show", async () => {
    for (const [mimetype, filetype] of [["image/heic", "heic"], ["image/svg+xml", "svg"], ["video/mp4", "mp4"], ["application/zip", "zip"]] as const) {
      const r = await run(slackFile({ mimetype, filetype }), "bytes");
      expect(r.is_error).toBeUndefined();
      expect(r.media).toBeUndefined();
      expect(r.content).toContain("cannot be shown");
    }
  });

  it("does not show bytes that disagree with the reported type", async () => {
    const r = await run(slackFile(), "<html>not a png</html>");
    expect(r.media).toBeUndefined();
    expect(r.content).toContain("do not look like");
  });

  it("flags Slack's sign-in page served in place of a file", async () => {
    const r = await run(slackFile({ name: "a.csv", mimetype: "text/csv", filetype: "csv", size: 5 }), "<html>login</html>", {}, { "content-type": "text/html" });
    expect(r.is_error).toBe(true);
    expect(r.content).toContain("files:read");
  });

  it("rejects a malformed file id", () => {
    expect(tool().parameters.safeParse({ file: "../x" }).success).toBe(false);
    expect(tool().parameters.safeParse({ file: "F0123ABCD" }).success).toBe(true);
  });
});

describe("get_file size cap", () => {
  it("refuses by files.info size without downloading", async () => {
    const r = await run(slackFile({ size: 5000 }), PNG, { maxBytes: 1000 });
    expect(r.is_error).toBe(true);
    expect(r.content).toContain("max_file_bytes");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses by Content-Length", async () => {
    const r = await run(slackFile({ size: 10 }), PNG, { maxBytes: 100 }, { "content-length": "5000" });
    expect(r.is_error).toBe(true);
  });

  it("aborts a stream that grows past the cap although files.info understated it", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(40));
      },
      cancel() {
        cancelled = true;
      },
    });
    api.files.info.mockResolvedValue({ ok: true, file: slackFile({ size: 10 }) });
    fetchMock.mockResolvedValue(new Response(stream, { status: 200 }));
    const r = await tool({ maxBytes: 100 }).execute({ file: "F0123ABCD" }, ctx);
    expect(r.is_error).toBe(true);
    expect(cancelled).toBe(true);
  });
});

describe("get_file token safety", () => {
  it("follows a redirect to a Slack host with the token", async () => {
    api.files.info.mockResolvedValue({ ok: true, file: slackFile() });
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://files-edge.slack-edge.com/x.png" } }))
      .mockResolvedValueOnce(respond(PNG, { status: 200 }));
    const r = await tool().execute({ file: "F0123ABCD" }, ctx);
    expect(r.media).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ headers: { Authorization: `Bearer ${TOKEN}` } });
  });

  it("refuses a redirect to a foreign host and never sends the token there", async () => {
    api.files.info.mockResolvedValue({ ok: true, file: slackFile() });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://evil.example/steal" } }));
    const r = await tool().execute({ file: "F0123ABCD" }, ctx);
    expect(r.is_error).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });

  it("refuses a file URL that is not on Slack, without any request", async () => {
    const r = await run(slackFile({ url_private_download: "https://files.slack.com.evil.example/x", url_private: undefined }), PNG);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(r.content).toContain("No downloadable content");
  });

  it("recognises Slack hosts strictly", () => {
    expect(isSlackFileUrl("https://files.slack.com/a")).toBe(true);
    expect(isSlackFileUrl("https://files-edge.slack-edge.com/a")).toBe(true);
    expect(isSlackFileUrl("http://files.slack.com/a")).toBe(false);
    expect(isSlackFileUrl("https://slack.com.evil.example/a")).toBe(false);
    expect(isSlackFileUrl("https://evilslack.com/a")).toBe(false);
    expect(isSlackFileUrl("https://u:p@files.slack.com/a")).toBe(false);
    expect(isSlackFileUrl("not a url")).toBe(false);
  });

  it("gives up after too many redirects", async () => {
    api.files.info.mockResolvedValue({ ok: true, file: slackFile() });
    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 302, headers: { location: FILE_URL } })));
    const r = await tool().execute({ file: "F0123ABCD" }, ctx);
    expect(r.is_error).toBe(true);
    expect(r.content).toContain("too many");
  });

  it("never puts the token in an error, even one that carries it", async () => {
    api.files.info.mockResolvedValue({ ok: true, file: slackFile() });
    fetchMock.mockRejectedValue(new Error(`connect failed with Bearer ${TOKEN}`));
    const r = await tool().execute({ file: "F0123ABCD" }, ctx);
    expect(r.is_error).toBe(true);
    expect(r.content).not.toContain(TOKEN);
  });
});

describe("get_file errors", () => {
  const slackError = (code: string, extra: object = {}): Error => Object.assign(new Error(code), { data: { error: code, ...extra } });

  it("hints files:read on missing_scope", async () => {
    api.files.info.mockRejectedValue(slackError("missing_scope"));
    const r = await tool().execute({ file: "F0123ABCD" }, ctx);
    expect(r.is_error).toBe(true);
    expect(r.content).toContain("files:read");
  });

  it("explains file_not_found", async () => {
    api.files.info.mockRejectedValue(slackError("file_not_found"));
    const r = await tool().execute({ file: "F0123ABCD" }, ctx);
    expect(r.is_error).toBe(true);
    expect(r.content).toContain("File not found");
  });

  it("reports Retry-After from files.info and from the download", async () => {
    api.files.info.mockRejectedValue(Object.assign(new Error("rl"), { code: "slack_webapi_rate_limited_error", retryAfter: 12 }));
    expect((await tool().execute({ file: "F0123ABCD" }, ctx)).content).toContain("12 seconds");
    api.files.info.mockResolvedValue({ ok: true, file: slackFile() });
    fetchMock.mockResolvedValue(new Response("slow down", { status: 429, headers: { "retry-after": "30" } }));
    expect((await tool().execute({ file: "F0123ABCD" }, ctx)).content).toContain("30 seconds");
  });

  it("maps 403, 404 and 500 downloads to fix hints", async () => {
    api.files.info.mockResolvedValue({ ok: true, file: slackFile() });
    for (const [status, text] of [[403, "files:read"], [404, "deleted"], [500, "500"]] as const) {
      fetchMock.mockResolvedValue(new Response("no", { status }));
      const r = await tool().execute({ file: "F0123ABCD" }, ctx);
      expect(r.is_error).toBe(true);
      expect(r.content).toContain(text);
    }
  });

  it("reports a missing file object and a missing client", async () => {
    api.files.info.mockResolvedValue({ ok: true });
    expect((await tool().execute({ file: "F0123ABCD" }, ctx)).is_error).toBe(true);
    const missing = createGetFileTool({ kind: "missing", message: "not configured" }, { token: undefined, fetch: fetchMock as unknown as typeof fetch, maxBytes: 1, filesDir: undefined });
    expect(await missing.execute({ file: "F0123ABCD" }, ctx)).toEqual({ content: "not configured", is_error: true });
  });
});

describe("docx extraction", () => {
  it("reads stored and deflated entries", () => {
    const xml = "<w:p><w:t>plain</w:t></w:p>";
    for (const store of [true, false]) {
      const zip = makeZip({ "word/document.xml": xml }, store);
      expect(extractDocxText(zip)).toEqual({ ok: true, text: "plain" });
    }
  });

  it("refuses a zip bomb by output cap without allocating it", () => {
    const bomb = makeZip({ "word/document.xml": "<w:t>" + "a".repeat(MAX_DOCX_XML_BYTES + 1024) + "</w:t>" });
    expect(bomb.length).toBeLessThan(100_000);
    const r = extractDocxText(bomb);
    expect(r.ok).toBe(false);
  });

  it("refuses an archive with too many entries", () => {
    const entries: Record<string, string> = {};
    for (let i = 0; i < 2100; i += 1) entries[`f${String(i)}`] = "x";
    entries["word/document.xml"] = "<w:t>x</w:t>";
    expect(extractDocxText(makeZip(entries))).toMatchObject({ ok: false, reason: expect.stringContaining("too many") });
  });

  it("refuses non-documents and damaged input without throwing", () => {
    expect(extractDocxText(makeZip({ "other.txt": "x" }))).toMatchObject({ ok: false });
    expect(extractDocxText(Buffer.from("not a zip at all"))).toMatchObject({ ok: false });
    const truncated = makeDocx("<w:p><w:t>x</w:t></w:p>").subarray(0, 40);
    expect(extractDocxText(truncated)).toMatchObject({ ok: false });
  });

  it("decodes numeric entities and drops invalid ones", () => {
    const zip = makeZip({ "word/document.xml": "<w:t>&#65;&#x42;&#0;&bogus;</w:t>" });
    expect(extractDocxText(zip)).toEqual({ ok: true, text: "AB&bogus;" });
  });
});

describe("files_dir", () => {
  it("saves under <files_dir>/slack/<id>-<name> and reports the path", async () => {
    const dir = await tempDir();
    const r = await run(slackFile({ name: "my shot (1).png" }), PNG, { filesDir: dir });
    const saved = join(dir, "slack", "F0123ABCD-my_shot_1_.png");
    expect(r.content).toContain(saved);
    expect(await readFile(saved)).toEqual(PNG);
    expect(r.media).toHaveLength(1);
  });

  it("neutralises traversal in a hostile file name", async () => {
    const dir = await tempDir();
    await run(slackFile({ name: "../../../etc/passwd" }), PNG, { filesDir: dir });
    expect(await readdir(join(dir, "slack"))).toEqual(["F0123ABCD-etc_passwd"]);
    expect(safeFileName("..")).toBe("file");
    expect(safeFileName(undefined)).toBe("file");
  });

  it("reuses an identical earlier copy and refuses to overwrite a different one", async () => {
    const dir = await tempDir();
    await run(slackFile(), PNG, { filesDir: dir });
    expect((await run(slackFile(), PNG, { filesDir: dir })).is_error).toBeUndefined();
    const target = join(dir, "slack", "F0123ABCD-shot.png");
    await writeFile(target, "different and longer");
    const r = await run(slackFile(), PNG, { filesDir: dir });
    expect(r.is_error).toBe(true);
    expect(await readFile(target, "utf8")).toBe("different and longer");
  });

  it("refuses to write through a slack/ symlink that leaves files_dir", async () => {
    const dir = await tempDir();
    const outside = await tempDir();
    await symlink(outside, join(dir, "slack"));
    const r = await run(slackFile(), PNG, { filesDir: dir });
    expect(r.is_error).toBe(true);
    expect(await readdir(outside)).toEqual([]);
  });

  it("saves nothing when files_dir is unset", async () => {
    const r = await run(slackFile(), PNG);
    expect(r.content).not.toContain("Saved to");
  });

  it("creates files_dir/slack when only files_dir exists", async () => {
    const dir = join(await tempDir(), "nested");
    await mkdir(dir);
    expect((await run(slackFile(), PNG, { filesDir: dir })).is_error).toBeUndefined();
  });
});

describe("SlackVoice contract", () => {
  it("exposes get_file next to the existing tools and needs only network by default", () => {
    const voice = new SlackVoice({ token: TOKEN });
    expect(voice.tools.map((t) => t.name)).toContain("get_file");
    expect(voice.tools).toHaveLength(12);
    expect(voice.required_permissions).toEqual(["network"]);
    expect(voice.tools.find((t) => t.name === "get_file")?.destructive).not.toBe(true);
  });

  it("declares filesystem only when files_dir is set", () => {
    expect(new SlackVoice({ token: TOKEN, files_dir: "/data/files" }).required_permissions).toEqual(["network", "filesystem"]);
  });

  it("clamps max_file_bytes to the hard maximum", async () => {
    api.files.info.mockResolvedValue({ ok: true, file: slackFile({ size: 30 * 1024 * 1024 }) });
    const voice = new SlackVoice({ token: TOKEN, max_file_bytes: 999 * 1024 * 1024, clientFactory: () => api as unknown as SlackClientLike, fetch: fetchMock as unknown as typeof fetch });
    const r = await voice.tools.find((t) => t.name === "get_file")?.execute({ file: "F0123ABCD" }, ctx);
    expect(r?.is_error).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("validates files_dir and max_file_bytes in the config schema", () => {
    expect(SlackVoiceConfigSchema.parse({ files_dir: "/d", max_file_bytes: 1000 })).toEqual({ files_dir: "/d", max_file_bytes: 1000 });
    expect(() => SlackVoiceConfigSchema.parse({ max_file_bytes: 26 * 1024 * 1024 })).toThrow();
    expect(() => SlackVoiceConfigSchema.parse({ files_dir: "" })).toThrow();
  });
});

describe("markup stripping", () => {
  const hostile = [
    "<scr<script>ipt>alert(1)</script>",
    "<<script>script>alert(1)<</script>/script>",
    "text <script",
    "text <img src=x onerror=alert(1)",
  ];

  it("leaves no tag in an HTML file however it is nested or truncated", async () => {
    for (const body of hostile) {
      const r = await run(slackFile({ name: "p", mimetype: "text/html", filetype: "space", size: body.length }), body);
      const shown = r.content.split("\n").slice(2).join("\n");
      expect(shown).not.toMatch(/<\s*\/?\s*(script|img)/i);
      expect(shown).not.toContain("<");
    }
  });

  it("leaves no tag in a docx either", () => {
    for (const body of hostile) {
      const zip = makeZip({ "word/document.xml": body });
      const r = extractDocxText(zip);
      expect(r.ok && r.text.includes("<")).toBe(false);
    }
  });

  it("decodes &amp; last, so &amp;lt;script&amp;gt; stays text and never becomes a tag", async () => {
    const body = "&amp;lt;script&amp;gt;";
    const r = await run(slackFile({ name: "p", mimetype: "text/html", filetype: "space", size: body.length }), body);
    expect(r.content).toContain("&lt;script&gt;");
    expect(r.content).not.toContain("<script");
    const zip = extractDocxText(makeZip({ "word/document.xml": `<w:t>${body}</w:t>` }));
    expect(zip).toEqual({ ok: true, text: "&lt;script&gt;" });
  });
});
