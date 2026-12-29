import { SecretsManager } from "@tuttiai/core";
import type { Permission, Tool, Voice } from "@tuttiai/types";

import { createMetabaseClient, type MetabaseFetch } from "./client.js";
import {
  DEFAULT_MASK_COLUMNS,
  DEFAULT_MAX_ROWS,
  DEFAULT_QUERY_TIMEOUT_MS,
  MetabaseVoiceConfigSchema,
  type MetabaseVoiceConfig,
} from "./config-schema.js";
import { createScope, type MetabaseContext } from "./context.js";
import { createDescribeTableTool } from "./tools/describe-table.js";
import { createListDatabasesTool } from "./tools/list-databases.js";
import { createListTablesTool } from "./tools/list-tables.js";
import { createQueryTool } from "./tools/query.js";
import { createRunQuestionTool } from "./tools/run-question.js";
import { createSearchTool } from "./tools/search.js";
import { createMasker } from "./utils/mask.js";

/** What {@link MetabaseVoice} takes besides its configuration. */
export interface MetabaseVoiceDependencies {
  /** The `fetch` to call. Defaults to the global one; tests pass a fake. */
  readonly fetch?: MetabaseFetch;
}

/**
 * Gives an agent read-only access to the data behind a Metabase instance, through one API key:
 * list databases and tables, describe a table, search saved questions, run one, and run one
 * read-only SQL statement.
 *
 * Metabase holds the database connections and their permissions, so the agent never holds a
 * database credential or a network path to a database; it holds a key scoped to one Metabase
 * group. Every tool reads. `query` refuses anything but one SELECT or WITH statement before it is
 * sent, because Metabase does not make native SQL read-only; `databases` narrows every tool to a
 * list of database ids; rows and cells are capped and slow requests stopped; and the values of
 * columns whose names match `mask_columns` are hidden. The voice calls Metabase's REST API with
 * `fetch` and holds no connection, so there is nothing to tear down.
 */
export class MetabaseVoice implements Voice {
  name = "metabase";
  description = "Read databases, tables and saved questions in Metabase, and run read-only SQL, with personal data masked";
  required_permissions: Permission[] = ["network"];
  tools: Tool[];

  /**
   * @param config - The address, the key (falling back to METABASE_API_KEY), the database list,
   * the row cap, the timeout and the masked columns. Validated here too, so a caller that skipped
   * the schema cannot pass an unknown option.
   * @param dependencies - The `fetch` to call.
   */
  constructor(config: MetabaseVoiceConfig, dependencies: MetabaseVoiceDependencies = {}) {
    const parsed = MetabaseVoiceConfigSchema.parse(config);
    const key = parsed.api_key ?? SecretsManager.optional("METABASE_API_KEY");
    const context: MetabaseContext = {
      client: createMetabaseClient({ url: parsed.url, api_key: key, timeout_ms: parsed.query_timeout_ms ?? DEFAULT_QUERY_TIMEOUT_MS, fetch: dependencies.fetch }),
      scope: createScope(parsed.databases),
      masker: createMasker(parsed.mask_columns ?? DEFAULT_MASK_COLUMNS),
      maxRows: parsed.max_rows ?? DEFAULT_MAX_ROWS,
      key: key ?? "",
    };
    this.tools = [
      createListDatabasesTool(context),
      createListTablesTool(context),
      createDescribeTableTool(context),
      createSearchTool(context),
      createRunQuestionTool(context),
      createQueryTool(context),
    ];
  }
}

export { createMetabaseClient } from "./client.js";
export type { MetabaseClient, MetabaseClientOptions, MetabaseFetch, MetabaseRequest, MetabaseResult } from "./client.js";
export {
  DEFAULT_MASK_COLUMNS,
  DEFAULT_MAX_ROWS,
  DEFAULT_QUERY_TIMEOUT_MS,
  HARD_MAX_QUERY_TIMEOUT_MS,
  HARD_MAX_ROWS,
  MetabaseVoiceConfigSchema,
  type MetabaseVoiceConfig,
} from "./config-schema.js";
export { checkReadOnly, type GuardVerdict } from "./utils/sql-guard.js";
