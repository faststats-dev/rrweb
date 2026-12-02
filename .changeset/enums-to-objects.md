---
"@faststats-internal/rrweb-types": patch
"@faststats-internal/rrweb": patch
---

`EventType`, `IncrementalSource`, `MouseInteractions`, `PointerTypes`, `CanvasContext`, `MediaInteractions`, `ReplayerEvents` and `NodeType` are now `as const` objects instead of TypeScript enums. Their values are unchanged, so existing recordings replay as before. The objects no longer map numbers back to names, and in type positions a single member is now written `typeof EventType.FullSnapshot`. This makes the record bundle about 1.1 KB smaller minified.
