---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-types": patch
"@faststats-internal/rrweb-snapshot": patch
---

Remove the `hooks` record option and the `hooksParam` and `Arguments` types. Plugins and the `emit` callback cover what hooks were used for.

The record bundle is about 6 KB smaller minified (1.2 KB gzipped):

- Class fields are assigned in the constructor, so fields declared without a value emit no code and UMD builds need no `defineProperty` helper.
- The stylesheet and style declaration observers share one helper for patching CSSOM methods.
- Record shares the default input masking options with `snapshot` through the new `maskInputOptionsDefaults` export.
