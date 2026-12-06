import { createRequire } from "node:module";
import { Client } from "@modelcontextprotocol/sdk/client";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Tool as McpTool } from "@modelcontextprotocol/sdk/types.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type {
  Permission,
  Tool,
  ToolContext,
  ToolResult,
  Voice,
  VoiceContext,
} from "@tuttiai/types";
import { jsonSchemaToZod } from "./json-schema.js";
import { createLogger } from "@tuttiai/core";
import { errorMessage, redactErrorResult } from "./redact.js";
import { collectText } from "./result-text.js";
import { callWithTask } from "./task-call.js";
import { taskMode } from "./task-support.js";

const logger = createLogger("mcp-voice");
const require = createRequire(import.meta.url);
const PKG_VERSION: string = (require("../package.json") as { version: string }).version;

export interface McpVoiceOptions {
  /** MCP server command, e.g. 'npx @playwright/mcp' */
  server: string;
  /** Additional CLI arguments appended after the server command. */
  args?: string[];
  /** Extra environment variables passed to the server process. */
  env?: Record<string, string>;
  /** Override the voice name (default: mcp-<server-name>). */
  name?: string;
}

/** Split a command string into [command, ...args]. Does not handle quoted arguments. */
function parseCommand(server: string): [string, string[]] {
  const parts = server.split(/\s+/).filter(Boolean);
  const command = parts[0] ?? "echo";
  return [command, parts.slice(1)];
}

export class McpVoice implements Voice {
  name: string;
  description = "MCP server bridge";
  required_permissions: Permission[] = ["network"];
  tools: Tool[] = [];

  private client: Client | undefined;
  private transport: Transport | undefined;
  private initialized = false;

  constructor(private options: McpVoiceOptions) {
    const lastSegment = options.server.split(/[\s/]/).filter(Boolean).at(-1) ?? "server";
    this.name = options.name ?? "mcp-" + lastSegment;
  }

  async setup(_context: VoiceContext): Promise<void> {
    if (this.initialized) return;

    this.transport = this.createTransport();

    this.client = new Client(
      { name: "tutti", version: PKG_VERSION },
    );

    try {
      await this.client.connect(this.transport);

      // Drain stderr so the child process doesn't stall from backpressure.
      // Errors are non-fatal — the server may log diagnostics we don't need.
      const stderr = this.transport instanceof StdioClientTransport ? this.transport.stderr : null;
      if (stderr) {
        stderr.on("data", () => { /* discard */ });
      }

      this.tools = await this.discoverTools();
      this.initialized = true;
    } catch (err) {
      // A half-set-up voice would leave the server process running with no
      // owner, because the runtime does not call teardown for a failed setup.
      await this.teardown().catch(() => { /* the setup error is the one to report */ });
      // Rethrown as a fresh error: the original or its cause can carry the server's env.
      throw new Error(errorMessage(err, this.options.env));
    }
  }

  /**
   * The transport `setup()` connects through: the server's command over stdio.
   *
   * @internal Tests override it to connect to an in-memory server.
   */
  protected createTransport(): Transport {
    const [command, cmdArgs] = parseCommand(this.options.server);
    return new StdioClientTransport({
      command,
      args: [...cmdArgs, ...(this.options.args ?? [])],
      env: this.options.env,
      stderr: "pipe",
    });
  }

  async teardown(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    this.transport = undefined;
    this.tools = [];
    this.initialized = false;
    // State is reset first so a close that throws cannot leave a dead client behind.
    if (client) await client.close();
  }

  private async discoverTools(): Promise<Tool[]> {
    if (!this.client) throw new Error("MCP client not connected");

    const { tools: listed } = await this.client.listTools();

    return this.dropDuplicates(listed).map((mcpTool) => {
      const raw = mcpTool.inputSchema;
      const schema = jsonSchemaToZod(
        typeof raw === "object" && raw !== null ? raw : {},
      );

      return {
        name: mcpTool.name,
        description: mcpTool.description ?? "",
        parameters: schema,
        execute: async (input: unknown, context: ToolContext): Promise<ToolResult> => {
          const result = await this.runTool(mcpTool, input, context);
          return redactErrorResult(result, this.options.env);
        },
      };
    });
  }

  /** Keep the first definition of a name the server lists twice, and warn. */
  private dropDuplicates(mcpTools: McpTool[]): McpTool[] {
    const seen = new Set<string>();
    return mcpTools.filter((mcpTool) => {
      if (!seen.has(mcpTool.name)) {
        seen.add(mcpTool.name);
        return true;
      }
      logger.warn(
        { server: this.name, tool: mcpTool.name },
        `MCP server "${this.name}" lists the tool "${mcpTool.name}" more than once: calls go to the first definition and the later one is ignored.`,
      );
      return false;
    });
  }

  private async runTool(mcpTool: McpTool, input: unknown, context: ToolContext): Promise<ToolResult> {
    try {
      // Safe: input has been parsed by the Zod schema derived from the MCP tool's inputSchema.
      const args = input as Record<string, unknown>;
      const mode = taskMode(this.client?.getServerCapabilities(), mcpTool.execution?.taskSupport);
      if (mode !== "plain") {
        return await callWithTask(this.client, { server: this.name, name: mcpTool.name, args, mode }, context);
      }
      return await this.callMcpTool(mcpTool.name, args);
    } catch (err) {
      return { content: err instanceof Error ? err.message : String(err), is_error: true };
    }
  }

  private async callMcpTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<ToolResult> {
    if (!this.client) {
      return { content: "MCP client not connected", is_error: true };
    }

    const result = await this.client.callTool({ name, arguments: args });

    const blocks: { type: string; text?: string }[] = Array.isArray(result.content)
      ? (result.content as { type: string; text?: string }[])
      : [];
    const text = collectText(blocks);

    return {
      content: text || "(no output)",
      is_error: result.isError === true,
    };
  }
}

export { McpVoiceConfigSchema, type McpVoiceConfig } from "./config-schema.js";
