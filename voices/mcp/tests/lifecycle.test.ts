import { describe, it, expect, vi, afterEach } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client";
import { InMemoryMcpVoice, plainServer, toolContext } from "./helpers/in-memory.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("McpVoice lifecycle", () => {
  it("closes the connection when tool discovery fails during setup", async () => {
    const close = vi.spyOn(Client.prototype, "close");
    vi.spyOn(Client.prototype, "listTools").mockRejectedValue(new Error("list failed"));
    const voice = new InMemoryMcpVoice(plainServer());

    await expect(voice.setup(toolContext)).rejects.toThrow("list failed");

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("resets its state even when closing the client throws", async () => {
    const voice = new InMemoryMcpVoice(plainServer());
    await voice.setup(toolContext);
    vi.spyOn(Client.prototype, "close").mockRejectedValue(new Error("close failed"));

    await expect(voice.teardown()).rejects.toThrow("close failed");

    expect(voice.tools).toEqual([]);
  });
});
