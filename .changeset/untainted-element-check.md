---
"@faststats-internal/rrweb-utils": patch
---

Treat `querySelector` and `querySelectorAll` as methods in the untainted Element check, so an unpatched page no longer creates a hidden iframe for Element (which Safari never removed) and the exported `querySelector()`/`querySelectorAll()` helpers no longer throw "Illegal invocation". Only the MutationObserver iframe is kept attached in Safari.
