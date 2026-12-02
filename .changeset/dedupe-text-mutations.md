---
"@faststats-internal/rrweb": patch
---

Mutation events list each changed text node once. When a node's text changed several times in one batch, the event repeated the same final value for every change.
