import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    globals: true,
    include: ['test/record/monkey-patched.test.ts'],
  },
});
