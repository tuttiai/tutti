import { describe, it, expect, afterEach, vi } from "vitest";

// Key-shaped string that SecretsManager.redact already matches (Anthropic pattern).
const FAKE_KEY = "sk-ant-" + "a".repeat(30);

vi.mock("../../src/logger.js", () => ({ logger: { error: vi.fn() } }));

const { openRegistryPR } = await import("../../src/commands/publish.js");

const registryFile = {
  content: Buffer.from(JSON.stringify({ official: [], community: [] })).toString("base64"),
  sha: "filesha",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("openRegistryPR", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stops before the file update and the PR when the branch cannot be created", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(registryFile))
      .mockResolvedValueOnce(json({ object: { sha: "mainsha" } }))
      .mockResolvedValueOnce(json({ message: "Reference already exists " + FAKE_KEY }, 422));
    vi.stubGlobal("fetch", fetchMock);

    const failure = await openRegistryPR("@acme/voice", "1.0.0", "A voice", "ghp_token").catch(
      (err: unknown) => err,
    );

    expect(failure).toBeInstanceOf(Error);
    expect(String((failure as Error).message)).toContain("422");
    expect(String((failure as Error).message)).not.toContain(FAKE_KEY);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("stops before the PR when the registry file update is rejected", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(registryFile))
      .mockResolvedValueOnce(json({ object: { sha: "mainsha" } }))
      .mockResolvedValueOnce(json({}, 201))
      .mockResolvedValueOnce(json({ message: "Conflict" }, 409));
    vi.stubGlobal("fetch", fetchMock);

    await expect(openRegistryPR("@acme/voice", "1.0.0", "A voice", "ghp_token")).rejects.toThrow("409");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("gives every GitHub request a timeout", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(registryFile))
      .mockResolvedValueOnce(json({ object: { sha: "mainsha" } }))
      .mockResolvedValueOnce(json({}, 201))
      .mockResolvedValueOnce(json({}, 200))
      .mockResolvedValueOnce(json({ html_url: "https://github.com/tuttiai/voices/pull/1" }, 201));
    vi.stubGlobal("fetch", fetchMock);

    await openRegistryPR("@acme/voice", "1.0.0", "A voice", "ghp_token");

    expect(fetchMock).toHaveBeenCalledTimes(5);
    for (const call of fetchMock.mock.calls) {
      const init = call[1] as { signal?: AbortSignal } | undefined;
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
  });
});
