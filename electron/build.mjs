import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';

const outDir = 'dist-electron';
await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(outDir, { recursive: true });

const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  sourcemap: false,
  logLevel: 'info',
  legalComments: 'none',
  define: {
    'process.env.FLERIX_TRUSTED_SIGNING': JSON.stringify(
      process.env.FLERIX_TRUSTED_SIGNING || '',
    ),
  },
};

await build({
  ...common,
  entryPoints: ['electron/main.ts'],
  outfile: `${outDir}/main.cjs`,
});

await build({
  ...common,
  entryPoints: ['electron/preload.ts'],
  outfile: `${outDir}/preload.cjs`,
});

// The FLERIX client mod is copied next to app.asar by electron-builder
// (extraResources in package.json), so the launcher can copy it into mods/
// at launch on supported Fabric instances.
const modSource = 'resources/mods/FLX-Client-1.21.1-1.1.4.jar';
const modStat = await fs.stat(modSource).catch(() => undefined);
if (!modStat) {
  throw new Error(`FLERIX client mod is missing: ${modSource}`);
}
console.log(`FLERIX client mod bundled as extra resource: ${modSource} — size: ${modStat.size} bytes`);

console.log('FLERIX host bundle written to dist-electron/');
