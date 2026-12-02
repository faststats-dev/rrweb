import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    globals: true,
    include: [
      'test/record/monkey-patched.test.ts',
      'test/record/untainted-prototypes.test.ts',
    ],
  },
});
