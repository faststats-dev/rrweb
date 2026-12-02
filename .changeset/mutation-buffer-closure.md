---
"@faststats-internal/rrweb": patch
---

The mutation buffer keeps its state in closure variables instead of class fields, which minifiers can shorten: 1.8 KB less minified.
