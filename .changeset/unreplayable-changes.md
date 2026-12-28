---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-record": patch
---

Values that scripts set on inputs outside of the document are no longer recorded, as they could not be replayed. When resuming after `freezePage()` triggers a checkout, all pending changes are recorded before its full snapshot instead of some again after it.
