import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { build } from 'esbuild';

/**
 * Builds the host bundles, then starts Electron against the Vite dev server
 * that `npm run dev` serves on port 3000.
 */

const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  logLevel: 'info',
};

await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.cjs' });
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.cjs' });

const electronBinary = process.platform === 'win32' ? 'electron.cmd' : 'electron';
const localBinary = `node_modules/.bin/${electronBinary}`;
const command = existsSync(localBinary) ? localBinary : electronBinary;

const child = spawn(command, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:3000' },
  shell: process.platform === 'win32',
});

child.on('exit', (code) => process.exit(code ?? 0));
