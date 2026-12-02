/// <reference types="vite/client" />
import dts from 'vite-plugin-dts';
import {
  copyFileSync,
  mkdirSync,
  existsSync,
  readFileSync,
  realpathSync,
} from 'node:fs';
import { defineConfig, LibraryOptions, LibraryFormats, Plugin } from 'vite';
import { build } from 'esbuild';
import { rolldown, type Plugin as RolldownPlugin } from 'rolldown';
import { resolve, dirname, isAbsolute, sep } from 'path';
import { visualizer } from 'rollup-plugin-visualizer';

// don't empty out dir if --watch flag is passed
const emptyOutDir = !process.argv.includes('--watch');
/**
 * Chrome web store does not allow base64 inline workers.
 * For chrome extension, we need to disable worker inlining to pass the review.
 */
const disableWorkerInlining = process.env.DISABLE_WORKER_INLINING === 'true';

/** Names of the dependencies of the package being built, from its package.json. */
function packageDependencies(): string[] {
  const pkg = JSON.parse(
    readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'),
  ) as {
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
  };
  return Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies });
}

/**
 * Rolldown does not read the source maps of its input files, so chain the
 * maps Vite wrote next to its output back to the original sources.
 */
function inputSourceMaps(): RolldownPlugin {
  return {
    name: 'input-source-maps',
    load(id) {
      const map = `${id}.map`;
      if (!existsSync(map)) return null;
      return {
        code: readFileSync(id, 'utf8'),
        map: readFileSync(map, 'utf8'),
      };
    },
  };
}

/**
 * The ES output imports the package's dependencies. Resolve those imports
 * from the package rather than from wherever the output was written, so the
 * UMD build bundles them even when the output is outside the package. Imports
 * made by the dependencies themselves resolve normally, which keeps their
 * `browser` field mappings.
 */
function resolveFromPackage(root: string, outDir: string): RolldownPlugin {
  const importer = resolve(root, 'package.json');
  // Rolldown reports importers by their real path.
  const output = realpathSync(outDir) + sep;
  return {
    name: 'resolve-from-package',
    resolveId(source, from, options) {
      const bare = !/^[.\0]/.test(source) && !isAbsolute(source);
      if (!bare || !from?.startsWith(output)) return null;
      return this.resolve(source, importer, { ...options, skipSelf: true });
    },
  };
}

// An inlined worker runs from a blob or data URL, so its source map can't load.
function inlineWorkerNoSourceMap(): Plugin {
  return {
    name: 'inline-worker-no-source-map',
    generateBundle(_, bundle) {
      for (const [fileName, file] of Object.entries(bundle)) {
        if (file.type === 'chunk') {
          file.code = file.code.replace(
            /\n?\/\/# sourceMappingURL=\S+\s*$/,
            '',
          );
          file.map = null;
        } else if (fileName.endsWith('.map')) {
          delete bundle[fileName];
        }
      }
    },
  };
}

const DEFAULT_EXPORT_ENTRY = '\0umd-default-export';

/**
 * A UMD global can only be one value, so expose just the default export of
 * an entry that also has named exports.
 */
function defaultExportEntry(input: string): RolldownPlugin {
  return {
    name: 'umd-default-export',
    resolveId(id) {
      return id === DEFAULT_EXPORT_ENTRY ? id : null;
    },
    load(id) {
      if (id !== DEFAULT_EXPORT_ENTRY) return null;
      return `export { default } from ${JSON.stringify(input)};`;
    },
  };
}

export function minifyAndUMDPlugin({
  name,
  outDir,
  umdExport,
}: {
  name: LibraryOptions['name'];
  outDir: string;
  umdExport?: 'default';
}): Plugin {
  const logFile = (output: string) => {
    const filename = output.replace(
      new RegExp(`^.+[/\\\\](${outDir}[/\\\\])`),
      '$1',
    );
    console.log(filename);
    console.log(`${filename}.map`);
  };

  let root = process.cwd();

  return {
    name: 'minify-plugin',
    configResolved(config) {
      root = config.root;
    },
    async writeBundle(outputOptions, bundle) {
      for (const file of Object.values(bundle)) {
        const inputFilePath = resolve(outputOptions.dir!, file.fileName);
        const baseFileName = file.fileName.replace(/\.(cjs|js|mjs|css)$/, '');
        const outputFilePath = resolve(outputOptions.dir!, baseFileName);

        if (file.type === 'asset' && file.fileName.endsWith('.css')) {
          const output = `${outputFilePath}.min.css`;
          await build({
            entryPoints: [inputFilePath],
            outfile: output,
            minify: true,
            sourcemap: true,
          });
          logFile(output);
          continue;
        }

        // Only public entries need UMD builds, not their shared chunks.
        // Build them from the ES output so Rolldown sees real module exports.
        if (
          outputOptions.format !== 'es' ||
          file.type !== 'chunk' ||
          !file.isEntry
        ) {
          continue;
        }
        const umdDir = resolve(dirname(outputOptions.dir!), 'umd');
        mkdirSync(umdDir, { recursive: true });
        // UMD entrypoints must also work without a module loader or sibling
        // files, so bundle the entry with all of its chunks.
        const umdBundle = await rolldown({
          input: umdExport === 'default' ? DEFAULT_EXPORT_ENTRY : inputFilePath,
          platform: 'browser',
          // Not es2020: QQ Browser 14.9, in `defaults`, lacks `?.`.
          transform: { target: 'es2019' },
          plugins: [
            inputSourceMaps(),
            defaultExportEntry(inputFilePath),
            resolveFromPackage(root, outputOptions.dir!),
          ],
        });
        try {
          for (const minify of [false, true]) {
            const suffix = minify ? '.min' : '';
            const output = `${outputFilePath}.umd${suffix}.cjs`;
            await umdBundle.write({
              file: output,
              format: 'umd',
              name,
              exports: umdExport === 'default' ? 'default' : 'named',
              minify,
              comments: minify
                ? { legal: true, annotation: false, jsdoc: false }
                : true,
              sourcemap: true,
            });
            logFile(output);
            // Workaround because jsDelivr does not use correct MIME types for .umd.cjs.
            // More info: https://github.com/jsdelivr/jsdelivr/issues/18584 https://github.com/rrweb-io/rrweb/pull/1704
            copyFileSync(
              output,
              resolve(umdDir, `${baseFileName}${suffix}.js`),
            );
          }
        } finally {
          await umdBundle.close();
        }
      }
    },
  };
}

export default function (
  entry: LibraryOptions['entry'],
  name: LibraryOptions['name'],
  options?: {
    outputDir?: string;
    fileName?: string;
    plugins?: Plugin[];
    umdExport?: 'default';
    /**
     * ES and CJS builds import the package's dependencies and
     * peerDependencies instead of bundling them, so an app that uses several
     * rrweb packages gets one copy of each. Set this for packages that are
     * meant to be a self-contained subset of another one. UMD builds always
     * bundle everything.
     */
    bundleDependencies?: boolean;
  },
) {
  const {
    fileName,
    outputDir: outDir = 'dist',
    plugins = [],
    umdExport,
    bundleDependencies = false,
  } = options || {};

  const external = bundleDependencies ? [] : packageDependencies();

  const formats: LibraryFormats[] = ['es', 'cjs'];

  return defineConfig(() => ({
    build: {
      // See https://vitejs.dev/guide/build.html#library-mode
      lib: {
        cssFileName: 'style', // maintain same file output name as Vite 5 after upgrade to 6
        entry,
        name,
        fileName,
        // TODO: turn on `umd` for rrweb when https://github.com/schummar/vite/tree/feature/libMultiEntryUMD gets merged
        // More info: https://github.com/vitejs/vite/pull/7047#issuecomment-1288080855
        // formats: ['es', 'umd', 'cjs'],
        formats,
      },

      outDir,

      emptyOutDir,

      // Leaving this unminified so you can see what exactly gets included in
      // the bundles
      minify: false,

      sourcemap: true,

      rolldownOptions: {
        external: (id: string) =>
          external.some((name) => id === name || id.startsWith(`${name}/`)),
      },
    },
    worker: {
      // Inlined as a string, so the app's bundler can't minify it.
      rolldownOptions: {
        output: {
          minify: true,
          comments: { legal: true, annotation: false, jsdoc: false },
        },
      },
      plugins: () => (disableWorkerInlining ? [] : [inlineWorkerNoSourceMap()]),
    },
    plugins: [
      dts({
        insertTypesEntry: true,
        rollupTypes: true,
        afterBuild: (emittedFiles: Map<string, string>) => {
          // To pass publint (`npm x publint@latest`) and ensure the
          // package is supported by all consumers, we must export types that are
          // read as ESM. To do this, there must be duplicate types with the
          // correct extension supplied in the package.json exports field.
          const files: string[] = Array.from(emittedFiles.keys());
          files.forEach((file) => {
            const ctsFile = file.replace('.d.ts', '.d.cts');
            copyFileSync(file, ctsFile);
          });
        },
      }),
      minifyAndUMDPlugin({ name, outDir, umdExport }),
      visualizer({
        filename: resolve(__dirname, name + '-bundle-analysis.html'), // Path for the HTML report
        open: false, // don't Automatically open the report in the browser
      }),
      {
        name: 'remove-worker-inline',
        enforce: 'pre',
        transform(code, id) {
          if (!disableWorkerInlining) return;
          if (/\.(js|ts|jsx|tsx)$/.test(id)) {
            return {
              code: code.replace(/\?worker&inline/g, '?worker'),
              map: null,
            };
          }
        },
      },
      ...plugins,
    ],
  }));
}
