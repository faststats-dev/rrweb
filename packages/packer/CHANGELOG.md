# @rrweb/packer

## 0.0.5

### Patch Changes

- Updated dependencies [[`fca0d5d`](https://github.com/faststats-dev/rrweb/commit/fca0d5d0abca822381f601345564282f54ede76f), [`ddc7f9e`](https://github.com/faststats-dev/rrweb/commit/ddc7f9e4bacb6f1ecab002adbb37a0a6f540e29c), [`ffb5110`](https://github.com/faststats-dev/rrweb/commit/ffb51106116744f77c585cc64486552ef459e179), [`968029b`](https://github.com/faststats-dev/rrweb/commit/968029b4f56ce4dc96be5cd81b9db952a8fb35c1)]:
  - @faststats-internal/rrweb-types@0.0.5

## 0.0.4

### Patch Changes

- Updated dependencies []:
  - @faststats-internal/rrweb-types@0.0.4

## 0.0.3

### Patch Changes

- Updated dependencies []:
  - @faststats-internal/rrweb-types@0.0.3

## 0.0.2

### Patch Changes

- Updated dependencies [[`8a822d3`](https://github.com/faststats-dev/rrweb/commit/8a822d3399ec43ac25fcde3fe0b6443f65078b68), [`aaa03d2`](https://github.com/faststats-dev/rrweb/commit/aaa03d2f1bfeeff73360550b4428ba898876dc1f), [`e5b018d`](https://github.com/faststats-dev/rrweb/commit/e5b018d59d23ac06d27bff0a3cba9f1dba3ff2e4), [`34f15e4`](https://github.com/faststats-dev/rrweb/commit/34f15e423bdeb919c247b9c1e2b5c02971b53337)]:
  - @faststats-internal/rrweb-types@0.0.2

## 0.0.1

### Patch Changes

- [`d7df11f`](https://github.com/faststats-dev/rrweb/commit/d7df11f7c3ea625464dfb34e1abbadf870f5a9ed) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - ES and CJS builds now import their dependencies and peer dependencies instead of bundling copies of them, so apps that use several rrweb packages get one copy of each. `@rrweb/replay` and `@rrweb/all` stay self-contained, `@rrweb/record` bundles everything except `@rrweb/types` and `@rrweb/utils`, and UMD builds still bundle everything. `rrdom-nodejs` now imports `cssom`, `cssstyle` and `nwsapi` instead of calling `require()`, so its ES build loads in Node without a `require` shim.

- [`475ad4b`](https://github.com/faststats-dev/rrweb/commit/475ad4b7284d58c187bfe4d8df69279b1d5c9bc8) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - `require()` and the `main` field now load each package's CJS build instead of its UMD build. The UMD builds bundle every dependency, so CommonJS apps and tools that ignore `exports` (TypeScript `node10` resolution, older Jest) got extra copies of `types`, `utils` and `rrweb`, and `rrweb-player`'s `main` pointed at a 700 KB file. The exported names are unchanged. `unpkg` and `jsdelivr` still point at the UMD builds, and `packer`'s `unpkg` now does too.

- [`97ca5f7`](https://github.com/faststats-dev/rrweb/commit/97ca5f79b86b09918feba3da43be6efca7d603eb) Thanks [@LuggaPugga](https://github.com/LuggaPugga)! - Fix the `sideEffects` declarations. `rrweb` declared `false` while shipping `dist/style.css`, so webpack dropped `import '…/rrweb/dist/style.css'` in production builds; `rrweb`, `replay` and `all` now mark only their CSS as having side effects. Packages without import-time side effects now declare `"sideEffects": false`, so bundlers can drop them when unused. `browser-client` (which starts recording from a script tag on import) and `rrweb-player` (which bundles the Svelte runtime) keep their side effects.
- Updated dependencies [[`475ad4b`](https://github.com/faststats-dev/rrweb/commit/475ad4b7284d58c187bfe4d8df69279b1d5c9bc8), [`97ca5f7`](https://github.com/faststats-dev/rrweb/commit/97ca5f79b86b09918feba3da43be6efca7d603eb)]:
  - @faststats-internal/rrweb-types@0.0.1

## 2.4.2

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.4.2

## 2.4.1

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.4.1

## 2.4.0

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.4.0

## 2.3.1

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.3.1

## 2.3.0

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.3.0

## 2.2.2

### Patch Changes

- [#2009](https://github.com/rrweb-io/rrweb/pull/2009) [`756765f`](https://github.com/rrweb-io/rrweb/commit/756765f898c654696d25781c3d588f24177cfbc7) Thanks [@Juice10](https://github.com/Juice10)! - Restore UMD output for mapless JavaScript entrypoints, including the combined packer entry emitted by Vite 8. Bundle dependencies into each UMD entry so packer, pack, and unpack can run independently in browsers. Internal shared chunks no longer receive UMD wrappers.

- Updated dependencies []:
  - @rrweb/types@2.2.2

## 2.2.1

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.2.1

## 2.2.0

### Patch Changes

- [#1960](https://github.com/rrweb-io/rrweb/pull/1960) [`0d6fc66`](https://github.com/rrweb-io/rrweb/commit/0d6fc6685a0e99eb0cc7fd310e1d7e8164c74568) Thanks [@Juice10](https://github.com/Juice10)! - Update fflate from 0.4.8 to 0.4.9 and require at least 0.4.9 for event packing and unpacking.

- Updated dependencies [[`9b9a1ff`](https://github.com/rrweb-io/rrweb/commit/9b9a1ff30dd281d00317b0fbece3dbd90a9e0a80)]:
  - @rrweb/types@2.2.0

## 2.1.7

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.1.7

## 2.1.6

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.1.6

## 2.1.5

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.1.5

## 2.1.4

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.1.4

## 2.1.3

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.1.3

## 2.1.2

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.1.2

## 2.1.1

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.1.1

## 2.1.0

### Patch Changes

- Updated dependencies [[`6fe4fed`](https://github.com/rrweb-io/rrweb/commit/6fe4fed0fdce46b0562a0770a056f77e326bed79)]:
  - @rrweb/types@2.1.0

## 2.0.1

### Patch Changes

- Updated dependencies []:
  - @rrweb/types@2.0.1

## 2.0.0

### Major Changes

- [#1497](https://github.com/rrweb-io/rrweb/pull/1497) [`2606a2a`](https://github.com/rrweb-io/rrweb/commit/2606a2a28f2a6d897b8ae4ea3ec40ef0eeacbfaf) Thanks [@Juice10](https://github.com/Juice10)! - Split plugins out of rrweb and move them into their own packages: @rrweb/packer, @rrweb/rrweb-plugin-canvas-webrtc-record, @rrweb/rrweb-plugin-canvas-webrtc-replay, @rrweb/rrweb-plugin-sequential-id-record, @rrweb/rrweb-plugin-sequential-id-replay, @rrweb/rrweb-plugin-console-record, @rrweb/rrweb-plugin-console-replay. Check out the README of each package for more information or check out https://github.com/rrweb-io/rrweb/pull/1033 to see the changes.

- [#1497](https://github.com/rrweb-io/rrweb/pull/1497) [`2606a2a`](https://github.com/rrweb-io/rrweb/commit/2606a2a28f2a6d897b8ae4ea3ec40ef0eeacbfaf) Thanks [@Juice10](https://github.com/Juice10)! - Distributed files have new filenames, paths and extensions. **Important: If you reference distributed files or types directly, you might have to update your paths/filenames. E.g. you import from `rrweb/typings/...` or `rrdom/es`. However you run `import rrweb from 'rrweb'` you won't notice a difference with this change.** If you include rrweb files directly in a script tag, you might have to update that path to include a the `.umd.cjs` files instead. All `.js` files now use ES modules which can be used in modern browsers, node.js and bundlers that support ES modules. All npm packages now also ship `.cjs` and `.umd.cjs` files. The `.umd.cjs` files are CommonJS modules that bundle all files together to make it easy to ship one file to browser environments (similar to the previous `.js` files). The `.cjs` files are CommonJS modules that can be used in older Node.js environments. Types should be better defined in `package.json` and if you need specific types they might be exported from new packages (for example `PlayerMachineState` and `SpeedMachineState` are now exported from `@rrweb/replay`). Check the `package.json`'s `main` and `exports` field for the available files.

### Patch Changes

- [`db20184`](https://github.com/rrweb-io/rrweb/commit/db201841accd2b5df3cd7c88779aa62ab158501c) Thanks [@Juice10](https://github.com/Juice10)! - Keep package version in sync with other packages

- [#1762](https://github.com/rrweb-io/rrweb/pull/1762) [`22bc4c3`](https://github.com/rrweb-io/rrweb/commit/22bc4c334e88f0b8ee5488d9e1e95cd8093a15c8) Thanks [@Juice10](https://github.com/Juice10)! - Drop base64 inlined worker source from all bundles

- [#1704](https://github.com/rrweb-io/rrweb/pull/1704) [`33e01f5`](https://github.com/rrweb-io/rrweb/commit/33e01f5f005580cbab23d2d4c60dd25c0245d8f0) Thanks [@eoghanmurray](https://github.com/eoghanmurray)! - Provide a /umd/ output folder alongside the /dist/ one so that we can serve UMD (Universal Module Definition) files with a .js extension, without upsetting expectations set by package.json that all .js files in /dist/ are modules

- Updated dependencies [[`0f0a532`](https://github.com/rrweb-io/rrweb/commit/0f0a532a2ca6b9a71acefcf3af4415beb47db0bb), [`d872d28`](https://github.com/rrweb-io/rrweb/commit/d872d2809e3ec8d6ff5d3d5f43bc81aff70e7548), [`efdc167`](https://github.com/rrweb-io/rrweb/commit/efdc167ca6c039d04af83612e3d92498bb9b41a7), [`979d2b1`](https://github.com/rrweb-io/rrweb/commit/979d2b1847a3d05e2731722952e4d6bd8be54f40), [`2606a2a`](https://github.com/rrweb-io/rrweb/commit/2606a2a28f2a6d897b8ae4ea3ec40ef0eeacbfaf), [`335639a`](https://github.com/rrweb-io/rrweb/commit/335639af9b0ce7f70eb0f38ce113d877c7325158), [`123a81e`](https://github.com/rrweb-io/rrweb/commit/123a81e12d072cd95d701231176d7eb2d03b3961), [`33e01f5`](https://github.com/rrweb-io/rrweb/commit/33e01f5f005580cbab23d2d4c60dd25c0245d8f0), [`c278d06`](https://github.com/rrweb-io/rrweb/commit/c278d068a0e2f1175cce7cc63920ac1fbf4783cf)]:
  - @rrweb/types@2.0.0

## 2.0.0-alpha.17&mdash;20

Patch Changes only following changes to @rrweb/types

### Patch Changes

- [`db20184`](https://github.com/rrweb-io/rrweb/commit/db201841accd2b5df3cd7c88779aa62ab158501c) Thanks [@Juice10](https://github.com/Juice10)! - Keep package version in sync with other packages

- Updated dependencies [[`335639a`](https://github.com/rrweb-io/rrweb/commit/335639af9b0ce7f70eb0f38ce113d877c7325158)]:
  - @rrweb/types (2.0.0-alpha.17&mdash;20)

## 2.0.0-alpha.15

### Major Changes

- [#1497](https://github.com/rrweb-io/rrweb/pull/1497) [`2606a2a`](https://github.com/rrweb-io/rrweb/commit/2606a2a28f2a6d897b8ae4ea3ec40ef0eeacbfaf) Thanks [@Juice10](https://github.com/Juice10)! - Split plugins out of rrweb and move them into their own packages: @rrweb/packer, @rrweb/rrweb-plugin-canvas-webrtc-record, @rrweb/rrweb-plugin-canvas-webrtc-replay, @rrweb/rrweb-plugin-sequential-id-record, @rrweb/rrweb-plugin-sequential-id-replay, @rrweb/rrweb-plugin-console-record, @rrweb/rrweb-plugin-console-replay. Check out the README of each package for more information or check out https://github.com/rrweb-io/rrweb/pull/1033 to see the changes.

- [#1497](https://github.com/rrweb-io/rrweb/pull/1497) [`2606a2a`](https://github.com/rrweb-io/rrweb/commit/2606a2a28f2a6d897b8ae4ea3ec40ef0eeacbfaf) Thanks [@Juice10](https://github.com/Juice10)! - Distributed files have new filenames, paths and extensions. **Important: If you reference distributed files or types directly, you might have to update your paths/filenames. E.g. you import from `rrweb/typings/...` or `rrdom/es`. However you run `import rrweb from 'rrweb'` you won't notice a difference with this change.** If you include rrweb files directly in a script tag, you might have to update that path to include a the `.umd.cjs` files instead. All `.js` files now use ES modules which can be used in modern browsers, node.js and bundlers that support ES modules. All npm packages now also ship `.cjs` and `.umd.cjs` files. The `.umd.cjs` files are CommonJS modules that bundle all files together to make it easy to ship one file to browser environments (similar to the previous `.js` files). The `.cjs` files are CommonJS modules that can be used in older Node.js environments. Types should be better defined in `package.json` and if you need specific types they might be exported from new packages (for example `PlayerMachineState` and `SpeedMachineState` are now exported from `@rrweb/replay`). Check the `package.json`'s `main` and `exports` field for the available files.

### Patch Changes

- Updated dependencies [[`2606a2a`](https://github.com/rrweb-io/rrweb/commit/2606a2a28f2a6d897b8ae4ea3ec40ef0eeacbfaf)]:
  - @rrweb/types@2.0.0-alpha.15
