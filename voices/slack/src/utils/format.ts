import { SecretsManager } from "@tuttiai/core";
/** Format a number with commas (e.g. 12345 → "12,345"). */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/** Truncate a string to a max length, appending "..." if cut. */
export function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, max - 3) + "...";
}

/** Slack ts is a string like "1700000000.123456" — convert to a Date. */
export function tsToDate(ts: string): Date {
  const seconds = Number.parseFloat(ts);
  return new Date(seconds * 1000);
}

/** Render a Slack ts as an ISO timestamp, falling back to the raw ts. */
export function formatTs(ts: string): string {
  const d = tsToDate(ts);
  return Number.isFinite(d.getTime()) ? d.toISOString() : ts;
}

/** Best-effort name for a message author — username, then bot id, then user id. */
export function authorLabel(msg: {
  user?: string;
  bot_id?: string;
  username?: string;
}): string {
  return msg.username ?? msg.user ?? msg.bot_id ?? "unknown";
}

/**
 * Format a Slack Web API error into a descriptive, user-fixable message.
 * @slack/web-api throws a `SlackApiError` (Error subclass) with a `data`
 * field whose `error` string is the documented Slack error code (e.g.
 * "channel_not_found", "not_authed", "ratelimited"). We map the common
 * ones to actionable hints and pass others through verbatim.
 */
/** Tell the caller exactly when to retry a rate-limited call, instead of looping. */
function describeRateLimit(where: string, retryAfter: number | undefined): string {
  const wait =
    typeof retryAfter === "number" && Number.isFinite(retryAfter) && retryAfter >= 0
      ? `Retry-After is ${Math.ceil(retryAfter)} seconds. Do not retry before then.`
      : "Slack did not report Retry-After. Wait at least 60 seconds before retrying.";
  return `Slack rate limit exceeded${where}.\n${wait}`;
}

function describeSlackErrorMessage(error: unknown, context?: string): string {
  const where = context ? ` for ${context}` : "";
  if (error instanceof Error) {
    const e = error as {
      data?: { error?: string; needed?: string; provided?: string };
      code?: string;
      retryAfter?: number;
    };
    if (e.code === "slack_webapi_rate_limited_error" || e.data?.error === "ratelimited") {
      return describeRateLimit(where, e.retryAfter);
    }
    const slackCode = e.data?.error;

    if (slackCode === "not_authed" || slackCode === "invalid_auth") {
      return `Slack authentication failed${where}.\nCheck that SLACK_BOT_TOKEN is set to a valid xoxb- bot token and the app is installed in the workspace.`;
    }
    if (slackCode === "missing_scope") {
      const needed = e.data?.needed ? ` (needs scope: ${e.data.needed})` : "";
      return `Slack rejected the request${where} because the bot is missing a required OAuth scope${needed}.\nReinstall the app to the workspace after adding the scope.`;
    }
    if (slackCode === "file_not_found") {
      return `File not found${where}.\nThe file id is wrong, the file was deleted, or the bot cannot see the channel it was shared in (invite it, and make sure it has the files:read scope).`;
    }
    if (slackCode === "channel_not_found") {
      return `Channel not found${where}.\nThe channel id is wrong, the channel was deleted, or the bot has not been invited to it (try /invite @your-bot in the channel).`;
    }
    if (slackCode === "user_not_found") {
      return `User not found${where}.\nThe user id is wrong or the user is not a member of this workspace.`;
    }
    if (slackCode === "not_in_channel") {
      return `Bot is not in the channel${where}.\nInvite the bot with /invite @your-bot before reading or posting.`;
    }
    if (slackCode === "message_not_found") {
      return `Message not found${where}.\nThe ts is wrong, the message was deleted, or the bot lacks history scope for that channel type.`;
    }
    if (slackCode === "cant_update_message") {
      return `Slack refused to update the message${where}.\nBots can only edit messages they posted themselves.`;
    }
    if (slackCode === "cant_delete_message") {
      return `Slack refused to delete the message${where}.\nBots can only delete messages they posted, or any message if the token has chat:write.customize.`;
    }
    if (slackCode === "msg_too_long") {
      return `Message too long${where}.\nSlack rejects messages above 40,000 characters (and recommends staying under 4,000).`;
    }
    if (slackCode === "is_archived") {
      return `Channel is archived${where}.\nUnarchive it or pick a live channel before writing.`;
    }
    if (slackCode === "no_text") {
      return `Slack rejected an empty message${where}.\nProvide a non-empty text body.`;
    }

    if (slackCode) {
      return `Slack API error${where}: ${slackCode}`;
    }
    return `Slack API error${where}: ${error.message}`;
  }
  return String(error);
}

/**
 * Describe a failure for a tool result. The text is passed through
 * `SecretsManager.redact` so a token or key carried in an upstream error
 * message or request URL never reaches the model.
 */
export function slackErrorMessage(error: unknown, context?: string): string {
  return SecretsManager.redact(describeSlackErrorMessage(error, context));
}

/** Render a byte count compactly, e.g. 2048 → "2.0 KiB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
