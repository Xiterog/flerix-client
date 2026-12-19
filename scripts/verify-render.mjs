/**
 * Renders every page through React's server renderer with a stubbed canvas.
 * This catches render-time crashes (bad hooks, undefined components) across the
 * whole interface without a browser.
 *
 * Run with: node scripts/verify-render.mjs
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = process.cwd();
const output = path.join(root, 'node_modules', '.flerix-check', 'render-check.cjs');

execFileSync(
  path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild'),
  [
    'scripts/render-check.tsx',
    '--bundle',
    '--platform=node',
    '--format=cjs',
    '--jsx=automatic',
    '--loader:.css=empty',
    `--outfile=${output}`,
  ],
  { stdio: 'inherit' },
);

/* ---------------------------- DOM stub ---------------------------- */

const makeCanvas = () => ({
  width: 64,
  height: 64,
  style: {},
  getContext: () => null,
  toDataURL: () => 'data:image/png;base64,AA==',
});

globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {}, appendChild() {}, remove() {} }),
  getElementById: () => null,
  body: { appendChild() {}, style: {} },
  documentElement: { dataset: {} },
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {},
};

globalThis.window = {
  location: { hash: '' },
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  addEventListener() {},
  removeEventListener() {},
  devicePixelRatio: 1,
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
};

const { renderEveryPage, renderSidebar, renderClientMenu } = require(output);
const results = renderEveryPage();
const sidebar = renderSidebar();
const clientMenu = renderClientMenu();

let failures = 0;
console.log('\npage rendering');
for (const result of results) {
  if (result.error) {
    failures += 1;
    console.log(`  FAIL  ${result.page} — ${result.error}`);
    continue;
  }
  const empty = result.length < 400;
  if (empty) failures += 1;
  console.log(`  ${empty ? 'FAIL' : 'ok  '}  ${result.page} — ${result.length} bytes of markup`);
}

const home = results.find((result) => result.page === 'Home')?.html ?? '';
const expectations = [
  ['Home shows the hero title', home.includes('FLERIX CLIENT')],
  ['Home shows the launch control', home.includes('Launch Game')],
  ['Home shows the playtime stat', home.includes('Playtime')],
  ['Home shows the news heading', home.includes('Latest News')],
  ['Home shows quick actions', home.includes('Quick Actions')],
];

console.log('\nhome content');
for (const [name, condition] of expectations) {
  if (!condition) failures += 1;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${name}`);
}

console.log('\nclient menu');
const menuChecks = [
  ['right shift menu renders', clientMenu.includes('Client menu')],
  ['menu shows the game control', clientMenu.includes('Play')],
  ['menu lists quick HUD modules', clientMenu.includes('Keystrokes') && clientMenu.includes('CPS')],
  ['menu opens the HUD editor', clientMenu.includes('HUD editor')],
  ['menu is honest about the overlay mod', clientMenu.includes('companion mod')],
];
for (const [name, condition] of menuChecks) {
  if (!condition) failures += 1;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${name}`);
}

const versionsPage = results.find((result) => result.page === 'Versions')?.html ?? '';
console.log('\ncurated versions');
for (const id of ['1.16.5', '1.20.1', '1.20.4', '1.21.1', '1.21.4']) {
  const present = versionsPage.includes(id);
  if (!present) failures += 1;
  console.log(`  ${present ? 'ok  ' : 'FAIL'}  ${id} is offered`);
}

console.log('\nsidebar');
const sidebarChecks = [
  ['every page is reachable from the sidebar',
    ['Home', 'Play', 'Versions', 'Mods', 'Modpacks', 'Cosmetics', 'Skin Manager', 'Performance',
      'HUD Editor', 'Accounts', 'Settings', 'About'].every((label) => sidebar.includes(label))],
  ['the version + status footer is present', sidebar.includes('side-status')],
  ['the product mark is present', sidebar.includes('FLERIX')],
];
for (const [name, condition] of sidebarChecks) {
  if (!condition) failures += 1;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${name}`);
}

const hud = results.find((result) => result.page === 'HudEditor')?.html ?? '';
const hudChecks = [
  ['HUD editor lists modules', hud.includes('Keystrokes') && hud.includes('Potion effects')],
  ['HUD editor shows the stage', hud.includes('hud-stage')],
  ['HUD editor shows layout presets', hud.includes('PvP minimal')],
];
console.log('\nhud editor content');
for (const [name, condition] of hudChecks) {
  if (!condition) failures += 1;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${name}`);
}

const accounts = results.find((result) => result.page === 'Accounts')?.html ?? '';
const accountChecks = [
  ['Accounts shows the default offline profile', accounts.includes('Player')],
  ['Accounts explains host-side Microsoft sign-in', accounts.includes('Windows host')],
  ['Accounts explains encrypted tokens', accounts.includes('safeStorage')],
];
console.log('\naccounts content');
for (const [name, condition] of accountChecks) {
  if (!condition) failures += 1;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${name}`);
}

console.log(failures === 0 ? '\nEvery page rendered.' : `\n${failures} render check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
