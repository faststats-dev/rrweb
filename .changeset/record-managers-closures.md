---
"@faststats-internal/rrweb": patch
---

The canvas, stylesheet and processed node managers keep their state in closure variables instead of class fields, 1 KB less minified.
