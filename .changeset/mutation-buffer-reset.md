---
"@faststats-internal/rrweb": patch
---

Recording: reset the mutation buffer after every batch, including batches whose changes were all filtered out (e.g. inside blocked elements). Stale text and attribute changes were re-processed on every later batch and could be emitted late, and removed nodes were kept in memory. Also avoid quadratic work when many nodes are removed at once, and copying the whole `cssRules` list on each `insertRule`/`deleteRule`.
