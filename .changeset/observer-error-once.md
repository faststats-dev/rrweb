---
"@faststats-internal/rrweb": patch
---

Errors thrown while handling mouse move, scroll, resize, input and media events reach `errorHandler` once instead of twice, and errors in the mouse interaction observer reach it at all.
