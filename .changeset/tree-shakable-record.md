---
"@faststats-internal/rrweb": patch
---

Bundlers can now drop all of the recording code when an app imports only `Replayer` from `rrweb`. The `record.addCustomEvent`, `record.addAnnotation`, `record.freezePage`, `record.takeFullSnapshot` and `record.mirror` helpers are still available; they are now attached with a pure call instead of property assignments. A `Replayer`-only bundle shrinks from about 143 KB to 83 KB minified.
