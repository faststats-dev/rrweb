---
"@faststats-internal/rrweb-snapshot": patch
"@faststats-internal/rrweb": patch
---

Replay no longer depends on postcss. The two rewrites rrweb applies to recorded CSS (adding `.\:hover` selector variants and turning `min/max-device-width/height` into `min/max-width/height`) are now done by a small scanner that copies all other text through unchanged. This removes about 55 KB of minified code from replay bundles. CSS that postcss could not parse, such as a stylesheet cut off mid-rule, is now adapted instead of being left as is.
