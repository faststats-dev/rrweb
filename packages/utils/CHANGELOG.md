# @rrweb/utils

## 0.0.5

### Patch Changes

- [`ba7b728`](https://github.com/faststats-dev/rrweb/commit/ba7b728fe9dcdc2d62c4f4d712653ea411ccdda9) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - Patch `attachShadow` once instead of again on every full snapshot, which keeps patches that other code made to it. With `recordDOM: false`, `attachShadow` and input setters are not patched. `patch` of `rrweb-utils` is replaced by `overrideFunction` and `overrideProperty`.

- [`ddc7f9e`](https://github.com/faststats-dev/rrweb/commit/ddc7f9e4bacb6f1ecab002adbb37a0a6f540e29c) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - Keep patches that other code made to stylesheet methods, `adoptedStyleSheets`, fonts and the console when recording stops, with the new `overrideProperty` and `overrideFunction` of `rrweb-utils`. `addRule` and `removeRule` keep their native behavior, `new FontFace()` is an instance of `FontFace` again with `collectFonts`, and `customElements.define` is no longer patched, so `CustomElement` events, which the replayer ignored, are no longer recorded.

- [`968029b`](https://github.com/faststats-dev/rrweb/commit/968029b4f56ce4dc96be5cd81b9db952a8fb35c1) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - Simplify the recorder, which also makes it smaller, and fix bugs along the way:

  - Shadow roots in iframes added while recording are observed, and nodes added to shadow roots in iframes have the `rootId` of the iframe.
  - An invalid `blockClass` or `maskTextClass` no longer disables the matching selector.
  - `rrweb-snapshot` exports `matchesClassOrSelector` and `maskText` instead of `classMatchesRegex`, and `maskInputValue` takes the element, the value and the masking options.
  - `ICrossOriginIframeMirror.getId` and `getRemoteId` no longer take maps.
  - `throttleOptions` no longer has `leading`, which nothing used.

## 0.0.4

No changes in this release.

## 0.0.3

No changes in this release.

## 0.0.2

### Patch Changes

- [`34f15e4`](https://github.com/faststats-dev/rrweb/commit/34f15e423bdeb919c247b9c1e2b5c02971b53337) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - rrweb and the console record plugin now type-check with `strict` on.

  - `RecordPlugin.observer` is declared as a method, so a plugin can type its observer's options without a cast.
  - `patch` from rrweb-utils infers the type of the original function from the replacement.
  - The console plugin's stack parser keeps line and column numbers as the text the stack trace contained.

## 0.0.1

### Patch Changes

- [`475ad4b`](https://github.com/faststats-dev/rrweb/commit/475ad4b7284d58c187bfe4d8df69279b1d5c9bc8) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - `require()` and the `main` field now load each package's CJS build instead of its UMD build. The UMD builds bundle every dependency, so CommonJS apps and tools that ignore `exports` (TypeScript `node10` resolution, older Jest) got extra copies of `types`, `utils` and `rrweb`, and `rrweb-player`'s `main` pointed at a 700 KB file. The exported names are unchanged. `unpkg` and `jsdelivr` still point at the UMD builds, and `packer`'s `unpkg` now does too.

- [`97ca5f7`](https://github.com/faststats-dev/rrweb/commit/97ca5f79b86b09918feba3da43be6efca7d603eb) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - Fix the `sideEffects` declarations. `rrweb` declared `false` while shipping `dist/style.css`, so webpack dropped `import '…/rrweb/dist/style.css'` in production builds; `rrweb`, `replay` and `all` now mark only their CSS as having side effects. Packages without import-time side effects now declare `"sideEffects": false`, so bundlers can drop them when unused. `browser-client` (which starts recording from a script tag on import) and `rrweb-player` (which bundles the Svelte runtime) keep their side effects.

- [`4ad8c8f`](https://github.com/faststats-dev/rrweb/commit/4ad8c8fa1a60744ea99bdcc752c3c6d32650751f) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - Treat `querySelector` and `querySelectorAll` as methods in the untainted Element check, so an unpatched page no longer creates a hidden iframe for Element (which Safari never removed) and the exported `querySelector()`/`querySelectorAll()` helpers no longer throw "Illegal invocation". Only the MutationObserver iframe is kept attached in Safari.

## 2.4.2

## 2.4.1

## 2.4.0

### Patch Changes

- [#1770](https://github.com/rrweb-io/rrweb/pull/1770) [`15f2a02`](https://github.com/rrweb-io/rrweb/commit/15f2a02c452ad121570e6624d70e983bc21a6155) Thanks [@heathdutton](https://github.com/heathdutton)! - Remove the temporary iframe used by `getUntaintedPrototype` when it bails out early or throws, so it no longer leaks into the page

## 2.3.1

## 2.3.0

## 2.2.2

## 2.2.1

### Patch Changes

- [#1633](https://github.com/rrweb-io/rrweb/pull/1633) [`2bc4f89`](https://github.com/rrweb-io/rrweb/commit/2bc4f89beb7f99a987817703031e3a15c75d0c10) Thanks [@pauldambra](https://github.com/pauldambra)! - AngularJS: Load unpatched versions of browser APIs from the `zone` object when present (Angular monkeypatches them), so we don't need to apply our own monkeypatch avoidance mechanism.

## 2.2.0

### Patch Changes

- [#1971](https://github.com/rrweb-io/rrweb/pull/1971) [`235ae85`](https://github.com/rrweb-io/rrweb/commit/235ae85e501bae64db7a46b2a773b8390737822c) Thanks [@eoghanmurray](https://github.com/eoghanmurray)! - Fix record-side memory leaks and duplicate mutation emission:

  - Stopping a recording now releases the root document's mutation buffer and observer — previously the document observer was only disconnected, so each start/stop cycle leaked one buffer — and removes the cross-origin iframe `message` listener.
  - A same-origin iframe is observed once instead of re-observed on every full snapshot (`checkoutEveryNth`/`checkoutEveryNms`/manual `takeFullSnapshot`), so a single iframe mutation is no longer emitted once per checkout; its observers are also released when the iframe is removed or navigates away.
  - The untainted-`MutationObserver` helper iframe used on WebKit/Safari is reference-counted, so it is torn down only when the last observer stops and will get rebuilt for a later recording.

## 2.1.7

## 2.1.6

## 2.1.5

## 2.1.4

## 2.1.3

## 2.1.2

## 2.1.1

## 2.1.0

## 2.0.1

### Patch Changes

- [#1854](https://github.com/rrweb-io/rrweb/pull/1854) [`5f52d63`](https://github.com/rrweb-io/rrweb/commit/5f52d63636b3246bd5b6ba99a93cba41c5d981cb) Thanks [@eoghanmurray](https://github.com/eoghanmurray)! - Fix broken MutationObserver in Webkit/Safari when a webpage has been monkey patched by a 3rd party library

## 2.0.0

### Patch Changes

- [#1840](https://github.com/rrweb-io/rrweb/pull/1840) [`6db8f71`](https://github.com/rrweb-io/rrweb/commit/6db8f71033ec289e4550f76b4864b94c118d9ea5) Thanks [@Juice10](https://github.com/Juice10)! - Add the rrweb browser client package and move `nowTimestamp` into `@rrweb/utils` so the client can avoid importing through `rrweb/utils`.

- [#1631](https://github.com/rrweb-io/rrweb/pull/1631) [`88ea2d0`](https://github.com/rrweb-io/rrweb/commit/88ea2d05c1869026111c91f7aa14ea7a7193fcd8) Thanks [@pauldambra](https://github.com/pauldambra)! - Move patch function into @rrweb/utils to improve bundling

- [#1704](https://github.com/rrweb-io/rrweb/pull/1704) [`33e01f5`](https://github.com/rrweb-io/rrweb/commit/33e01f5f005580cbab23d2d4c60dd25c0245d8f0) Thanks [@eoghanmurray](https://github.com/eoghanmurray)! - Provide a /umd/ output folder alongside the /dist/ one so that we can serve UMD (Universal Module Definition) files with a .js extension, without upsetting expectations set by package.json that all .js files in /dist/ are modules

- [#1509](https://github.com/rrweb-io/rrweb/pull/1509) [`be6bf52`](https://github.com/rrweb-io/rrweb/commit/be6bf52c248c35de1b3491e3a3440ff61f876414) Thanks [@Juice10](https://github.com/Juice10)! - Reverse monkey patch built in methods to support LWC (and other frameworks like angular which monkey patch built in methods).

- [#1763](https://github.com/rrweb-io/rrweb/pull/1763) [`6388fb5`](https://github.com/rrweb-io/rrweb/commit/6388fb5a468e1a860ab8bb5c6826c811dcc3100c) Thanks [@wfk007](https://github.com/wfk007)! - fix: wujie monkeypatches ownerDocument

## 2.0.0-alpha.20

### Patch Changes

- [#1763](https://github.com/rrweb-io/rrweb/pull/1763) [`6388fb5`](https://github.com/rrweb-io/rrweb/commit/6388fb5a468e1a860ab8bb5c6826c811dcc3100c) Thanks [@wfk007](https://github.com/wfk007)! - fix: wujie monkeypatches ownerDocument

## 2.0.0-alpha.19

### Patch Changes

- [#1631](https://github.com/rrweb-io/rrweb/pull/1631) [`88ea2d0`](https://github.com/rrweb-io/rrweb/commit/88ea2d05c1869026111c91f7aa14ea7a7193fcd8) Thanks [@pauldambra](https://github.com/pauldambra)! - Move patch function into @rrweb/utils to improve bundling

## 2.0.0-alpha.17

### Patch Changes

- [#1509](https://github.com/rrweb-io/rrweb/pull/1509) [`be6bf52`](https://github.com/rrweb-io/rrweb/commit/be6bf52c248c35de1b3491e3a3440ff61f876414) Thanks [@Juice10](https://github.com/Juice10)! - Reverse monkey patch built in methods to support LWC (and other frameworks like angular which monkey patch built in methods).
