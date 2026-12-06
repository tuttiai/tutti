---
"@tuttiai/web": patch
"@tuttiai/rag": patch
"@tuttiai/playwright": patch
---

The SSRF guards refuse IPv6 forms that embed or tunnel a private IPv4 address (IPv4-compatible, NAT64, 6to4, Teredo, site-local), and the web and RAG guards refuse the cloud metadata hostnames.
