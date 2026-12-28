---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-record": patch
"@faststats-internal/rrweb-snapshot": patch
"@faststats-internal/rrweb-types": patch
"@faststats-internal/rrweb-utils": patch
---

Simplify the recorder, which also makes it smaller, and fix bugs along the way:

- Shadow roots in iframes added while recording are observed, and nodes added to shadow roots in iframes have the `rootId` of the iframe.
- An invalid `blockClass` or `maskTextClass` no longer disables the matching selector.
- `rrweb-snapshot` exports `matchesClassOrSelector` and `maskText` instead of `classMatchesRegex`, and `maskInputValue` takes the element, the value and the masking options.
- `ICrossOriginIframeMirror.getId` and `getRemoteId` no longer take maps.
- `throttleOptions` no longer has `leading`, which nothing used.
