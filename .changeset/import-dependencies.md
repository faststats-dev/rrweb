---
"rrweb": patch
"rrdom-nodejs": patch
"rrweb-player": patch
"@rrweb/browser-client": patch
"@rrweb/packer": patch
"@rrweb/rrweb-plugin-console-record": patch
"@rrweb/rrweb-plugin-network-record": patch
"@rrweb/rrweb-plugin-network-replay": patch
---

ES and CJS builds now import their dependencies and peer dependencies instead of bundling copies of them, so apps that use several rrweb packages get one copy of each. `@rrweb/record`, `@rrweb/replay` and `@rrweb/all` stay self-contained, and UMD builds still bundle everything. `rrdom-nodejs` now imports `cssom`, `cssstyle` and `nwsapi` instead of calling `require()`, so its ES build loads in Node without a `require` shim.
