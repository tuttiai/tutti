import Anthropic from "@anthropic-ai/sdk";
import type {
  LLMProvider,
  ChatRequest,
  ChatResponse,
  ContentBlock,
  StreamChunk,
} from "@tuttiai/types";
import { SecretsManager } from "../secrets.js";
import { ProviderError } from "../errors.js";
import { throwIfAborted } from "../run-abort.js";
import { mapProviderError } from "./provider-errors.js";
import { buildAnthropicPrompt, toTokenUsage } from "./anthropic-request.js";
import type { AnthropicUsage } from "./anthropic-request.js";
import { appendToolArgs, parseToolArgs } from "./tool-args.js";

export interface AnthropicProviderOptions {
  api_key?: string;
}

export class AnthropicProvider implements LLMProvider {
  private client: Anthropic;
  private apiKey: string | undefined;

  constructor(options: AnthropicProviderOptions = {}) {
    this.apiKey = options.api_key ?? SecretsManager.optional("ANTHROPIC_API_KEY");
    this.client = new Anthropic({ apiKey: this.apiKey });
  }

  private fail(error: unknown, request: ChatRequest, logMessage: string): Error {
    return mapProviderError(error, {
      provider: "anthropic",
      display: "Anthropic",
      logMessage,
      signal: request.signal,
      apiKey: this.apiKey,
    });
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    if (!request.model) {
      throw new ProviderError(
        "AnthropicProvider requires a model on ChatRequest.\n" +
        "Set model on the agent or default_model on the score.",
        { provider: "anthropic" },
      );
    }

    let response;
    try {
      response = await this.client.messages.create({
        model: request.model,
        max_tokens: request.max_tokens ?? 4096,
        ...buildAnthropicPrompt(request),
        ...(request.temperature != null && { temperature: request.temperature }),
        ...(request.stop_sequences && { stop_sequences: request.stop_sequences }),
      }, requestOptions(request));
    } catch (error) {
      throw this.fail(error, request, "Provider request failed");
    }

    const content: ContentBlock[] = response.content.map((block) => {
      if (block.type === "text") {
        return { type: "text" as const, text: block.text };
      }
      if (block.type === "tool_use") {
        return {
          type: "tool_use" as const,
          id: block.id,
          name: block.name,
          input: block.input,
        };
      }
      throw new Error(`Unexpected content block type: ${(block as { type: string }).type}`);
    });

    return {
      id: response.id,
      content,
      stop_reason: response.stop_reason as ChatResponse["stop_reason"],
      usage: toTokenUsage(response.usage),
    };
  }

  async *stream(request: ChatRequest): AsyncGenerator<StreamChunk> {
    if (!request.model) {
      throw new ProviderError(
        "AnthropicProvider requires a model on ChatRequest.\n" +
        "Set model on the agent or default_model on the score.",
        { provider: "anthropic" },
      );
    }

    let raw;
    try {
      raw = await this.client.messages.create({
        model: request.model,
        max_tokens: request.max_tokens ?? 4096,
        ...buildAnthropicPrompt(request),
        ...(request.temperature != null && { temperature: request.temperature }),
        ...(request.stop_sequences && { stop_sequences: request.stop_sequences }),
        stream: true,
      }, requestOptions(request));
    } catch (error) {
      throw this.fail(error, request, "Provider stream failed");
    }

    // Track tool_use blocks being streamed (input arrives as partial JSON)
    const toolBlocks = new Map<number, { id: string; name: string; json: string }>();
    let startUsage: AnthropicUsage = { input_tokens: 0, output_tokens: 0 };
    let outputTokens = 0;
    let stopReason: string | undefined;

    try {
      for await (const event of raw) {
        throwIfAborted(request.signal);
        const type: string = event.type;
        if (type === "error") throw streamErrorEvent(event);
        if (event.type === "message_start") {
          startUsage = event.message.usage;
        }
        if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
          toolBlocks.set(event.index, { id: event.content_block.id, name: event.content_block.name, json: "" });
        }
        if (event.type === "content_block_delta") {
          if (event.delta.type === "text_delta") {
            yield { type: "text", text: event.delta.text };
          }
          if (event.delta.type === "input_json_delta") {
            const block = toolBlocks.get(event.index);
            if (block) block.json = appendToolArgs(block.json, event.delta.partial_json);
          }
        }
        if (event.type === "content_block_stop") {
          const block = toolBlocks.get(event.index);
          if (block) {
            yield { type: "tool_use", tool: { id: block.id, name: block.name, input: parseToolArgs(block.json) } };
            toolBlocks.delete(event.index);
          }
        }
        if (event.type === "message_delta") {
          outputTokens = event.usage.output_tokens;
          stopReason = event.delta.stop_reason ?? stopReason;
        }
      }
    } catch (error) {
      throw this.fail(error, request, "Provider stream failed");
    }

    // Without a stop reason the reply was cut off mid-stream. Ending the turn
    // on it would hand the caller a truncated answer as if it were whole.
    if (stopReason === undefined) {
      throw new ProviderError(
        "Anthropic stream ended before the model reported a stop reason, so the reply may be cut off.",
        { provider: "anthropic" },
      );
    }

    yield {
      type: "usage",
      usage: toTokenUsage({ ...startUsage, output_tokens: outputTokens }),
      stop_reason: stopReason as StreamChunk["stop_reason"],
    };
  }
}

const STREAM_ERROR_STATUS = new Map<string, number>([
  ["overloaded_error", 529],
  ["rate_limit_error", 429],
  ["authentication_error", 401],
  ["permission_error", 403],
  ["invalid_request_error", 400],
]);

/** An `error` event sent mid-stream, as an error with the HTTP status its type stands for. */
function streamErrorEvent(event: object): Error {
  const body: unknown = Reflect.get(event, "error");
  const type: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "type") : undefined;
  const message: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "message") : undefined;
  const status = (typeof type === "string" ? STREAM_ERROR_STATUS.get(type) : undefined) ?? 500;
  return Object.assign(new Error(typeof message === "string" ? message : "Anthropic stream error"), { status });
}

/** The SDK's per-request options: the run's signal, so an abort cancels the HTTP call. */
function requestOptions(request: ChatRequest): { signal: AbortSignal } | undefined {
  return request.signal ? { signal: request.signal } : undefined;
}
