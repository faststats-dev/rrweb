---
"@faststats-internal/rrweb-record": patch
"@faststats-internal/rrweb-plugin-console-replay": patch
"@faststats-internal/rrweb-plugin-network-replay": patch
---

`record`, `rrweb-plugin-console-replay` and `rrweb-plugin-network-replay` now import `types` and `utils` instead of bundling their own copies, so an app that also uses `browser-client` or other plugins gets one copy of each. `record` no longer lists `rrweb` as a runtime dependency; its build never imported it.
