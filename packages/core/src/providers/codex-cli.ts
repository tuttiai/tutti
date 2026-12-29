import type { ChatRequest, ChatResponse, LLMProvider, StreamChunk } from "@tuttiai/types";

import { ProviderError } from "../errors.js";
import { logger } from "../logger.js";
import { SecretsManager } from "../secrets.js";
import { buildCodexArgs, CODEX_INHERITED } from "./codex-cli-args.js";
import type { CodexFiles } from "./codex-cli-args.js";
import { parseCodexRun } from "./codex-cli-result.js";
import { answerOrAskAgain, withNote } from "./cli-empty-reply.js";
import type { CliReplier } from "./cli-empty-reply.js";
import { runCli } from "./cli-process.js";
import type { CliRunner } from "./cli-process.js";
import { showMedia } from "./cli-media.js";
import {
  buildCliPrompt,
  buildCliSystemPrompt,
  buildStrictReplySchema,
  chunksOf,
  parseCliReply,
  toCliResponse,
} from "./cli-reply-protocol.js";
import { withCliWorkdir } from "./cli-workdir.js";
import type { CliWorkdir } from "./cli-workdir.js";
import type { Attachment } from "./claude-code-media.js";
import { MEDIA_LIMITS } from "./media-limits.js";

const PROVIDER = "codex-cli";
const WHO: CliReplier = { provider: PROVIDER, label: "Codex" };
const DEFAULT_TIMEOUT_MS = 600_000;
const IMAGE_EXTENSIONS = new Map([["image/png", ".png"], ["image/jpeg", ".jpg"], ["image/gif", ".gif"], ["image/webp", ".webp"]]);

/** Options for {@link CodexCliProvider}. */
export interface CodexCliProviderOptions {
  /** The CLI to run. Default `codex`, resolved on `PATH`. */
  command?: string;
  /** Kill a call that runs longer than this. Default 600000 (10 minutes). */
  timeout_ms?: number;
  /**
   * Run the CLI with `CODEX_HOME` set to this directory, where it keeps
   * `auth.json`. Absent, the server's own `CODEX_HOME` (or `~/.codex`) is used.
   */
  codex_home?: string;
  /** Replaces the process runner. For tests. */
  runner?: CliRunner;
}

/**
 * An {@link LLMProvider} that answers through a locally installed OpenAI Codex
 * CLI (`codex exec`, verified against 0.180.0), using the login that CLI holds.
 *
 * Tutti never reads, stores or forwards a credential for this provider. Sign
 * the CLI in yourself: `codex login`, or `codex login --device-auth` on a
 * headless machine (enable device-code login in ChatGPT's security settings
 * first). If `CODEX_API_KEY` is set it overrides the login and bills the API.
 *
 * **A ChatGPT login must never be copied to a second place.** Its refresh
 * token is single-use, so two copies invalidate each other. Share one
 * `CODEX_HOME` (a volume) between processes instead.
 *
 * **Terms.** OpenAI recommends API keys for automation, and ChatGPT's terms
 * apply to a ChatGPT login. This is meant for your own agents. To serve other
 * people use {@link OpenAIProvider} with an API key.
 *
 * Codex is run as a plain model: every tool, sub-agent, memory, project
 * instruction and web search is switched off (see `PLAIN_MODEL_FLAGS`, which
 * is tied to the pinned CLI version and must be re-checked on upgrade), and
 * the model answers with a JSON object enforced by `--output-schema`. The CLI
 * runs in an empty private directory with only an allowlist of the server's
 * environment, and never receives `OPENAI_API_KEY`.
 *
 * No session is reused: every call is `--ephemeral` and sends the whole
 * transcript. A reply with no text and no tool call is asked again once. Images are attached; PDFs are replaced by a note. `max_tokens`,
 * `temperature` and `stop_sequences` are ignored, and `stream()` yields the
 * reply once it is complete.
 *
 * @example
 * const score = defineScore({
 *   provider: new CodexCliProvider(),
 *   default_model: "gpt-5.4",
 *   agents: { assistant: { name: "assistant", system_prompt: "…", voices: [] } },
 * });
 */
export class CodexCliProvider implements LLMProvider {
  private readonly command: string;
  private readonly timeoutMs: number;
  private readonly runner: CliRunner;
  private readonly codexHome: string | undefined;

  constructor(options: CodexCliProviderOptions = {}) {
    this.command = options.command ?? "codex";
    this.timeoutMs = options.timeout_ms ?? DEFAULT_TIMEOUT_MS;
    this.runner = options.runner ?? ((invocation) => runCli(invocation, CODEX_INHERITED));
    this.codexHome = options.codex_home;
    if (SecretsManager.optional("CODEX_API_KEY") !== undefined) {
      logger.warn({ provider: PROVIDER }, "CODEX_API_KEY is set, so Codex will bill the API rather than a ChatGPT plan");
    }
  }

  /**
   * Answer one turn through `codex exec`.
   *
   * @param request - Messages, system prompt, tools and model for the turn.
   * @returns The reply as text and/or tool_use blocks.
   * @throws {ProviderError} When no model is set, the CLI is missing or fails, the reply is malformed, or it is empty twice.
   * @throws {AuthenticationError} When the CLI is not signed in.
   * @throws {RateLimitError} When the account's usage limit is reached.
   * @throws {RunAbortedError} When `request.signal` aborts; the process is killed.
   */
  async chat(request: ChatRequest): Promise<ChatResponse> {
    if (!request.model) {
      throw new ProviderError(
        "CodexCliProvider requires a model on ChatRequest.\nSet model on the agent or default_model on the score.",
        { provider: PROVIDER },
      );
    }
    return answerOrAskAgain(WHO, (note) => this.once(request, note));
  }

  /** One `codex exec` call, with `note` after the prompt when one is given. */
  private async once(request: ChatRequest, note?: string): Promise<ChatResponse> {
    const { shown, images } = showMedia(request.messages, MEDIA_LIMITS.openai);
    return withCliWorkdir(async (dir) => {
      const files = await writeFiles(dir, request, images);
      const run = await this.runner({
        label: "Codex",
        command: this.command,
        args: buildCodexArgs(request.model ?? "", files),
        stdin: withNote(buildCliPrompt(request, shown), note),
        timeout_ms: this.timeoutMs,
        cwd: dir.cwd,
        ...(request.signal !== undefined && { signal: request.signal }),
        ...(this.codexHome !== undefined && { env: { CODEX_HOME: this.codexHome } }),
      });
      const reply = parseCodexRun(run, this.command);
      const content = parseCliReply(reply.text, request.tools, "toolu_cx");
      if (content === undefined) {
        throw new ProviderError("Codex returned a reply that does not follow the reply protocol.", { provider: PROVIDER });
      }
      return toCliResponse("", content, reply.usage);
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

async function writeFiles(dir: CliWorkdir, request: ChatRequest, images: readonly Attachment[]): Promise<CodexFiles> {
  const paths = await Promise.all(
    images.map((a, i) => {
      const ext = IMAGE_EXTENSIONS.get(a.media.media_type) ?? ".img";
      return dir.write(`image-${String(i)}${ext}`, Buffer.from(a.media.data, "base64"));
    }),
  );
  return {
    schema: await dir.write("schema.json", buildStrictReplySchema(request)),
    instructions: await dir.write("instructions.md", buildCliSystemPrompt(request)),
    images: paths,
  };
}
