import { afterEach, describe, expect, it, vi } from "vitest";
import type { RealtimeSession } from "@tuttiai/realtime";
import type { WebSocket } from "ws";

import { handleInbound } from "../src/routes/realtime-bridge.js";
import { API_KEY, buildTestServer } from "./helpers.js";

const LEAKED_KEY = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";

describe("server audit fixes", () => {
  let app: Awaited<ReturnType<typeof buildTestServer>>["app"] | undefined;

  afterEach(async () => {
    vi.unstubAllEnvs();
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  describe("error handler", () => {
    it("redacts a key in the message, the stack and the context of an error response", async () => {
      vi.stubEnv("NODE_ENV", "development");
      const harness = await buildTestServer([]);
      app = harness.app;
      const err = Object.assign(new Error(`upstream said ${LEAKED_KEY}`), { context: {} });
      harness.runtime.run = () => Promise.reject(err);

      const res = await app.inject({
        method: "POST",
        url: "/run",
        headers: { authorization: `Bearer ${API_KEY}` },
        payload: { input: "hi" },
      });

      expect(res.statusCode).toBe(500);
      expect(res.body).not.toContain(LEAKED_KEY);
    });
  });

  describe("POST /run/stream", () => {
    it("redacts a key in the SSE error frame", async () => {
      const harness = await buildTestServer([]);
      app = harness.app;
      harness.runtime.run = () => Promise.reject(new Error(`upstream said ${LEAKED_KEY}`));

      const res = await app.inject({
        method: "POST",
        url: "/run/stream",
        headers: { authorization: `Bearer ${API_KEY}` },
        payload: { input: "hi" },
      });

      expect(res.body).toContain('"event":"error"');
      expect(res.body).not.toContain(LEAKED_KEY);
    });
  });

  describe("rate limit", () => {
    it("still limits a client that presents a different wrong token each time", async () => {
      ({ app } = await buildTestServer([], { rate_limit: { max: 3, timeWindow: "1 minute" } }));

      const codes: number[] = [];
      for (let i = 0; i < 6; i++) {
        const res = await app.inject({
          method: "GET",
          url: "/sessions",
          headers: { authorization: `Bearer guess-${i}` },
        });
        codes.push(res.statusCode);
      }

      expect(codes).toContain(429);
    });
  });

  describe("realtime inbound frames", () => {
    function harness(): { session: RealtimeSession; socket: WebSocket; sent: string[] } {
      const sent: string[] = [];
      const session = {
        sendAudio: vi.fn(),
        sendText: vi.fn(),
        resolveInterrupt: vi.fn(() => Promise.resolve()),
      } as unknown as RealtimeSession; // Safe: only the methods handleInbound calls are stubbed.
      const socket = { send: (s: string) => sent.push(s) } as unknown as WebSocket; // Safe: handleInbound only calls send.
      return { session, socket, sent };
    }

    it.each(["null", "42", '"text"', '{"type":"audio"}', '{"type":"text"}', '{"type":"interrupt:resolve"}'])(
      "answers %s with an error frame instead of throwing",
      (raw) => {
        const { session, socket, sent } = harness();

        expect(() => handleInbound(raw, session, socket)).not.toThrow();
        expect(sent.join("")).toContain('"type":"error"');
      },
    );
  });
});
