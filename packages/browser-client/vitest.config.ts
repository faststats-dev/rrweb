import { defineProject } from 'vitest/config';
import { browserClientBuildDefines } from './buildMetadata';

export default defineProject({
  define: browserClientBuildDefines(),
  test: {
    globals: true,
  },
});
