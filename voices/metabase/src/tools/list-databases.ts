import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { MetabaseContext } from "../context.js";
import { failure, formatTable, success } from "../utils/format.js";
import { DatabaseListSchema } from "../utils/schemas.js";

const parameters = z.object({}).strict();

/**
 * `list_databases`: the databases the key's group can see, narrowed to the voice's list.
 *
 * @param context - The voice's client and scope.
 * @returns The tool.
 */
export function createListDatabasesTool(context: MetabaseContext): Tool<z.infer<typeof parameters>> {
  return {
    name: "list_databases",
    description:
      "List the Metabase databases this voice may read: id, name and engine. Start here to find the database id that list_tables and query take.",
    parameters,
    execute: async () => {
      const answer = await context.client.call({ method: "GET", path: "/database", what: "the database list" }, DatabaseListSchema);
      if (!answer.ok) return failure(answer.message);
      const rows = answer.data.filter((db) => context.scope.allows(db.id)).map((db) => [db.id, db.name, db.engine ?? ""]);
      return success(`${String(rows.length)} database${rows.length === 1 ? "" : "s"}\n${formatTable(["id", "name", "engine"], rows)}`);
    },
  };
}
