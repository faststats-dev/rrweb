---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-dom-nodejs": patch
"@faststats-internal/rrweb-player": patch
"@faststats-internal/rrweb-browser-client": patch
"@faststats-internal/rrweb-packer": patch
"@faststats-internal/rrweb-plugin-console-record": patch
"@faststats-internal/rrweb-plugin-network-record": patch
"@faststats-internal/rrweb-plugin-network-replay": patch
---

ES and CJS builds now import their dependencies and peer dependencies instead of bundling copies of them, so apps that use several rrweb packages get one copy of each. `@rrweb/replay` and `@rrweb/all` stay self-contained, `@rrweb/record` bundles everything except `@rrweb/types` and `@rrweb/utils`, and UMD builds still bundle everything. `rrdom-nodejs` now imports `cssom`, `cssstyle` and `nwsapi` instead of calling `require()`, so its ES build loads in Node without a `require` shim.
