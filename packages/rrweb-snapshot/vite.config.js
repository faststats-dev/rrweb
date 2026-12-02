import path from 'path';
import config from '../../vite.config.default';
import pkg from './package.json' with { type: 'json' };

export default config(
  path.resolve(__dirname, 'src/index.ts'),
  'rrwebSnapshot',
  {
    external: Object.keys(pkg.dependencies),
  },
);
