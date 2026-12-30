import OpenAI from "openai";
import type {
  LLMProvider,
  ChatRequest,
  ChatResponse,
  ContentBlock,
  StreamChunk,
  StopReason,
  TokenUsage,
} from "@tuttiai/types";
import { SecretsManager } from "../secrets.js";
import { ProviderError } from "../errors.js";
import { throwIfAborted } from "../run-abort.js";
import { mapProviderError } from "./provider-errors.js";
import { MEDIA_LIMITS } from "./media-limits.js";
import { toolResultMessages } from "./openai-media.js";
import { toOpenAIUsage } from "./openai-usage.js";
import { appendToolArgs, parseToolArgs } from "./tool-args.js";

export interface OpenAIProviderOptions {
  /** OpenAI API key. Defaults to OPENAI_API_KEY env var. */
  api_key?: string;
  /** Custom base URL for Azure, proxies, or compatible APIs. */
  base_url?: string;
}

export class OpenAIProvider implements LLMProvider {
  private client: OpenAI;
  private apiKey: string | undefined;

  constructor(options: OpenAIProviderOptions = {}) {
    this.apiKey = options.api_key ?? SecretsManager.optional("OPENAI_API_KEY");
    this.client = new OpenAI({ apiKey: this.apiKey, baseURL: options.base_url });
  }

  private fail(error: unknown, request: ChatRequest, logMessage: string): Error {
    return mapProviderError(error, {
      provider: "openai",
      display: "OpenAI",
      logMessage,
      signal: request.signal,
      apiKey: this.apiKey,
    });
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    if (!request.model) {
      throw new ProviderError(
        "OpenAIProvider requires a model on ChatRequest.\n" +
        "Set model on the agent or default_model on the score.",
        { provider: "openai" },
      );
    }

    // Map messages to OpenAI format
    const messages: OpenAI.ChatCompletionMessageParam[] = [];

    if (request.system) {
      messages.push({ role: "system", content: request.system });
    }

    for (const msg of request.messages) {
      if (msg.role === "user") {
        if (typeof msg.content === "string") {
          messages.push({ role: "user", content: msg.content });
        } else {
          // Tool results → OpenAI tool messages, plus a user message for any media
          messages.push(...toolResultMessages(msg.content, MEDIA_LIMITS.openai));
        }
      } else if (msg.role === "assistant") {
        if (typeof msg.content === "string") {
          messages.push({ role: "assistant", content: msg.content });
        } else {
          // May contain text and/or tool_use blocks
          const textParts = msg.content
            .filter((b) => b.type === "text")
            .map((b) => (b as { text: string }).text)
            .join("\n");

          const toolCalls = msg.content
            .filter((b) => b.type === "tool_use")
            .map((b) => {
              const block = b as { id: string; name: string; input: unknown };
              return {
                id: block.id,
                type: "function" as const,
                function: {
                  name: block.name,
                  arguments: JSON.stringify(block.input),
                },
              };
            });

          messages.push({
            role: "assistant",
            content: textParts || null,
            ...(toolCalls.length > 0 && { tool_calls: toolCalls }),
          });
        }
      }
    }

    // Map tools to OpenAI function format
    const tools: OpenAI.ChatCompletionTool[] | undefined = request.tools?.map(
      (tool) => ({
        type: "function" as const,
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.input_schema,
        },
      }),
    );

    let response;
    try {
      response = await this.client.chat.completions.create({
        model: request.model,
        messages,
        tools: tools && tools.length > 0 ? tools : undefined,
        max_tokens: request.max_tokens,
        temperature: request.temperature,
        stop: request.stop_sequences,
      }, requestOptions(request));
    } catch (error) {
      throw this.fail(error, request, "Provider request failed");
    }

    const choice = response.choices[0];
    if (!choice) {
      throw new ProviderError("OpenAI returned no choices.", { provider: "openai" });
    }
    const content: ContentBlock[] = [];

    if (choice.message.content) {
      content.push({ type: "text", text: choice.message.content });
    }

    if (choice.message.tool_calls) {
      for (const toolCall of choice.message.tool_calls) {
        // Only function tools are ever declared, so a custom-tool call has nothing to run.
        // Checked as "custom" rather than "function": a compatible server may omit the type.
        if (toolCall.type === "custom") continue;
        content.push({
          type: "tool_use",
          id: toolCall.id,
          name: toolCall.function.name,
          input: parseToolArgs(toolCall.function.arguments),
        });
      }
    }

    // Map stop reason
    let stopReason: ChatResponse["stop_reason"];
    switch (choice.finish_reason) {
      case "stop":
        stopReason = "end_turn";
        break;
      case "tool_calls":
        stopReason = "tool_use";
        break;
      case "length":
        stopReason = "max_tokens";
        break;
      default:
        stopReason = "end_turn";
    }

    return {
      id: response.id,
      content,
      stop_reason: stopReason,
      usage: toOpenAIUsage(response.usage),
    };
  }

  async *stream(request: ChatRequest): AsyncGenerator<StreamChunk> {
    if (!request.model) {
      throw new ProviderError(
        "OpenAIProvider requires a model on ChatRequest.\n" +
        "Set model on the agent or default_model on the score.",
        { provider: "openai" },
      );
    }

    // Build messages (same mapping as chat())
    const messages: OpenAI.ChatCompletionMessageParam[] = [];
    if (request.system) {
      messages.push({ role: "system", content: request.system });
    }
    for (const msg of request.messages) {
      if (msg.role === "user") {
        if (typeof msg.content === "string") {
          messages.push({ role: "user", content: msg.content });
        } else {
          messages.push(...toolResultMessages(msg.content, MEDIA_LIMITS.openai));
        }
      } else if (msg.role === "assistant") {
        if (typeof msg.content === "string") {
          messages.push({ role: "assistant", content: msg.content });
        } else {
          const textParts = msg.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
          const toolCalls = msg.content.filter((b) => b.type === "tool_use").map((b) => {
            const block = b as { id: string; name: string; input: unknown };
            return { id: block.id, type: "function" as const, function: { name: block.name, arguments: JSON.stringify(block.input) } };
          });
          messages.push({ role: "assistant", content: textParts || null, ...(toolCalls.length > 0 && { tool_calls: toolCalls }) });
        }
      }
    }

    const tools: OpenAI.ChatCompletionTool[] | undefined = request.tools?.map((tool) => ({
      type: "function" as const,
      function: { name: tool.name, description: tool.description, parameters: tool.input_schema },
    }));

    let raw;
    try {
      raw = await this.client.chat.completions.create({
        model: request.model,
        messages,
        tools: tools && tools.length > 0 ? tools : undefined,
        max_tokens: request.max_tokens,
        temperature: request.temperature,
        stop: request.stop_sequences,
        stream: true,
        stream_options: { include_usage: true },
      }, requestOptions(request));
    } catch (error) {
      // Same mapping as chat(): the runner retries only a ProviderError, so a
      // plain Error here would end the run on a 429 or 5xx at stream start.
      throw this.fail(error, request, "Provider stream failed");
    }

    const toolCalls = new Map<number, { id: string; name: string; args: string }>();
    let finishReason: StopReason | undefined;
    let usage: TokenUsage | undefined;

    try {
      for await (const chunk of raw) {
        throwIfAborted(request.signal);
        // The usage block may ride on the last choice chunk or follow alone.
        if (chunk.usage) usage = toOpenAIUsage(chunk.usage);
        const choice = chunk.choices[0];
        if (!choice) continue;

        if (choice.delta.content) {
          yield { type: "text", text: choice.delta.content };
        }

        for (const tc of choice.delta.tool_calls ?? []) {
          if (tc.id) {
            toolCalls.set(tc.index, { id: tc.id, name: tc.function?.name ?? "", args: "" });
          }
          const existing = toolCalls.get(tc.index);
          if (existing && tc.function?.arguments) {
            existing.args = appendToolArgs(existing.args, tc.function.arguments);
          }
        }

        if (choice.finish_reason) {
          for (const tc of toolCalls.values()) {
            yield { type: "tool_use", tool: { id: tc.id, name: tc.name, input: parseToolArgs(tc.args) } };
          }
          toolCalls.clear();
          finishReason = mapFinishReason(choice.finish_reason);
        }
      }
    } catch (error) {
      throw this.fail(error, request, "Provider stream failed");
    }

    // No finish_reason means the connection ended mid-reply. Ending the turn
    // on it would pass a truncated answer, or a dropped tool call, off as whole.
    if (finishReason === undefined) {
      throw new ProviderError(
        "OpenAI stream ended before the model reported a finish reason, so the reply may be cut off.",
        { provider: "openai" },
      );
    }

    // Some OpenAI-compatible servers ignore `include_usage` and never send a
    // usage chunk. The runner reads the stop reason from it, so without one a
    // tool call would be treated as the end of the turn and never run.
    yield { type: "usage", usage: usage ?? toOpenAIUsage(undefined), stop_reason: finishReason };
  }
}

function mapFinishReason(reason: string): StopReason {
  if (reason === "tool_calls") return "tool_use";
  if (reason === "length") return "max_tokens";
  return "end_turn";
}

/** The SDK's per-request options: the run's signal, so an abort cancels the HTTP call. */
function requestOptions(request: ChatRequest): { signal: AbortSignal } | undefined {
  return request.signal ? { signal: request.signal } : undefined;
}
