---
"@faststats-internal/rrweb-plugin-network-record": patch
---

`XMLHttpRequest.open()` no longer throws for URLs with credentials, requests that reuse an `XMLHttpRequest` are recorded once, and patches that other code made to `fetch` and `open` are kept when recording stops.
