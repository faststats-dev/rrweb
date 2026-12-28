# @rrweb/rrweb-plugin-network-record

## 0.0.5

### Patch Changes

- [`c52bdae`](https://github.com/faststats-dev/rrweb/commit/c52bdae3525a7f9ae9dbcde83626bee97bf57649) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - Recording headers or bodies no longer gets in the way of the page:

  - `fetch` returns its response right away instead of waiting up to 500 ms for each recorded body. Response bodies are read in the background, up to 1,000,000 characters or 10 seconds, and marked when truncated. Bodies of `text/event-stream` responses are not recorded.
  - Requests always have a status, start and end time, also after the 250 entries that browsers keep. They are measured by the plugin: without its body, a `fetch` request ends when its response headers arrive.
  - `XMLHttpRequest.open()` no longer throws for URLs with credentials, and credentials are left out of all recorded URLs.
  - Requests that reuse an `XMLHttpRequest` are recorded once, nothing is recorded after stopping, and patches that other code made to `fetch` and `XMLHttpRequest` are kept.

- Updated dependencies [[`ba7b728`](https://github.com/faststats-dev/rrweb/commit/ba7b728fe9dcdc2d62c4f4d712653ea411ccdda9), [`fca0d5d`](https://github.com/faststats-dev/rrweb/commit/fca0d5d0abca822381f601345564282f54ede76f), [`23af64f`](https://github.com/faststats-dev/rrweb/commit/23af64fa2a2c23d5e37e4e22ceb12f4f0674c5e8), [`ddc7f9e`](https://github.com/faststats-dev/rrweb/commit/ddc7f9e4bacb6f1ecab002adbb37a0a6f540e29c), [`ffb5110`](https://github.com/faststats-dev/rrweb/commit/ffb51106116744f77c585cc64486552ef459e179), [`53c532c`](https://github.com/faststats-dev/rrweb/commit/53c532c1b69b21bac4eba32d59df0f46006cebdf), [`968029b`](https://github.com/faststats-dev/rrweb/commit/968029b4f56ce4dc96be5cd81b9db952a8fb35c1), [`7712380`](https://github.com/faststats-dev/rrweb/commit/7712380492d0c26b34b6c3b1c8cd6b41bf70d420), [`feeaf13`](https://github.com/faststats-dev/rrweb/commit/feeaf1314d1447af199d58ff29ada1edf08aa8af)]:
  - @faststats-internal/rrweb@0.0.5
  - @faststats-internal/rrweb-utils@0.0.5
  - @faststats-internal/rrweb-types@0.0.5

## 0.0.4

### Patch Changes

- Updated dependencies [[`d48015c`](https://github.com/faststats-dev/rrweb/commit/d48015c34034083075a2e66e3fd688e6c031627e)]:
  - @faststats-internal/rrweb@0.0.4
  - @faststats-internal/rrweb-types@0.0.4
  - @faststats-internal/rrweb-utils@0.0.4

## 0.0.3

### Patch Changes

- Updated dependencies [[`1607194`](https://github.com/faststats-dev/rrweb/commit/1607194a3f1c8a4defcf76ae4ddadcca28ef9091), [`5d4f133`](https://github.com/faststats-dev/rrweb/commit/5d4f13334ffab42f580afa10116ff033c2f077d3), [`6d8b6c1`](https://github.com/faststats-dev/rrweb/commit/6d8b6c1ec2b94f394af8ec07d5c60b472daf88ce), [`1eb2aea`](https://github.com/faststats-dev/rrweb/commit/1eb2aeabd917fae9f65bcba5deb26a532179e0bf), [`1abb73e`](https://github.com/faststats-dev/rrweb/commit/1abb73e53b332126570f6ba0a72805c0fccf9e31), [`151457a`](https://github.com/faststats-dev/rrweb/commit/151457ad8c61e33285936b5496e17362cdf452b1), [`dfc9b5f`](https://github.com/faststats-dev/rrweb/commit/dfc9b5f7c0f6849a4049d38a017f163652ff58a0), [`d3c1a95`](https://github.com/faststats-dev/rrweb/commit/d3c1a95958cd926cd7731d7c58f1367eb8a7ac4a), [`29deceb`](https://github.com/faststats-dev/rrweb/commit/29decebbd1857cfbb1eb0957f9096a44b4f02e7d), [`38f1ec1`](https://github.com/faststats-dev/rrweb/commit/38f1ec1d225e1287b79b709a2627cf5c19442f99), [`c11eac6`](https://github.com/faststats-dev/rrweb/commit/c11eac6e29499cb53008e0e6eee3357360c9c6bb)]:
  - @faststats-internal/rrweb@0.0.3
  - @faststats-internal/rrweb-types@0.0.3
  - @faststats-internal/rrweb-utils@0.0.3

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
