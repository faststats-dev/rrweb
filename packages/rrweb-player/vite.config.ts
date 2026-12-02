import path from 'path';
import glob from 'fast-glob';
import {
  defaultClientConditions,
  defineConfig,
  mergeConfig,
  Plugin,
} from 'vite';
import config from '../../vite.config.default';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { emitDts, EmitDtsConfig } from 'svelte2tsx';
import { createRequire } from 'node:module';
import { copyFileSync } from 'node:fs';

const declarationDir = path.resolve('./types');
const require = createRequire(import.meta.url);
const svelteShimsPath = require.resolve('svelte2tsx/svelte-shims-v4.d.ts');

// Helper function to emit TypeScript definitions
async function generateDts(inputPath: string) {
  const config: EmitDtsConfig = {
    declarationDir: declarationDir,
    libRoot: path.dirname(inputPath),
    svelteShimsPath: svelteShimsPath,
  };

  try {
    await emitDts(config);
  } catch (error) {
    console.error(`Error generating .d.ts for ${inputPath}:`, error);
  }
}

function viteSvelteDts(): Plugin {
  return {
    name: 'vite-plugin-svelte-dts',
    apply: 'build',
    async buildStart(options) {
      console.log('Generating .d.ts files for Svelte components...');

      const { input } = options;
      if (typeof input === 'string') {
        await generateDts(input);
      } else if (Array.isArray(input)) {
        for (const file of input) {
          await generateDts(file);
        }
      } else {
        for (const file of Object.values(input)) {
          await generateDts(file);
        }
      }

      // copy .d.ts files to src directory
      const files = await glob('**/*.svelte.d.ts', {
        cwd: declarationDir,
        absolute: true,
      });
      for (const file of files) {
        // resolve the path relative to the src directory
        const dest = path.resolve('src', path.relative(declarationDir, file));
        copyFileSync(file, dest);
      }
    },
  };
}

/**
 * Since 5.59, compiled Svelte components import `svelte/internal/init-operations`,
 * which reads `window` as soon as the module is evaluated. The player bundles
 * the Svelte runtime, so importing it without a DOM (e.g. during SSR) would
 * throw. Only initialize the DOM operations when there is a DOM to render into.
 */
function guardSvelteDomInit(): Plugin {
  const call = 'init_operations();';
  return {
    name: 'guard-svelte-dom-init',
    transform(code, id) {
      const file = id.split('?')[0].replaceAll('\\', '/');
      if (!file.endsWith('/svelte/src/internal/init-operations.js')) return;
      if (!code.includes(call)) {
        this.error(`expected \`${call}\` in ${id}; update this plugin`);
      }
      return code.replace(call, `if (typeof window !== 'undefined') ${call}`);
    },
  };
}

// Compiler options and preprocessing come from svelte.config.js
const sveltePlugins = svelte() as Plugin[];
const baseConfig = config(
  path.resolve(__dirname, 'src/main.ts'),
  'rrwebPlayer',
  {
    plugins: [viteSvelteDts(), guardSvelteDomInit(), ...sveltePlugins],
    umdExport: 'default',
  },
);

export default defineConfig((env) =>
  mergeConfig(typeof baseConfig === 'function' ? baseConfig(env) : baseConfig, {
    resolve: {
      conditions: [...defaultClientConditions],
    },
    // public/ holds the dev page's demo events and styles, not package files.
    build: { copyPublicDir: false },
  }),
);
