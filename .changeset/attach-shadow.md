---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-record": patch
"@faststats-internal/rrweb-utils": patch
---

Patch `attachShadow` once instead of again on every full snapshot, which keeps patches that other code made to it. With `recordDOM: false`, `attachShadow` and input setters are not patched. `patch` of `rrweb-utils` is replaced by `overrideFunction` and `overrideProperty`.
