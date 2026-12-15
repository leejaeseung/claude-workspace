// Packages unsigned macOS apps (arm64 and x64) into out/. Works on macOS and on Linux.
// Usage: node scripts/package-mac.mjs [arm64|x64|all]
import { packager } from '@electron/packager';

const which = process.argv[2] ?? 'all';
const arch = which === 'all' ? ['arm64', 'x64'] : [which];
const paths = await packager({
  dir: '.',
  out: 'out',
  overwrite: true,
  platform: 'darwin',
  arch,
  asar: true,
  name: 'Agent Config Manager',
  appBundleId: 'local.agent-config-manager',
  appCategoryType: 'public.app-category.developer-tools',
  // Only what the app needs at runtime: built files and package.json (no source, tests, schemas dir).
  ignore: (p) => p !== '' && !/^\/(dist|dist-electron)(\/|$)/.test(p) && p !== '/package.json',
  prune: false, // node_modules is not shipped: esbuild and vite already bundled everything
});
console.log(paths.join('\n'));
