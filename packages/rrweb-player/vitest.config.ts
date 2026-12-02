import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default defineConfig((env) =>
  mergeConfig(
    viteConfig(env),
    defineConfig({
      test: {
        environmentOptions: {
          happyDOM: {
            settings: {
              // Replayer needs a live about:blank iframe document.
              enableIframePageLoading: true,
            },
          },
        },
      },
    }),
  ),
);
