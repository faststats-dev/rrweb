import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    globals: true,
    exclude: ['test/record/monkey-patched.test.ts'],
  },
});
