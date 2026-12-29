---
"@tuttiai/telegram": patch
---

Audit of the Telegram voice outbound tools. `post_message`, `edit_message` and `send_photo` accept an optional `escape_text` flag that escapes MarkdownV2 or HTML reserved characters so agent text is sent literally (and cannot inject formatting or links), and the text and caption limits (4096 and 1024) are checked on the escaped text before the API call, with a clear error. A parse-entities failure now says how to fix it. A 429 reports Telegram's `retry_after` and says not to retry in a loop. The configured bot token is redacted from errors by exact match, so it cannot leak through a `/bot<token>/` request URL. `chat_id` must be a numeric id or an `@channel_username`, and `send_photo` accepts only an http(s) URL or a file_id.
