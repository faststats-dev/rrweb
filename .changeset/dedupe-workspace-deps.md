---
"@faststats-internal/rrweb-dom": patch
"@faststats-internal/rrweb-snapshot": patch
---

Import `@rrweb/types`, `@rrweb/utils`, `rrweb-snapshot` and `postcss` from their packages in the ES and CJS builds instead of bundling copies of them. Bundles that use several rrweb packages now get one copy of each (the `rrweb` bundle drops about 25% gzipped). `@rrweb/types` and `@rrweb/utils` are now dependencies rather than devDependencies.
