---
"@faststats-internal/rrweb": patch
---

Stop flushing canvas mutations when recording stops. Each `record()` call with `recordCanvas` left a `requestAnimationFrame` loop running forever.
