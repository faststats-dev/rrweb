import { defineConfig } from 'vitest/config';

/**
 * Runs every package's tests from the repo root (`bunx vitest`) and in editors.
 * CI and `bun run test` still run each package's own config through turbo.
 */
export default defineConfig({
  test: {
    projects: [
      'packages/*/vitest.config.ts',
      'packages/plugins/*/vitest.config.ts',
      // these packages run their tests with their vite.config.ts
      'packages/packer/vite.config.ts',
      'packages/rrweb-player/vite.config.ts',
    ],
  },
});
