// Bundles server/vercel.ts -> api/index.js (the Vercel serverless function).
// Run `npm run build:api` and COMMIT api/index.js whenever server code changes.
import {build} from 'esbuild';

await build({
  entryPoints: ['server/vercel.ts'],
  outfile: 'api/index.js',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  packages: 'external', // node_modules are installed by Vercel
  logLevel: 'info',
});
