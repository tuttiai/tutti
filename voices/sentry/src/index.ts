import { SecretsManager } from "@tuttiai/core";
import type { Permission, Tool, Voice } from "@tuttiai/types";

import { createSentryClient, type SentryFetch } from "./client.js";
import { DEFAULT_MAX_CHARS, REQUEST_TIMEOUT_MS, SentryVoiceConfigSchema, type SentryVoiceConfig } from "./config-schema.js";
import { createProjectResolver, createScope, type SentryContext } from "./context.js";
import { createGetEventTool } from "./tools/get-event.js";
import { createGetIssueTool } from "./tools/get-issue.js";
import { createListIssueEventsTool } from "./tools/list-issue-events.js";
import { createListReleasesTool } from "./tools/list-releases.js";
import { createSearchIssuesTool } from "./tools/search-issues.js";
import { createTagValuesTool } from "./tools/tag-values.js";

/** What {@link SentryVoice} takes besides its configuration. */
export interface SentryVoiceDependencies {
  /** The `fetch` to call. Defaults to the global one; tests pass a fake. */
  readonly fetch?: SentryFetch;
}

/**
 * Lets an agent investigate production incidents in Sentry, read-only and cheaply.
 *
 * The agent never reads raw events or API JSON. Every tool returns a short, pre-shaped text
 * summary: issues one line each, an issue's exception with in-app frames only, tag values with
 * counts, releases one line each. Lists take a limit and one page, never a cursor, and every
 * result is hard-capped at `max_chars` with a marker when more was cut. `projects` limits every
 * tool, and every issue lookup, to a list of project slugs. Titles, messages, breadcrumbs, tag
 * values and stack text come from end users, so each result says it is untrusted data, control
 * characters are stripped, and query strings are removed from URLs. Requests go only to
 * `<base_url>/api/0/...`. The voice calls Sentry's REST API with `fetch` and holds no
 * connection, so there is nothing to tear down.
 */
export class SentryVoice implements Voice {
  name = "sentry";
  description = "Investigate Sentry issues, events, tags and releases read-only, with compact capped summaries";
  required_permissions: Permission[] = ["network"];
  tools: Tool[];

  /**
   * @param config - The region address, the organisation, the token (falling back to
   * SENTRY_AUTH_TOKEN), the project list, the default environment and the result cap. Validated
   * here too, so a caller that skipped the schema cannot pass an unknown option.
   * @param dependencies - The `fetch` to call.
   */
  constructor(config: SentryVoiceConfig, dependencies: SentryVoiceDependencies = {}) {
    const parsed = SentryVoiceConfigSchema.parse(config);
    const token = parsed.auth_token ?? SecretsManager.optional("SENTRY_AUTH_TOKEN");
    const client = createSentryClient({ base_url: parsed.base_url, auth_token: token, timeout_ms: REQUEST_TIMEOUT_MS, fetch: dependencies.fetch });
    const context: SentryContext = {
      client,
      org: parsed.org,
      scope: createScope(parsed.projects),
      environment: parsed.environment,
      maxChars: parsed.max_chars ?? DEFAULT_MAX_CHARS,
      resolveProjects: createProjectResolver(client, parsed.org),
    };
    this.tools = [
      createSearchIssuesTool(context),
      createGetIssueTool(context),
      createListIssueEventsTool(context),
      createGetEventTool(context),
      createTagValuesTool(context),
      createListReleasesTool(context),
    ];
  }
}

export { createSentryClient } from "./client.js";
export type { SentryClient, SentryClientOptions, SentryFetch, SentryRequest, SentryResult } from "./client.js";
export { DEFAULT_MAX_CHARS, HARD_MAX_CHARS, MIN_MAX_CHARS, SentryVoiceConfigSchema, type SentryVoiceConfig } from "./config-schema.js";
export { UNTRUSTED_NOTICE } from "./utils/format.js";
