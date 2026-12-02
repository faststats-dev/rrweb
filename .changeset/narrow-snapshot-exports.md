---
"@faststats-internal/rrweb-snapshot": patch
---

Export only the utilities other rrweb packages use: `Mirror`, `createMirror`, `isShadowRoot`, `isNativeShadowDom`, `maskInputValue`, `getInputType`, `toLowerCase` and `stringifyRule`. The other helpers in `utils.ts`, such as `absolutifyURLs` and `splitCssText`, are no longer part of the package's API.
