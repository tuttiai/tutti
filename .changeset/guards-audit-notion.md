---
"@tuttiai/notion": patch
---

URL guard audit fixes. The host check now also refuses IPv6 forms that embed a private IPv4 address (IPv4-compatible, NAT64, 6to4, Teredo, site-local), the cloud metadata host names, 192.0.0.0/24, 198.18.0.0/15, multicast and reserved 224.0.0.0 upwards, IPv6 multicast and the IPv6 discard prefix.
