---
"@faststats-internal/rrweb-snapshot": patch
---

`serializeNodeWithId` passes its options object on to child nodes instead of listing every option again, which makes the record bundle 2.3 KB smaller minified (0.3 KB gzipped).
