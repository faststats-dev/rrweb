import { defineProject } from 'vitest/config';
import { resolve } from 'node:path';

export default defineProject({
  resolve: {
    alias: {
      '@faststats-internal/utils': resolve(__dirname, '../../utils/src'),
    },
  },
});
