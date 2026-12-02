import { defineConfig } from 'vitest/config';

/**
 * Runs every package's tests from the repo root (`yarn vitest`) and in editors.
 * CI and `yarn test` still run each package's own config through turbo.
 */
export default defineConfig({
  test: {
    projects: [
      'packages/*/vitest.config.ts',
      'packages/plugins/*/vitest.config.ts',
      // packer runs its tests with its vite.config.ts
      'packages/packer/vite.config.ts',
    ],
  },
});
