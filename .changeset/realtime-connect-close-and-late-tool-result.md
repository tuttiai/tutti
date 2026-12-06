---
"@tuttiai/realtime": patch
---

Fix `RealtimeClient.connect()` hanging when the socket closes before it opens, close the socket after a failed handshake, and stop a tool result arriving after the session has closed from raising an unhandled rejection.
