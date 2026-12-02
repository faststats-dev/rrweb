---
"@faststats-internal/rrweb": patch
---

The iframe manager and cross-origin iframe mirrors keep their state in closure variables instead of class fields, 2 KB less minified. Messages with no data posted to the page no longer make the cross-origin iframe message handler throw.
