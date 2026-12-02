import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    globals: true,
    exclude: ['test/monkey-patched.test.ts'],
  },
});
