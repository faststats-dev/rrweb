---
"@faststats-internal/rrweb": patch
"@faststats-internal/replay": patch
"@faststats-internal/all": patch
"@faststats-internal/types": patch
"@faststats-internal/utils": patch
"@faststats-internal/packer": patch
"@faststats-internal/record": patch
"@faststats-internal/rrdom": patch
"@faststats-internal/rrdom-nodejs": patch
"@faststats-internal/rrweb-plugin-canvas-webrtc-record": patch
"@faststats-internal/rrweb-plugin-canvas-webrtc-replay": patch
"@faststats-internal/rrweb-plugin-console-record": patch
"@faststats-internal/rrweb-plugin-console-replay": patch
"@faststats-internal/rrweb-plugin-network-record": patch
"@faststats-internal/rrweb-plugin-network-replay": patch
"@faststats-internal/rrweb-plugin-sequential-id-record": patch
"@faststats-internal/rrweb-plugin-sequential-id-replay": patch
---

Fix the `sideEffects` declarations. `rrweb` declared `false` while shipping `dist/style.css`, so webpack dropped `import '…/rrweb/dist/style.css'` in production builds; `rrweb`, `replay` and `all` now mark only their CSS as having side effects. Packages without import-time side effects now declare `"sideEffects": false`, so bundlers can drop them when unused. `browser-client` (which starts recording from a script tag on import) and `rrweb-player` (which bundles the Svelte runtime) keep their side effects.
