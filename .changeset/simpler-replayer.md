---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-dom": patch
"@faststats-internal/rrweb-replay": patch
---

The replayer is about 8% smaller and no longer depends on `@xstate/fsm`:

- `replayer.service` and `replayer.speedService` keep `state`, `send` and `subscribe`. They have no `start` and `stop` anymore, and their `state` only has `value`, `context` and `matches`.
- `NodeType` of `@faststats-internal/rrweb-dom` is a plain object without the unused `PLACEHOLDER`.
