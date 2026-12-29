import { SecretsManager } from "@tuttiai/core";
import type { Permission, Tool, Voice } from "@tuttiai/types";

import { createLinearClient, type LinearFetch } from "./client.js";
import { DEFAULT_MAX_UPLOAD_BYTES, LinearVoiceConfigSchema, type LinearVoiceConfig } from "./config-schema.js";
import { createAddCommentTool } from "./tools/add-comment.js";
import { createAttachUrlTool } from "./tools/attach-url.js";
import { createCreateIssueTool } from "./tools/create-issue.js";
import { createGetIssueTool } from "./tools/get-issue.js";
import { createListLabelsTool } from "./tools/list-labels.js";
import { createListStatusesTool } from "./tools/list-statuses.js";
import { createSearchIssuesTool } from "./tools/search-issues.js";
import { createUpdateIssueTool } from "./tools/update-issue.js";
import { createUploadFileTool } from "./tools/upload-file.js";
import type { UploadContext } from "./utils/upload.js";

/** What {@link LinearVoice} takes besides its configuration. */
export interface LinearVoiceDependencies {
  /** The `fetch` to call. Defaults to the global one; tests pass a fake. */
  readonly fetch?: LinearFetch;
}

/**
 * Gives an agent a Linear workspace as the user who created one personal API key: search and
 * read issues, file and update them, comment, link URLs and upload files.
 *
 * Every tool that writes is `destructive`, as Slack's posts and Notion's creates are. Names
 * (team key, labels, statuses, people, projects) are resolved to ids inside the voice. The
 * voice calls Linear's GraphQL API with `fetch` and holds no connection, so there is nothing to
 * tear down. `upload_file` reads only below `files_dir`, which is where the Slack voice saves
 * downloads, so attachments never pass through the model.
 */
export class LinearVoice implements Voice {
  name = "linear";
  description = "Search, read, file and update Linear issues, comment, and upload files";
  // The manifest reads this declaration, so it names the most the voice can need; the constructor
  // narrows it when files_dir is not set.
  required_permissions: Permission[] = ["network", "filesystem"];
  tools: Tool[];

  /**
   * @param config - The API key (falling back to LINEAR_API_KEY), `files_dir` and the upload cap.
   * Validated here too, so a caller that skipped the schema cannot pass an unknown option.
   * @param dependencies - The `fetch` to call.
   */
  constructor(config: LinearVoiceConfig = {}, dependencies: LinearVoiceDependencies = {}) {
    const parsed = LinearVoiceConfigSchema.parse(config);
    const key = parsed.api_key ?? SecretsManager.optional("LINEAR_API_KEY");
    const fetchImpl: LinearFetch = dependencies.fetch ?? fetch;
    const client = createLinearClient({ api_key: key, fetch: fetchImpl });
    const upload: UploadContext | undefined = parsed.files_dir === undefined
      ? undefined
      : { client, filesDir: parsed.files_dir, maxBytes: parsed.max_upload_bytes ?? DEFAULT_MAX_UPLOAD_BYTES, fetch: fetchImpl, key };
    // Reading files_dir is the only filesystem access, so it is needed only when it is on.
    if (upload === undefined) this.required_permissions = ["network"];
    this.tools = [
      createSearchIssuesTool(client),
      createGetIssueTool(client),
      createCreateIssueTool(client),
      createUpdateIssueTool(client),
      createAddCommentTool(client),
      createListLabelsTool(client),
      createListStatusesTool(client),
      createUploadFileTool(upload),
      createAttachUrlTool(client),
    ];
  }
}

export { createLinearClient, LINEAR_API_URL } from "./client.js";
export type { LinearClient, LinearClientOptions, LinearFetch, LinearCall, LinearResult } from "./client.js";
export {
  DEFAULT_MAX_UPLOAD_BYTES,
  HARD_MAX_UPLOAD_BYTES,
  LinearVoiceConfigSchema,
  type LinearVoiceConfig,
} from "./config-schema.js";
