import { SecretsManager } from "@tuttiai/core";
import type { Permission, Tool, Voice } from "@tuttiai/types";
import {
  createSlackClient,
  type SlackClient,
  type SlackClientOptions,
} from "./client.js";
import { createPostMessageTool } from "./tools/post-message.js";
import { createUpdateMessageTool } from "./tools/update-message.js";
import { createDeleteMessageTool } from "./tools/delete-message.js";
import { createAddReactionTool } from "./tools/add-reaction.js";
import { createListMessagesTool } from "./tools/list-messages.js";
import { createGetMessageTool } from "./tools/get-message.js";
import { createGetThreadTool } from "./tools/get-thread.js";
import { createListChannelsTool } from "./tools/list-channels.js";
import { createListMembersTool } from "./tools/list-members.js";
import { createSendDmTool } from "./tools/send-dm.js";
import { createSearchMessagesTool } from "./tools/search-messages.js";
import { createGetWorkspaceInfoTool } from "./tools/get-workspace-info.js";
import { createGetFileTool } from "./tools/get-file.js";
import { DEFAULT_MAX_FILE_BYTES, HARD_MAX_FILE_BYTES } from "./config-schema.js";
import type { SlackFetch } from "./utils/slack-download.js";

/** Options for {@link SlackVoice}. */
export interface SlackVoiceOptions extends SlackClientOptions {
  /** Directory `get_file` also saves downloads in. Enables the `filesystem` permission. */
  files_dir?: string;
  /** Largest file `get_file` downloads, in bytes. Defaults to 10 MiB; at most 25 MiB. */
  max_file_bytes?: number;
  /** The `fetch` file downloads use. Defaults to the global one; tests pass a fake. */
  fetch?: SlackFetch;
}

/**
 * Gives agents the ability to read, post and moderate Slack messages,
 * to read whole threads with `get_thread`, and to read attachments with
 * `get_file`, via a bot user token (`xoxb-`). Write tools are marked
 * `destructive: true` so HITL-enabled runtimes gate them behind human
 * approval.
 *
 * The underlying @slack/web-api WebClient is created lazily on the first
 * tool call. Slack's WebClient is stateless HTTP, so {@link teardown} is
 * a cache clear rather than a connection close — but it is still safe to
 * call on shutdown.
 */
export class SlackVoice implements Voice {
  name = "slack";
  description = "Read, post and moderate Slack messages via a bot token";
  // The manifest reads this declaration, so it names the most the voice can need; the constructor
  // narrows it when files_dir is not set.
  required_permissions: Permission[] = ["network", "filesystem"];
  tools: Tool[];

  private readonly client: SlackClient;

  constructor(options: SlackVoiceOptions = {}) {
    this.client = createSlackClient(options);
    const maxBytes = Math.min(options.max_file_bytes ?? DEFAULT_MAX_FILE_BYTES, HARD_MAX_FILE_BYTES);
    // Saving into files_dir is the only filesystem access, so it is needed only when it is on.
    if (options.files_dir === undefined) this.required_permissions = ["network"];
    this.tools = [
      createPostMessageTool(this.client),
      createUpdateMessageTool(this.client),
      createDeleteMessageTool(this.client),
      createAddReactionTool(this.client),
      createListMessagesTool(this.client),
      createGetMessageTool(this.client),
      createGetThreadTool(this.client),
      createListChannelsTool(this.client),
      createListMembersTool(this.client),
      createSendDmTool(this.client),
      createSearchMessagesTool(this.client),
      createGetWorkspaceInfoTool(this.client),
      createGetFileTool(this.client, {
        token: options.token ?? SecretsManager.optional("SLACK_BOT_TOKEN"),
        fetch: options.fetch ?? fetch,
        maxBytes,
        filesDir: options.files_dir,
      }),
    ];
  }

  async teardown(): Promise<void> {
    if (this.client.kind === "ready") {
      await this.client.wrapper.destroy();
    }
  }
}

export { createSlackClient, SlackClientWrapper } from "./client.js";
export type {
  SlackClient,
  SlackClientOptions,
  SlackClientLike,
  SlackMessageLike,
  SlackFileLike,
  SlackConversationLike,
  SlackUserLike,
  SlackTeamLike,
  ClientFactory,
  SlackMessageHandler,
  SlackInboundOptions,
} from "./client.js";
export type {
  SlackEventLike,
  SlackEventEnvelope,
  SocketModeClientLike,
  SocketModeFactory,
} from "./socket-mode.js";

export {
  DEFAULT_MAX_FILE_BYTES,
  HARD_MAX_FILE_BYTES,
  SlackVoiceConfigSchema,
  type SlackVoiceConfig,
} from "./config-schema.js";
export type { GetFileContext } from "./tools/get-file.js";
export type { SlackFetch } from "./utils/slack-download.js";
