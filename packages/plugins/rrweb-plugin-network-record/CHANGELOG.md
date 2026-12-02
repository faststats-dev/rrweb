# @rrweb/rrweb-plugin-network-record

## 0.0.2

### Patch Changes

- [`34f15e4`](https://github.com/faststats-dev/rrweb/commit/34f15e423bdeb919c247b9c1e2b5c02971b53337) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - rrweb and the console record plugin now type-check with `strict` on.

  - `RecordPlugin.observer` is declared as a method, so a plugin can type its observer's options without a cast.
  - `patch` from rrweb-utils infers the type of the original function from the replacement.
  - The console plugin's stack parser keeps line and column numbers as the text the stack trace contained.

- Updated dependencies [[`8a822d3`](https://github.com/faststats-dev/rrweb/commit/8a822d3399ec43ac25fcde3fe0b6443f65078b68), [`aaa03d2`](https://github.com/faststats-dev/rrweb/commit/aaa03d2f1bfeeff73360550b4428ba898876dc1f), [`e5b018d`](https://github.com/faststats-dev/rrweb/commit/e5b018d59d23ac06d27bff0a3cba9f1dba3ff2e4), [`34f15e4`](https://github.com/faststats-dev/rrweb/commit/34f15e423bdeb919c247b9c1e2b5c02971b53337)]:
  - @faststats-internal/rrweb-types@0.0.2
  - @faststats-internal/rrweb@0.0.2
  - @faststats-internal/rrweb-utils@0.0.2

## 0.0.1

### Patch Changes

- [`d7df11f`](https://github.com/faststats-dev/rrweb/commit/d7df11f7c3ea625464dfb34e1abbadf870f5a9ed) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - ES and CJS builds now import their dependencies and peer dependencies instead of bundling copies of them, so apps that use several rrweb packages get one copy of each. `@rrweb/replay` and `@rrweb/all` stay self-contained, `@rrweb/record` bundles everything except `@rrweb/types` and `@rrweb/utils`, and UMD builds still bundle everything. `rrdom-nodejs` now imports `cssom`, `cssstyle` and `nwsapi` instead of calling `require()`, so its ES build loads in Node without a `require` shim.

- [`475ad4b`](https://github.com/faststats-dev/rrweb/commit/475ad4b7284d58c187bfe4d8df69279b1d5c9bc8) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - `require()` and the `main` field now load each package's CJS build instead of its UMD build. The UMD builds bundle every dependency, so CommonJS apps and tools that ignore `exports` (TypeScript `node10` resolution, older Jest) got extra copies of `types`, `utils` and `rrweb`, and `rrweb-player`'s `main` pointed at a 700 KB file. The exported names are unchanged. `unpkg` and `jsdelivr` still point at the UMD builds, and `packer`'s `unpkg` now does too.

- [`97ca5f7`](https://github.com/faststats-dev/rrweb/commit/97ca5f79b86b09918feba3da43be6efca7d603eb) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - Fix the `sideEffects` declarations. `rrweb` declared `false` while shipping `dist/style.css`, so webpack dropped `import '…/rrweb/dist/style.css'` in production builds; `rrweb`, `replay` and `all` now mark only their CSS as having side effects. Packages without import-time side effects now declare `"sideEffects": false`, so bundlers can drop them when unused. `browser-client` (which starts recording from a script tag on import) and `rrweb-player` (which bundles the Svelte runtime) keep their side effects.
- Updated dependencies [[`7767155`](https://github.com/faststats-dev/rrweb/commit/7767155b925b6bb63a98b2b33d58b0246f3e26aa), [`d7df11f`](https://github.com/faststats-dev/rrweb/commit/d7df11f7c3ea625464dfb34e1abbadf870f5a9ed), [`f3c2d0c`](https://github.com/faststats-dev/rrweb/commit/f3c2d0c2ed6af914d8e22aacd1c5e1d806f62ef7), [`475ad4b`](https://github.com/faststats-dev/rrweb/commit/475ad4b7284d58c187bfe4d8df69279b1d5c9bc8), [`97ca5f7`](https://github.com/faststats-dev/rrweb/commit/97ca5f79b86b09918feba3da43be6efca7d603eb), [`6098d32`](https://github.com/faststats-dev/rrweb/commit/6098d3279f8507c5c69cf7076aeb400d1b5eb545), [`4ad8c8f`](https://github.com/faststats-dev/rrweb/commit/4ad8c8fa1a60744ea99bdcc752c3c6d32650751f)]:
  - @faststats-internal/rrweb@0.0.1
  - @faststats-internal/rrweb-types@0.0.1
  - @faststats-internal/rrweb-utils@0.0.1

## 2.4.2

## 2.4.1

## 2.4.0

### Patch Changes

- [#2033](https://github.com/rrweb-io/rrweb/pull/2033) [`e3b61c0`](https://github.com/rrweb-io/rrweb/commit/e3b61c0ca87610862bae108288c3adecd9f46d23) Thanks [@Xnadir](https://github.com/Xnadir)! - Record each request's `startTime` and `endTime` at the sub-millisecond precision the browser reports, instead of rounding them to whole milliseconds, so `endTime - startTime` matches `duration`

## 2.3.1

## 2.3.0

## 2.2.2

## 2.2.1

## 2.2.0

## 2.1.7

## 2.1.6

## 2.1.5

## 2.1.4

## 2.1.3

## 2.1.2

## 2.1.1

## 2.1.0

### Minor Changes

- [#1689](https://github.com/rrweb-io/rrweb/pull/1689) [`6fe4fed`](https://github.com/rrweb-io/rrweb/commit/6fe4fed0fdce46b0562a0770a056f77e326bed79) Thanks [@crutch12](https://github.com/crutch12)! - Add the network-plugin
