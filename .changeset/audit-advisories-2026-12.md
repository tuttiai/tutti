---
"@tuttiai/email": patch
"@tuttiai/web": patch
"@tuttiai/filesystem": patch
---

Clear the npm advisories published since November: `mailparser` 3.14.5 → 3.15.17 (domutils denial of service through html-to-text, which it now vendors with a nesting cap), `linkedom` 0.18.12 → 0.18.15 (css-what and css-select), and `glob` 11.1.0 → 14.0.9 (an AbortSignal bypass, and minimatch 11 for the globparts denial of service, since the filesystem voice's patterns come from tool input).
