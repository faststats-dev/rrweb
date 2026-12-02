import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    // the CLI tests render real videos with playwright
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
