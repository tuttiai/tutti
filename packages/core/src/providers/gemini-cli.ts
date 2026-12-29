import type { ChatRequest, ChatResponse, LLMProvider, StreamChunk } from "@tuttiai/types";

import { ProviderError } from "../errors.js";
import { answerOrAskAgain, withNote } from "./cli-empty-reply.js";
import type { CliReplier } from "./cli-empty-reply.js";
import { runCli } from "./cli-process.js";
import type { CliRunner } from "./cli-process.js";
import { showMedia } from "./cli-media.js";
import { buildCliPrompt, buildCliSystemPrompt, chunksOf, parseCliReply, toCliResponse } from "./cli-reply-protocol.js";
import { withCliWorkdir } from "./cli-workdir.js";
import { buildGeminiArgs } from "./gemini-cli-args.js";
import { defaultGeminiHome, GEMINI_INHERITED, prepareGeminiHome } from "./gemini-cli-home.js";
import { parseGeminiRun } from "./gemini-cli-result.js";

const PROVIDER = "gemini-cli";
const WHO: CliReplier = { provider: PROVIDER, label: "Gemini CLI" };
const DEFAULT_TIMEOUT_MS = 600_000;

/** Options for {@link GeminiCliProvider}. */
export interface GeminiCliProviderOptions {
  /** The CLI to run. Default `gemini`, resolved on `PATH`. */
  command?: string;
  /** Kill a call that runs longer than this. Default 600000 (10 minutes). */
  timeout_ms?: number;
  /**
   * The directory used as the CLI's `GEMINI_CLI_HOME` (the parent of `.gemini/`).
   * The provider owns it: it writes its own `.gemini/settings.json` there, so
   * never point it at a real home. Default `~/.tutti/gemini-cli`.
   */
  home?: string;
  /** Replaces the process runner. For tests. */
  runner?: CliRunner;
}

/**
 * An {@link LLMProvider} that answers through a locally installed Google
 * Gemini CLI (`gemini -o json`, verified against 0.74.1), using the Google
 * login that CLI holds.
 *
 * **Terms warning: your Google account is at risk.** Google's Gemini CLI terms
 * (https://geminicli.com/docs/resources/tos-privacy/, dated 10 April 2026) say
 * that reaching the service "using third-party software, tools, or services"
 * is "a violation of applicable terms and policies" and "may be grounds for
 * suspension or termination of your account". Driving the CLI's Google login
 * from Tutti is exactly that, so you accept the risk to your account. For a
 * safe route use {@link GeminiProvider} with an API key.
 *
 * Sign in once, interactively, with the provider's home: `GEMINI_CLI_HOME=<home> gemini`
 * (default home `~/.tutti/gemini-cli`). The login is `<home>/.gemini/oauth_creds.json`;
 * there is no device-code flow, so on a server copy that file in or share the home.
 *
 * The provider owns `home`, always sets `GEMINI_CLI_HOME` for the child and never
 * inherits the server's, so a real `~/.gemini/settings.json` is never overwritten.
 * Every tool, MCP server, hook, skill and context file is switched off, the CLI
 * runs in an empty private directory, and only an allowlist of the server's
 * environment reaches it: the API-key, Vertex and credential variables that would
 * switch its authentication are left behind.
 *
 * Limits: the CLI cannot enforce a reply format, so the protocol is in the system
 * prompt and a reply that does not follow it fails the call (the runner retries).
 * Images and PDFs do not work headless and are replaced by a note. No session is
 * reused: every call sends the whole transcript. A reply with no text and no
 * tool call is asked again once. `max_tokens`, `temperature` and
 * `stop_sequences` are ignored, and `stream()` yields the reply once complete.
 *
 * @example
 * const score = defineScore({
 *   provider: new GeminiCliProvider({ home: "/login" }),
 *   default_model: "gemini-2.5-pro",
 *   agents: { assistant: { name: "assistant", system_prompt: "…", voices: [] } },
 * });
 */
export class GeminiCliProvider implements LLMProvider {
  private readonly command: string;
  private readonly timeoutMs: number;
  private readonly home: string;
  private readonly runner: CliRunner;

  constructor(options: GeminiCliProviderOptions = {}) {
    this.command = options.command ?? "gemini";
    this.timeoutMs = options.timeout_ms ?? DEFAULT_TIMEOUT_MS;
    this.home = options.home ?? defaultGeminiHome();
    this.runner = options.runner ?? ((invocation) => runCli(invocation, GEMINI_INHERITED));
  }

  /**
   * Answer one turn through `gemini -o json`.
   *
   * @param request - Messages, system prompt, tools and model for the turn.
   * @returns The reply as text and/or tool_use blocks.
   * @throws {ProviderError} When no model is set, the CLI is missing or fails, the reply does not follow the protocol, or it is empty twice.
   * @throws {AuthenticationError} When the CLI has no usable Google login.
   * @throws {RateLimitError} When the quota is exhausted.
   * @throws {RunAbortedError} When `request.signal` aborts; the process is killed.
   */
  async chat(request: ChatRequest): Promise<ChatResponse> {
    if (!request.model) {
      throw new ProviderError(
        "GeminiCliProvider requires a model on ChatRequest.\nSet model on the agent or default_model on the score.",
        { provider: PROVIDER },
      );
    }
    const model = request.model;
    return answerOrAskAgain(WHO, (note) => this.once(request, model, note));
  }

  /** One `gemini` call, with `note` after the prompt when one is given. */
  private async once(request: ChatRequest, model: string, note?: string): Promise<ChatResponse> {
    const { policy } = await prepareGeminiHome(this.home);
    return withCliWorkdir(async (dir) => {
      const system = await dir.write("system.md", buildCliSystemPrompt(request));
      const run = await this.runner({
        label: "Gemini CLI",
        command: this.command,
        args: buildGeminiArgs(model, policy),
        stdin: withNote(buildCliPrompt(request, showMedia(request.messages, undefined).shown), note),
        timeout_ms: this.timeoutMs,
        cwd: dir.cwd,
        ...(request.signal !== undefined && { signal: request.signal }),
        env: { GEMINI_CLI_HOME: this.home, GEMINI_SYSTEM_MD: system, GEMINI_CLI_TRUST_WORKSPACE: "true" },
      });
      const reply = parseGeminiRun(run, this.command);
      const content = parseCliReply(reply.text, request.tools, "toolu_gm");
      if (content === undefined) {
        throw new ProviderError("Gemini CLI returned a reply that did not follow the reply protocol.", { provider: PROVIDER });
      }
      return toCliResponse(reply.id, content, reply.usage);
    });
  }

  /**
   * Streaming interface over {@link chat}. The CLI's reply arrives whole, so
   * the text is yielded in a single chunk.
   *
   * @param request - Messages, system prompt, tools and model for the turn.
   * @returns Text, then each tool call, then usage.
   */
  async *stream(request: ChatRequest): AsyncGenerator<StreamChunk> {
    yield* chunksOf(await this.chat(request));
  }
}
