---
"@tuttiai/rag": patch
---

URL guard audit fixes. The SSRF guard now also refuses 192.0.0.0/24, 198.18.0.0/15, multicast and reserved 224.0.0.0 upwards including broadcast, IPv6 multicast and the IPv6 discard prefix.
