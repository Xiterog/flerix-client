/**
 * Integration checks for the Windows host engine against the real Mojang API:
 * manifest reading, verified downloads, options.txt merging and version
 * inheritance. The Electron module is aliased to a stub, so this runs in Node.
 *
 * Run with: node scripts/verify-host.mjs
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = process.cwd();
const temp = path.join(root, 'node_modules', '.flerix-check');
const base = '/tmp/flerix-host-check';
fs.mkdirSync(temp, { recursive: true });
fs.rmSync(base, { recursive: true, force: true });

const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

for (const entry of ['electron/http.ts', 'electron/versions.ts', 'electron/launch.ts']) {
  const name = path.basename(entry, '.ts');
  execFileSync(
    esbuild,
    [
      entry,
      '--bundle',
      '--platform=node',
      '--format=cjs',
      '--alias:electron=./scripts/electron-stub.mjs',
      `--outfile=${path.join(temp, `host-${name}.cjs`)}`,
    ],
    { stdio: 'inherit' },
  );
}

const { downloadFile, fetchJson, sha1OfFile } = require(path.join(temp, 'host-http.cjs'));
const {
  fetchManifest,
  ensureVersionJson,
  resolveWithInheritance,
  fabricLoaderVersion,
  rulesAllow,
} = require(path.join(temp, 'host-versions.cjs'));
const { optionLines, writeOptions, launchReplacements, substitute } = require(
  path.join(temp, 'host-launch.cjs'),
);

let failures = 0;
const check = (name, condition, detail = '') => {
  if (condition) console.log(`  ok    ${name}${detail ? ` — ${detail}` : ''}`);
  else {
    failures += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

/* ---------------------------- manifest ---------------------------- */

console.log('\nMojang manifest');
const manifest = await fetchManifest();
check('manifest lists versions', manifest.versions.length > 200, `${manifest.versions.length} versions`);
const latest = manifest.versions.find((version) => version.id === manifest.latest.release);
check('latest release is present', Boolean(latest), manifest.latest.release);
check('every entry has a url and sha1', manifest.versions.every((v) => v.url && v.sha1));

/* ------------------------- verified download ---------------------- */

console.log('\nVerified download');
const versionFile = path.join(base, 'downloads', `${latest.id}.json`);
await downloadFile({
  url: latest.url,
  destination: versionFile,
  sha1: latest.sha1,
  verify: true,
});
check('file downloaded', fs.existsSync(versionFile), `${fs.statSync(versionFile).size} bytes`);
check('hash matches the published sha1', (await sha1OfFile(versionFile)) === latest.sha1);

const json = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
check('manifest has a client jar', Boolean(json.downloads?.client?.url), json.downloads?.client?.size ? `${Math.round(json.downloads.client.size / 1024 / 1024)} MB` : '');
check('manifest declares libraries', Array.isArray(json.libraries) && json.libraries.length > 0, `${json.libraries.length}`);
check('manifest declares a Java requirement', Boolean(json.javaVersion?.majorVersion), `Java ${json.javaVersion?.majorVersion}`);

const corrupt = path.join(base, 'downloads', 'corrupt.json');
let corrupted = false;
try {
  await downloadFile({
    url: latest.url,
    destination: corrupt,
    sha1: '0000000000000000000000000000000000000000',
    verify: true,
  });
} catch {
  corrupted = true;
}
check('a bad hash is rejected and the file removed', corrupted && !fs.existsSync(corrupt));

/* ----------------------------- Fabric ---------------------------- */

console.log('\nLoader resolution');
const fabric = await fabricLoaderVersion(latest.id);
check('Fabric loader resolves for the latest release', Boolean(fabric), fabric ?? 'none');

/* --------------------------- inheritance ------------------------- */

console.log('\nVersion inheritance');
const shared = path.join(base, 'shared', 'versions');
const parentId = 'check-parent';
const childId = 'check-child';
fs.mkdirSync(path.join(shared, parentId), { recursive: true });
fs.mkdirSync(path.join(shared, childId), { recursive: true });

fs.writeFileSync(
  path.join(shared, parentId, `${parentId}.json`),
  JSON.stringify({
    id: parentId,
    mainClass: 'net.minecraft.client.main.Main',
    assets: '5',
    assetIndex: { id: '5', url: 'https://example.invalid/5.json' },
    downloads: { client: { url: 'https://example.invalid/client.jar', size: 10 } },
    libraries: [{ name: 'parent:lib:1' }],
    arguments: {
      game: ['--username', '${auth_player_name}'],
      jvm: ['-Djava.library.path=${natives_directory}'],
    },
    javaVersion: { majorVersion: 21 },
  }),
);

fs.writeFileSync(
  path.join(shared, childId, `${childId}.json`),
  JSON.stringify({
    id: childId,
    inheritsFrom: parentId,
    mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
    libraries: [{ name: 'child:lib:2' }],
    arguments: { game: ['--fabric'], jvm: [] },
  }),
);

const merged = await resolveWithInheritance(
  base,
  path.join(shared, childId, `${childId}.json`),
);
check('main class comes from the child', merged.mainClass.includes('KnotClient'));
check('libraries merge parent then child', merged.libraries.map((l) => l.name).join(',') === 'parent:lib:1,child:lib:2');
check('game arguments keep both sides', merged.arguments.game.join(' ') === '--username ${auth_player_name} --fabric');
check('asset index is inherited', merged.assetIndex.id === '5');
check('java version is inherited', merged.javaVersion.majorVersion === 21);

check('windows libraries without rules are allowed', rulesAllow(undefined));
check(
  'disallow rules for other systems are ignored here',
  rulesAllow([{ action: 'allow' }, { action: 'disallow', os: { name: 'osx' } }]),
);
check('a windows-only rule allows', rulesAllow([{ action: 'allow', os: { name: 'windows' } }]));
check('a linux-only allow rule denies', !rulesAllow([{ action: 'allow', os: { name: 'linux' } }]));

/* ------------------------ launch arguments ------------------------- */

console.log('\nLaunch arguments');
{
  const classpath = ['C:\\game\\a.jar', 'C:\\game\\b.jar'];
  const replacements = launchReplacements({
    request: {
      jobId: 'check',
      versionId: '1.20.1',
      loader: 'forge',
      loaderVersion: null,
      versionUrl: 'check',
      accountName: 'Steve',
      accountUuid: '00000000-0000-0000-0000-000000000000',
      accountId: 'check',
      accountKind: 'offline',
      settings: {},
      gameDir: null,
    },
    instanceDir: 'C:\\game\\instances\\1.20.1-forge',
    assetsDir: 'C:\\game\\shared\\assets',
    assetIndexId: '5',
    nativesDir: 'C:\\game\\natives',
    classpath,
    librariesDir: 'C:\\game\\shared\\libraries',
    settings: { resolutionWidth: 1920, resolutionHeight: 1080 },
  });

  check(
    'library directory is provided for Forge module paths',
    replacements.library_directory === 'C:\\game\\shared\\libraries',
    replacements.library_directory,
  );
  check('classpath separator is provided', replacements.classpath_separator === path.delimiter);
  check(
    'classpath is joined for -DlegacyClassPath',
    replacements.classpath === classpath.join(path.delimiter),
  );
  check(
    'placeholder resolves inside a module path argument',
    substitute('-p ${library_directory}/cpw/boot.jar', replacements) ===
      '-p C:\\game\\shared\\libraries/cpw/boot.jar',
    substitute('-p ${library_directory}/cpw/boot.jar', replacements),
  );
  check(
    'unknown placeholders stay visible',
    substitute('${no_such_key}', replacements) === '${no_such_key}',
  );
}

/* -------------------------- options.txt -------------------------- */

console.log('\noptions.txt');
const instancePath = path.join(base, 'instances', 'test');
fs.mkdirSync(instancePath, { recursive: true });
fs.writeFileSync(
  path.join(instancePath, 'options.txt'),
  ['fov:0.5', 'renderDistance:6', 'key_key.forward:17', 'soundCategory_master:0.25'].join('\n'),
);

const settings = {
  accent: 'cream',
  animations: true,
  selectedVersionId: 'check',
  selectedLoader: 'fabric',
  selectedProfile: 'balanced',
  ramMb: 4096,
  autoRam: false,
  jvmPreset: 'aikar',
  customFlags: '',
  javaPath: '',
  gameDirMode: 'default',
  customGameDir: '',
  resolutionWidth: 1920,
  resolutionHeight: 1080,
  fullscreen: false,
  renderDistance: 10,
  simulationDistance: 8,
  maxFps: 180,
  graphics: 'fancy',
  particles: 'decreased',
  entityShadows: true,
  clouds: 'fancy',
  bobView: true,
  mipmapLevels: 4,
  guiScale: 2,
  mouseSensitivity: 100,
  rawInput: true,
  invertMouse: false,
  autoJump: false,
  masterVolume: 100,
  musicVolume: 35,
  downloadConcurrency: 8,
  verifyDownloads: true,
  showSnapshots: false,
  keepLauncherOpen: true,
  reopenOnExit: false,
};

const lines = optionLines(settings);
check('graphics mode maps to fast/fancy/fabulous', lines.some(([k, v]) => k === 'graphicsMode' && v === '1'));
check('particles map to numeric ids', lines.some(([k, v]) => k === 'particles' && v === '1'));
check('clouds map to numeric ids', lines.some(([k, v]) => k === 'cloudStatus' && v === '2'));
check('sensitivity is normalised to 0..1', lines.some(([k, v]) => k === 'mouseSensitivity' && v === '0.500'));
check('master volume is normalised', lines.some(([k, v]) => k === 'soundCategory_master' && v === '1.00'));

await writeOptions(instancePath, settings);
const written = fs.readFileSync(path.join(instancePath, 'options.txt'), 'utf8');
check('render distance overwritten', written.includes('renderDistance:10'));
check('format version preserved by the game', written.includes('key_key.forward:17'));
check('unknown option preserved', written.includes('fov:0.5'));
check('music volume written', written.includes('soundCategory_music:0.35'));
check('window override written', written.includes('overrideWidth:1920'));

/* --------------------------- manifest cache ---------------------- */

console.log('\nVersion manifest cache');
const cached = await ensureVersionJson(base, latest.id, latest.url);
check('version json is cached on disk', fs.existsSync(path.join(base, 'shared', 'versions', latest.id, `${latest.id}.json`)));
check('cached json keeps the id', cached.id === latest.id);
const again = await ensureVersionJson(base, latest.id, 'https://example.invalid/never.json');
check('second read comes from disk, not the network', again.id === latest.id);

check('asset endpoint is reachable', (await fetchJson('https://launchercontent.mojang.com/v2/javaPatchNotes.json')).entries.length > 0);

console.log(failures === 0 ? '\nAll host checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
