// Bundles the main process and preload script to CommonJS (Electron loads them with require).
import { build } from 'esbuild';

// mainFields: prefer ESM builds. jsonc-parser's default ("main") is a UMD file whose internal
// require('./impl/…') calls esbuild cannot follow, so they would stay as runtime requires and fail
// in the packaged app, which ships no node_modules.
const common = { bundle: true, mainFields: ['module', 'main'], platform: 'node', target: 'node22', format: 'cjs', external: ['electron'], sourcemap: false, logLevel: 'info' };
await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.cjs' });
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.cjs' });

// Guard: the packaged app has no node_modules, so any require other than electron/node builtins breaks it.
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
for (const f of ['dist-electron/main.cjs', 'dist-electron/preload.cjs']) {
  const bad = [...readFileSync(f, 'utf8').matchAll(/\brequire\w*\((["'])([^"']+)\1\)/g)]
    .map((m) => m[2])
    .filter((id) => id !== 'electron' && !id.startsWith('node:') && !builtinModules.includes(id.split('/')[0]));
  if (bad.length) throw new Error(`${f} still requires modules at runtime: ${[...new Set(bad)].join(', ')}`);
}
