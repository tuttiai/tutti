import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import type { TelegramClient } from "../client.js";
import { guardClient } from "../utils/guard.js";
import { MAX_CAPTION_LENGTH, prepareText, telegramErrorMessage } from "../utils/format.js";
import { chatIdSchema, escapeTextSchema } from "../utils/schemas.js";

const parameters = z.object({
  chat_id: chatIdSchema.describe("Chat id or '@channel_username' to receive the photo."),
  photo: z
    .string()
    .min(1)
    .max(2048)
    .regex(
      /^(https?:\/\/[^\s]+|[A-Za-z0-9_-]{20,})$/,
      "photo must be an http(s) URL or a Telegram file_id. Local paths are not accepted.",
    )
    .describe(
      "Photo source. Either a publicly-reachable HTTPS URL or a previously-uploaded file_id from Telegram. Local file uploads are not exposed via this tool — use a hosted URL instead.",
    ),
  caption: z
    .string()
    .max(1024)
    .optional()
    .describe("Optional caption (max 1024 chars per Telegram limit)."),
  parse_mode: z.enum(["MarkdownV2", "HTML"]).optional(),
  escape_text: escapeTextSchema,
});

export function createSendPhotoTool(client: TelegramClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "send_photo",
    description:
      "Send a photo to a Telegram chat or channel by URL or file_id. Returns the new message_id and the resulting chat id.",
    parameters,
    destructive: true,
    execute: async (input) => {
      const blocked = guardClient(client);
      if (blocked) return blocked;
      if (client.kind !== "ready") return { content: "unreachable", is_error: true };
      let caption: string | undefined;
      if (input.caption !== undefined) {
        const prepared = prepareText(input.caption, { ...input, max: MAX_CAPTION_LENGTH, label: "Caption" });
        if (!prepared.ok) return { content: prepared.error, is_error: true };
        caption = prepared.text;
      }
      try {
        const extra: { caption?: string; parse_mode?: "MarkdownV2" | "HTML" } = {};
        if (caption !== undefined) extra.caption = caption;
        if (input.parse_mode) extra.parse_mode = input.parse_mode;
        const msg = await client.wrapper.telegram.sendPhoto(input.chat_id, input.photo, extra);
        return {
          content: `Sent photo as message ${msg.message_id} to chat ${msg.chat.id}.`,
        };
      } catch (err) {
        return {
          content: telegramErrorMessage(err, `chat ${String(input.chat_id)}`, client.secrets),
          is_error: true,
        };
      }
    },
  };
}
