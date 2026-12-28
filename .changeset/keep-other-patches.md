---
"@faststats-internal/rrweb": patch
"@faststats-internal/rrweb-record": patch
"@faststats-internal/rrweb-types": patch
"@faststats-internal/rrweb-utils": patch
"@faststats-internal/rrweb-plugin-console-record": patch
---

Keep patches that other code made to stylesheet methods, `adoptedStyleSheets`, fonts and the console when recording stops, with the new `overrideProperty` and `overrideFunction` of `rrweb-utils`. `addRule` and `removeRule` keep their native behavior, `new FontFace()` is an instance of `FontFace` again with `collectFonts`, and `customElements.define` is no longer patched, so `CustomElement` events, which the replayer ignored, are no longer recorded.
