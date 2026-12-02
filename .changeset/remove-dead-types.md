---
"@faststats-internal/rrweb-types": patch
"@faststats-internal/rrweb-snapshot": patch
---

Remove the unused `assetEvent`, `assetEventWithTime`, `assetParam`, `assetCallback`, `SerializedCssTextArg` and `NetworkEvent` types. Nothing records or replays asset events. rrweb-snapshot now re-exports `KeepIframeSrcFn` from rrweb-types instead of defining its own copy.
