---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-record": patch
"@faststats-internal/rrweb-snapshot": patch
"@faststats-internal/rrweb-types": patch
---

Canvas methods that only read, such as `getImageData` and `readPixels`, are no longer patched or recorded, and `constructor` of a context is left alone. Property changes of blocked canvases are no longer recorded. Patches that other code made to canvas methods and input setters are kept when recording stops.
