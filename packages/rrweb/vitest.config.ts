import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    globals: true,
    // Chrome can take longer than 10s to exit when suites run in parallel.
    hookTimeout: 30_000,
    exclude: ['test/record/monkey-patched.test.ts'],
  },
});
