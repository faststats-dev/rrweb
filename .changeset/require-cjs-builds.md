---
"@faststats-internal/rrweb-types": patch
"@faststats-internal/rrweb-utils": patch
"@faststats-internal/rrweb-snapshot": patch
"@faststats-internal/rrweb-dom-nodejs": patch
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-player": patch
"@faststats-internal/rrweb-packer": patch
"@faststats-internal/rrweb-plugin-canvas-webrtc-record": patch
"@faststats-internal/rrweb-plugin-canvas-webrtc-replay": patch
"@faststats-internal/rrweb-plugin-console-record": patch
"@faststats-internal/rrweb-plugin-console-replay": patch
"@faststats-internal/rrweb-plugin-network-record": patch
"@faststats-internal/rrweb-plugin-network-replay": patch
"@faststats-internal/rrweb-plugin-sequential-id-record": patch
"@faststats-internal/rrweb-plugin-sequential-id-replay": patch
---

`require()` and the `main` field now load each package's CJS build instead of its UMD build. The UMD builds bundle every dependency, so CommonJS apps and tools that ignore `exports` (TypeScript `node10` resolution, older Jest) got extra copies of `types`, `utils` and `rrweb`, and `rrweb-player`'s `main` pointed at a 700 KB file. The exported names are unchanged. `unpkg` and `jsdelivr` still point at the UMD builds, and `packer`'s `unpkg` now does too.
