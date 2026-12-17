import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";

import type { ChatRequest, ChatResponse, LLMProvider, StreamChunk } from "@tuttiai/types";

import { ProviderError } from "../errors.js";
import { logger } from "../logger.js";
import { SecretsManager } from "../secrets.js";
import { addUsage } from "../usage.js";
import { runClaudeCode } from "./claude-code-process.js";
import type { ClaudeCodeRunner, ClaudeCodeRunResult } from "./claude-code-process.js";
import { attachMedia, buildStreamInput, resultLine } from "./claude-code-media.js";
import type { Attachment } from "./claude-code-media.js";
import { buildArgs } from "./claude-code-args.js";
import { buildDeltaPrompt, buildPrompt, EMPTY_REPLY_RETRY } from "./claude-code-protocol.js";
import type { ClaudeCodeResult } from "./claude-code-protocol.js";
import { isMissingSession, parseResult, toResponse } from "./claude-code-result.js";
import { ClaudeCodeSessions } from "./claude-code-sessions.js";
import type { SessionResume } from "./claude-code-sessions.js";

const PROVIDER = "claude-code";
const DEFAULT_TIMEOUT_MS = 600_000;

/** Options for {@link ClaudeCodeProvider}. */
export interface ClaudeCodeProviderOptions {
  /** The CLI to run. Default `claude`, resolved on `PATH`. */
  command?: string;
  /** Kill a call that runs longer than this. Default 600000 (10 minutes). */
  timeout_ms?: number;
  /** Working directory for the CLI. Default the OS temp directory. */
  cwd?: string;
  /**
   * Resume the Claude Code session that already holds a conversation, sending
   * only the messages added since, so its prompt cache is read rather than
   * rewritten every turn. Default true. Sessions are then kept as files under
   * the CLI's own `~/.claude/projects`, as an interactive session's are; set
   * false to keep nothing on disk and send the whole transcript every call.
   */
  reuse_sessions?: boolean;
  /**
   * Keep the map from each conversation to its Claude Code session in this
   * file, so a restarted process still resumes the conversations it served.
   * Pair it with a `CLAUDE_CONFIG_DIR` that also survives the restart, since
   * that is where the CLI keeps the sessions themselves. Ignored when
   * `reuse_sessions` is false. Absent, the map lives in memory only.
   */
  sessions_file?: string;
  /**
   * Run the CLI with `CLAUDE_CONFIG_DIR` set to this directory, which is
   * where it keeps its login state, settings and session files. Absent, the
   * CLI uses the server's own `CLAUDE_CONFIG_DIR`, which is on the short list
   * of variables it inherits, or `~/.claude`.
   */
  config_dir?: string;
  /** Replaces the process runner. For tests. */
  runner?: ClaudeCodeRunner;
}

/**
 * An {@link LLMProvider} that answers through a locally installed Claude Code
 * CLI (`claude -p`), using whatever login that CLI already holds.
 *
 * Tutti never reads, stores or forwards a credential for this provider. Sign
 * the CLI in yourself: `claude` then `/login`, or set `CLAUDE_CODE_OAUTH_TOKEN`
 * from `claude setup-token`. If `ANTHROPIC_API_KEY` is set, Claude Code uses
 * it instead and bills the API.
 *
 * The CLI inherits only an allowlist of the server's environment: paths,
 * locale, proxy and TLS settings, and its own login and config variables.
 *
 * Meant for running your own agents on your own machine. Serving other
 * people through a personal Claude subscription is not permitted by
 * Anthropic's terms; use {@link AnthropicProvider} with an API key for that.
 *
 * Every Claude Code tool, MCP server, hook and CLAUDE.md is switched off, so
 * the CLI acts as a plain model and only the agent's own voices run. A
 * conversation's first call carries the whole transcript; each later call
 * resumes that session with only the new messages (see `reuse_sessions`),
 * falling back to the whole transcript whenever the history no longer matches
 * what the session holds. `max_tokens`,
 * `temperature` and `stop_sequences` are not supported by the CLI and are
 * ignored, and `stream()` yields the reply once it is complete.
 *
 * @example
 * const score = defineScore({
 *   provider: new ClaudeCodeProvider(),
 *   default_model: "claude-sonnet-5",
 *   agents: { assistant: { name: "assistant", system_prompt: "…", voices: [] } },
 * });
 */
export class ClaudeCodeProvider implements LLMProvider {
  private readonly command: string;
  private readonly timeoutMs: number;
  private readonly cwd: string;
  private readonly runner: ClaudeCodeRunner;
  private readonly sessions: ClaudeCodeSessions | undefined;
  private readonly configDir: string | undefined;

  constructor(options: ClaudeCodeProviderOptions = {}) {
    this.command = options.command ?? "claude";
    this.timeoutMs = options.timeout_ms ?? DEFAULT_TIMEOUT_MS;
    // Outside any project, so no project settings or CLAUDE.md apply.
    this.cwd = options.cwd ?? tmpdir();
    this.runner = options.runner ?? runClaudeCode;
    this.configDir = options.config_dir;
    this.sessions =
      options.reuse_sessions === false
        ? undefined
        : new ClaudeCodeSessions(options.sessions_file === undefined ? {} : { file: options.sessions_file });
    if (SecretsManager.optional("ANTHROPIC_API_KEY") !== undefined) {
      logger.warn(
        { provider: PROVIDER },
        "ANTHROPIC_API_KEY is set, so Claude Code will bill the API rather than a subscription",
      );
    }
  }

  /**
   * Answer one turn through `claude -p`.
   *
   * @param request - Messages, system prompt, tools and model for the turn.
   * @returns The reply as text and/or tool_use blocks.
   * @throws {ProviderError} When no model is set, the CLI is missing or fails, or the reply is malformed.
   * @throws {AuthenticationError} When the CLI is not signed in.
   * @throws {RateLimitError} When the account's usage limit is reached.
   * @throws {RunAbortedError} When `request.signal` aborts; the process is killed.
   */
  async chat(request: ChatRequest): Promise<ChatResponse> {
    if (!request.model) {
      throw new ProviderError(
        "ClaudeCodeProvider requires a model on ChatRequest.\n" +
          "Set model on the agent or default_model on the score.",
        { provider: PROVIDER },
      );
    }
    const resume = this.sessions?.take(request);
    const first = resume ? await this.resumed(request, resume) : await this.fresh(request);
    const { result, response } = await this.answered(request, first);
    if (result.session_id) this.sessions?.keep(request, response.content, result.session_id);
    return response;
  }

  /**
   * A reply with no text and no tool call would end the agent's work with
   * nothing to show, and its run would still count as a success. The model is
   * asked once more, told why; a second empty reply is an error. The usage of
   * both calls is reported, since both were spent.
   */
  private async answered(
    request: ChatRequest,
    result: ClaudeCodeResult,
  ): Promise<{ result: ClaudeCodeResult; response: ChatResponse }> {
    const response = toResponse(result, request);
    if (response.content.length > 0) return { result, response };
    logger.warn({ provider: PROVIDER }, "Claude Code replied with no text and no tool call; asking again");
    const again = await this.retryEmpty(request, result);
    const second = toResponse(again, request);
    if (second.content.length === 0) {
      throw new ProviderError("Claude Code replied with no text and no tool call, twice.", { provider: PROVIDER });
    }
    addUsage(second.usage, response.usage);
    return { result: again, response: second };
  }

  /** Ask again in the session that gave the empty reply, or, without one, from the whole conversation. */
  private async retryEmpty(request: ChatRequest, empty: ClaudeCodeResult): Promise<ClaudeCodeResult> {
    if (this.sessions && empty.session_id) {
      const run = await this.invoke(request, ["--resume", empty.session_id], EMPTY_REPLY_RETRY, []);
      if (!isMissingSession(run)) return parseResult(run, this.command);
    }
    return this.fresh(request, EMPTY_REPLY_RETRY);
  }

  private async resumed(request: ChatRequest, resume: SessionResume): Promise<ClaudeCodeResult> {
    const prompt = buildDeltaPrompt(request.messages, resume.delta);
    const run = await this.invoke(request, ["--resume", resume.session_id], prompt, attachMedia(resume.delta).attachments);
    if (!isMissingSession(run)) return parseResult(run, this.command);
    logger.info({ provider: PROVIDER }, "Claude Code session no longer exists; sending the whole conversation");
    return this.fresh(request);
  }

  /** Send the whole conversation, with `note` after it when one is given. */
  private async fresh(request: ChatRequest, note?: string): Promise<ClaudeCodeResult> {
    const session = this.sessions ? ["--session-id", randomUUID()] : ["--no-session-persistence"];
    const attachments = attachMedia(request.messages).attachments;
    const prompt = note === undefined ? buildPrompt(request) : `${buildPrompt(request)}\n\n${note}`;
    return parseResult(await this.invoke(request, session, prompt, attachments), this.command);
  }

  /**
   * Run the CLI. Text input is the default; a call with media switches to
   * `stream-json` input (the only one that carries images and PDFs) and its
   * output is reduced to the same result object `--output-format json` prints.
   */
  private async invoke(
    request: ChatRequest,
    session: string[],
    prompt: string,
    attachments: readonly Attachment[],
  ): Promise<ClaudeCodeRunResult> {
    const streaming = attachments.length > 0;
    const run = await this.runner({
      command: this.command,
      args: [...buildArgs(request, streaming), ...session],
      stdin: streaming ? buildStreamInput(prompt, attachments) : prompt,
      timeout_ms: this.timeoutMs,
      cwd: this.cwd,
      ...(request.signal !== undefined && { signal: request.signal }),
      ...(this.configDir !== undefined && { env: { CLAUDE_CONFIG_DIR: this.configDir } }),
    });
    return streaming ? { ...run, stdout: resultLine(run.stdout) } : run;
  }

  /**
   * Streaming interface over {@link chat}. The CLI's reply arrives as one
   * structured object, so the text is yielded in a single chunk.
   *
   * @param request - Messages, system prompt, tools and model for the turn.
   * @returns Text, then each tool call, then usage.
   */
  async *stream(request: ChatRequest): AsyncGenerator<StreamChunk> {
    const response = await this.chat(request);
    for (const block of response.content) {
      if (block.type === "text") yield { type: "text", text: block.text };
      if (block.type === "tool_use") {
        yield { type: "tool_use", tool: { id: block.id, name: block.name, input: block.input } };
      }
    }
    yield { type: "usage", usage: response.usage, stop_reason: response.stop_reason };
  }
}
