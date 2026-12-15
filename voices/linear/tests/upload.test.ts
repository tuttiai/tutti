import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { KEY, fakeLinear, run, voiceWith } from "./fake-linear.js";

const SLOT = {
  fileUpload: { success: true, uploadFile: { uploadUrl: "https://storage.example/put?sig=1", assetUrl: "https://uploads.linear.app/a/shot.png", headers: [{ key: "x-goog-meta", value: "m" }, { key: "Authorization", value: "evil" }] } },
};

let dir: string;
let outside: string;

beforeEach(async () => {
  const root = await mkdtemp(join(tmpdir(), "linear-voice-"));
  dir = join(root, "files");
  outside = join(root, "outside");
  await mkdir(dir);
  await mkdir(outside);
  await writeFile(join(dir, "shot.png"), "PNGDATA");
  await writeFile(join(dir, "report.pdf"), "PDFDATA");
  await writeFile(join(outside, "secret.txt"), "secret");
});

afterEach(async () => {
  await rm(join(dir, ".."), { recursive: true, force: true });
});

describe("upload_file", () => {
  it("uploads an image, PUTs the bytes with Linear's headers and no key, and returns an embed", async () => {
    const { fetch, calls } = fakeLinear({ FileUpload: SLOT });
    const result = await run(voiceWith(fetch, { files_dir: dir }), "upload_file", { path: "shot.png" });
    expect(calls[0]?.variables).toEqual({ contentType: "image/png", filename: "shot.png", size: 7 });
    const put = calls[1];
    expect(put?.op).toBe("PUT");
    expect(put?.url).toBe("https://storage.example/put?sig=1");
    expect(put?.init.method).toBe("PUT");
    expect(put?.init.redirect).toBe("error");
    expect(put?.init.headers).toMatchObject({ "content-type": "image/png", "x-goog-meta": "m" });
    expect(JSON.stringify(put?.init.headers)).not.toContain(KEY);
    expect(JSON.stringify(put?.init.headers).toLowerCase()).not.toContain("authorization");
    expect(result.content).toContain("asset_url: https://uploads.linear.app/a/shot.png");
    expect(result.content).toContain("markdown: ![shot.png](https://uploads.linear.app/a/shot.png)");
  });

  it("returns a plain link for a non-image and accepts an absolute path inside files_dir", async () => {
    const { fetch } = fakeLinear({ FileUpload: SLOT });
    const result = await run(voiceWith(fetch, { files_dir: dir }), "upload_file", { path: join(dir, "report.pdf"), filename: "Report [1].pdf" });
    expect(result.content).toContain("markdown: [Report 1.pdf](https://uploads.linear.app/a/shot.png)");
  });

  it("is disabled with a fix hint when files_dir is not set", async () => {
    const { fetch, calls } = fakeLinear({});
    const result = await run(voiceWith(fetch), "upload_file", { path: "shot.png" });
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("files_dir");
    expect(calls).toHaveLength(0);
  });

  it.each(["../outside/secret.txt", "/etc/hosts", "sub/../../outside/secret.txt"])("refuses traversal: %s", async (path) => {
    const { fetch, calls } = fakeLinear({ FileUpload: SLOT });
    const result = await run(voiceWith(fetch, { files_dir: dir }), "upload_file", { path });
    expect(result.is_error).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("refuses a symlink that escapes files_dir", async () => {
    await symlink(join(outside, "secret.txt"), join(dir, "link.txt"));
    await symlink(outside, join(dir, "linkdir"));
    const { fetch, calls } = fakeLinear({ FileUpload: SLOT });
    const voice = voiceWith(fetch, { files_dir: dir });
    expect((await run(voice, "upload_file", { path: "link.txt" })).is_error).toBe(true);
    expect((await run(voice, "upload_file", { path: "linkdir/secret.txt" })).is_error).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("refuses a file over the cap and a directory or missing file", async () => {
    const { fetch, calls } = fakeLinear({ FileUpload: SLOT });
    const voice = voiceWith(fetch, { files_dir: dir, max_upload_bytes: 5 });
    const big = await run(voice, "upload_file", { path: "shot.png" });
    expect(big.content).toContain("over this voice's 5 byte upload limit");
    await mkdir(join(dir, "folder"));
    expect((await run(voice, "upload_file", { path: "folder" })).content).toContain("not a regular file");
    expect((await run(voice, "upload_file", { path: "missing.png" })).content).toContain("Could not read");
    expect(calls).toHaveLength(0);
  });

  it("reports a refused PUT, a non-https upload address and no granted upload", async () => {
    const refused = fakeLinear({ FileUpload: SLOT });
    const failing = (url: string, init: RequestInit): Promise<Response> =>
      typeof init.body === "string" ? refused.fetch(url, init) : Promise.resolve(new Response(null, { status: 403 }));
    expect((await run(voiceWith(failing, { files_dir: dir }), "upload_file", { path: "shot.png" })).content).toContain("refused the upload (403)");

    const http = fakeLinear({ FileUpload: { fileUpload: { success: true, uploadFile: { ...SLOT.fileUpload.uploadFile, uploadUrl: "http://storage.example/x" } } } });
    expect((await run(voiceWith(http.fetch, { files_dir: dir }), "upload_file", { path: "shot.png" })).content).toContain("not https");

    const none = fakeLinear({ FileUpload: { fileUpload: { success: false, uploadFile: null } } });
    expect((await run(voiceWith(none.fetch, { files_dir: dir }), "upload_file", { path: "shot.png" })).content).toContain("did not grant");

    const down = (url: string, init: RequestInit): Promise<Response> =>
      typeof init.body === "string" ? refused.fetch(url, init) : Promise.reject(new Error(`boom ${KEY}`));
    const lost = await run(voiceWith(down, { files_dir: dir }), "upload_file", { path: "shot.png" });
    expect(lost.content).toContain("did not reach the file store");
    expect(lost.content).not.toContain(KEY);
  });
});
