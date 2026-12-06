import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import type { DiscordClient } from "../client.js";
import { guardClient } from "../utils/guard.js";
import { snowflakeSchema } from "../utils/schemas.js";
import { UNTRUSTED_NOTICE, maxSnowflake } from "../utils/render.js";
import { discordErrorMessage } from "../utils/format.js";

const parameters = z.object({
  guild_id: snowflakeSchema.describe("ID of the server to list members from"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(1000)
    .default(100)
    .describe("Maximum members to return (max 1000 per API call)"),
  after: snowflakeSchema
    .optional()
    .describe("Return members with a user ID greater than this one (paging: pass the last ID of the previous page)"),
});

export function createListMembersTool(client: DiscordClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "list_members",
    description:
      "List members of a guild with id, username, roles, and join timestamp. Requires the Server Members privileged intent to be enabled.",
    parameters,
    execute: async (input) => {
      const blocked = guardClient(client);
      if (blocked) return blocked;
      if (client.kind !== "ready") return { content: "unreachable", is_error: true };

      try {
        const c = await client.wrapper.getClient();
        const guild = await c.guilds.fetch(input.guild_id);
        const collection = await guild.members.fetch({
          limit: input.limit,
          ...(input.after ? { after: input.after } : {}),
        });
        const members = Array.from(collection, ([, m]) => m);

        if (members.length === 0) {
          return { content: `No members returned for ${guild.name} (missing intent or empty guild).` };
        }

        const header = `${members.length} member${
          members.length === 1 ? "" : "s"
        } in ${guild.name}:`;
        const lines = members.map((m) => {
          const roleNames = Array.from(m.roles.cache, ([, r]) => r.name)
            .filter((n) => n !== "@everyone")
            .join(", ");
          const joined = m.joinedTimestamp
            ? new Date(m.joinedTimestamp).toISOString()
            : "unknown";
          const rolePart = roleNames ? ` · roles: ${roleNames}` : "";
          const botPart = m.user.bot ? " [bot]" : "";
          return `${m.id} · @${m.user.username}${botPart} · joined ${joined}${rolePart}`;
        });
        const last = maxSnowflake(members.map((m) => m.id));
        const more =
          members.length >= input.limit && last
            ? `\n\nMore may be available. Pass after: "${last}" to get the next page.`
            : "";
        return { content: `${UNTRUSTED_NOTICE}\n${header}\n\n${lines.join("\n")}${more}` };
      } catch (error) {
        return {
          content: discordErrorMessage(error, `guild ${input.guild_id}`, client.secrets),
          is_error: true,
        };
      }
    },
  };
}
