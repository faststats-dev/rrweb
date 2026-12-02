---
"@faststats-internal/rrweb-snapshot": patch
---

Snapshots inline a `<link>`'s own stylesheet instead of searching `document.styleSheets` for one with the same URL, which was slow on pages with many stylesheets and inlined CSS into `<link rel="preload">` elements. Custom elements are looked up only for tag names with a hyphen.
