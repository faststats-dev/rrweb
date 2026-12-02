---
"@faststats-internal/rrweb": patch
---

The mutation buffer passes its options to node serialization as a whole instead of copying them one by one, 0.7 KB less minified.
