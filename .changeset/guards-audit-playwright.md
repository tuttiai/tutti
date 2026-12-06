---
"@tuttiai/playwright": patch
---

URL guard audit fixes. The URL sanitiser now also refuses the cloud metadata host names, the IETF reserved 192.0.0.0/24, benchmarking 198.18.0.0/15, multicast and reserved 224.0.0.0 upwards including broadcast, IPv6 multicast and the IPv6 discard prefix.
