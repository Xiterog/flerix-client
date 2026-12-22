#!/usr/bin/env node
/**
 * Builds release/FLERIX-CLIENT-<version>-x64.exe on Linux without wine.
 *
 *   1. npm run build            web bundle + host bundle (typechecked)
 *   2. electron-builder --dir   unpacked Windows app in release/win-unpacked
 *   3. brand                    FLERIX icon + version info, via resedit (pure JS)
 *   4. sign                     Authenticode, via osslsigncode
 *   5. makensis                 NSIS installer over that directory
 *   6. sign                     the installer as well
 *
 * Steps 1 and 2 go through the project's own tooling; step 5 uses the official
 * NSIS compiler that electron-builder already caches, because electron-builder's
 * own NSIS target shells out to wine, which this Linux host does not have.
 *
 * resedit edits resources in pure JavaScript, so no wine is needed for the icon
 * or the version strings. Signing uses osslsigncode because it is the reference
 * Authenticode implementation; resedit's own signer writes a certificate table
 * that Windows and `osslsigncode verify` both reject.
 *
 * Everything is addressed with absolute paths, so the script behaves the same
 * from any working directory and never depends on a copy of the .nsi file.
 *
 * Signing material, first match wins:
 *   FLERIX_SIGN_PFX=/path/app.pfx  FLERIX_SIGN_PASSWORD=…   a real certificate
 *   FLERIX_SIGN_CERT=/path/cert.pem FLERIX_SIGN_KEY=/path/key.pem  PEM pair
 *   otherwise a self-signed development certificate in build/signing/
 * A development certificate signs the files but is not trusted by Windows, so
 * SmartScreen still warns; only a publicly trusted OV/EV certificate removes
 * that warning.
 *
 * Usage: npm run build:installer [-- --skip-build] [-- --unsigned]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as ResEdit from 'resedit';

const root = path.resolve(import.meta.dirname, '..');
process.chdir(root);

const skipBuild = process.argv.includes('--skip-build');
const unsigned = process.argv.includes('--unsigned');
const signingDir = path.join(root, 'build', 'signing');
const iconPath = path.join(root, 'build', 'icon.ico');

function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

function run(label, command, args) {
  console.log(`\n▸ ${label}\n  $ ${path.basename(command)} ${args.join(' ')}`);
  const result = spawnSync(command, args, { stdio: 'inherit', cwd: root, env: process.env });
  if (result.error) fail(`${label}: ${result.error.message}`);
  if (result.status !== 0) fail(`${label}: exited with ${result.status}`);
}

function openssl(args) {
  const result = spawnSync('openssl', args, { encoding: 'utf8' });
  if (result.error) fail(`openssl is required for the certificate: ${result.error.message}`);
  if (result.status !== 0) fail(`openssl ${args[0]} failed: ${(result.stderr || '').trim()}`);
}

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const appDir = path.join(root, 'release', 'win-unpacked');
const appExe = path.join(appDir, 'FLERIX CLIENT.exe');
const outFile = path.join(root, 'release', `FLERIX-CLIENT-${version}-x64.exe`);
const asarPath = path.join(appDir, 'resources', 'app.asar');

/** The compiled Microsoft Entra client ID, if this build has one. */
function readMicrosoftAppId() {
  const source = readFileSync(path.join(root, 'electron', 'auth.ts'), 'utf8');
  const match = source.match(/MICROSOFT_CLIENT_ID\s*=\s*['"]([^'"]*)['"]/);
  return match ? match[1].trim() : '';
}

/** The compiled Discord application ID, so a build without one is never silent. */
function readDiscordAppId() {
  const source = readFileSync(path.join(root, 'src', 'core', 'discord.ts'), 'utf8');
  const match = source.match(/DISCORD_APPLICATION_ID\s*=\s*['"]([^'"]*)['"]/);
  return match ? match[1].trim() : '';
}

/** Finds the NSIS compiler electron-builder cached, or the one named by MAKENSIS. */
function findMakensis() {
  if (process.env.MAKENSIS) {
    if (!existsSync(process.env.MAKENSIS)) fail(`MAKENSIS points at a missing file: ${process.env.MAKENSIS}`);
    return process.env.MAKENSIS;
  }
  const cache = path.join(os.homedir(), '.cache', 'electron-builder');
  if (existsSync(cache)) {
    const toolchains = readdirSync(cache).filter((entry) => /^nsis-\d/.test(entry));
    for (const toolchain of toolchains) {
      const base = path.join(cache, toolchain);
      for (const inner of readdirSync(base)) {
        const candidate = path.join(base, inner, 'linux', 'makensis');
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  fail(
    'NSIS compiler not found. Run "node_modules/.bin/electron-builder --win --x64 --dir" once so electron-builder caches it, or set MAKENSIS=/path/to/makensis.',
  );
}

/** Finds the Authenticode signer: OSSLSIGNCODE, then PATH, then common paths. */
function findOsslsigncode() {
  const candidates = [
    process.env.OSSLSIGNCODE,
    'osslsigncode',
    '/usr/bin/osslsigncode',
    '/usr/local/bin/osslsigncode',
  ].filter(Boolean);
  for (const candidate of candidates) {
    const result = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (!result.error && result.status === 0) return candidate;
  }
  fail(
    'osslsigncode is required to sign the executables. Install it (apt install osslsigncode) or set OSSLSIGNCODE=/path/to/osslsigncode.',
  );
}

/** Real certificate if configured, otherwise a generated development one. */
function resolveSigningMaterial() {
  const pfx = process.env.FLERIX_SIGN_PFX;
  if (pfx) {
    if (!existsSync(pfx)) fail(`FLERIX_SIGN_PFX is missing: ${pfx}`);
    mkdirSync(signingDir, { recursive: true });
    const certPath = path.join(signingDir, 'bundle-cert.pem');
    const keyPath = path.join(signingDir, 'bundle-key.pem');
    const password = process.env.FLERIX_SIGN_PASSWORD || '';
    openssl(['pkcs12', '-in', pfx, '-nokeys', '-clcerts', '-passin', `pass:${password}`, '-out', certPath]);
    openssl(['pkcs12', '-in', pfx, '-nocerts', '-nodes', '-passin', `pass:${password}`, '-out', keyPath]);
    return { certPath, keyPath, label: `certificate bundle ${path.basename(pfx)}` };
  }
  const cert = process.env.FLERIX_SIGN_CERT;
  const key = process.env.FLERIX_SIGN_KEY;
  if (cert && key) {
    if (!existsSync(cert) || !existsSync(key)) fail('FLERIX_SIGN_CERT / FLERIX_SIGN_KEY point at missing files');
    return { certPath: cert, keyPath: key, label: `certificate ${path.basename(cert)}` };
  }

  const certPath = path.join(signingDir, 'dev-cert.pem');
  const keyPath = path.join(signingDir, 'dev-key.pem');
  mkdirSync(signingDir, { recursive: true });
  if (!existsSync(certPath) || !existsSync(keyPath)) {
    console.log('\n▸ development certificate\n  generating build/signing/dev-cert.pem (self-signed, 3 years)');
    openssl([
      'req', '-x509', '-newkey', 'rsa:3072', '-sha256', '-days', '1095', '-nodes',
      '-keyout', keyPath, '-out', certPath,
      '-subj', '/CN=FLERIX CLIENT/O=FLERIX',
      '-addext', 'keyUsage=critical,digitalSignature',
      '-addext', 'extendedKeyUsage=codeSigning',
      '-addext', 'basicConstraints=critical,CA:FALSE',
    ]);
  }
  return { certPath, keyPath, label: 'development self-signed certificate', selfSigned: true };
}

/** Replaces the Electron icon group and version strings in a Windows executable. */
function brandExecutable(exePath, iconBuffer) {
  const executable = ResEdit.NtExecutable.from(readFileSync(exePath), { ignoreCert: true });
  const resources = ResEdit.NtExecutableResource.from(executable);

  const iconFile = ResEdit.Data.IconFile.from(iconBuffer);
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(resources.entries);
  const group = groups[0] ?? { id: 1, lang: 1033 };
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    resources.entries,
    group.id,
    group.lang,
    iconFile.icons.map((icon) => icon.data),
  );

  const versions = ResEdit.Resource.VersionInfo.fromEntries(resources.entries);
  const info = versions[0] ?? ResEdit.Resource.VersionInfo.createEmpty();
  info.setFileVersion(version);
  info.setProductVersion(version);
  info.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      CompanyName: 'FLERIX',
      FileDescription: 'FLERIX CLIENT',
      InternalName: 'FLERIX CLIENT',
      LegalCopyright: '© FLERIX',
      OriginalFilename: 'FLERIX CLIENT.exe',
      ProductName: 'FLERIX CLIENT',
    },
  );
  info.outputToResourceEntries(resources.entries);

  resources.outputResource(executable);
  writeFileSync(exePath, Buffer.from(executable.generate()));
  return `${iconFile.icons.length} images, group ${group.id}`;
}

/** Authenticode-signs a Windows executable with the resolved certificate. */
function signExecutable(filePath, material, signer) {
  const result = spawnSync(
    signer,
    [
      'sign',
      '-certs', material.certPath,
      '-key', material.keyPath,
      '-h', 'sha256',
      '-n', 'FLERIX CLIENT',
      '-i', 'https://github.com/Xiterog/flerix-client',
      '-in', filePath,
      '-out', `${filePath}.signed`,
    ],
    { encoding: 'utf8' },
  );
  if (result.error) fail(`osslsigncode: ${result.error.message}`);
  if (result.status !== 0) {
    fail(`osslsigncode sign failed: ${(result.stderr || result.stdout || '').trim()}`);
  }
  renameSync(`${filePath}.signed`, filePath);
}

/**
 * Confirms the Authenticode digest covers the file exactly as it is now. A
 * self-signed certificate makes the certificate chain untrusted, which is
 * expected here; the digest match is what proves the signature is valid.
 */
function verifySignature(filePath, signer) {
  const result = spawnSync(signer, ['verify', '-in', filePath], { encoding: 'utf8' });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const current = /Current message digest\s*:\s*([0-9A-F]+)/i.exec(output);
  const calculated = /Calculated message digest\s*:\s*([0-9A-F]+)/i.exec(output);
  if (!current || !calculated) {
    fail(`${path.basename(filePath)} has no readable Authenticode signature`);
  }
  if (current[1].toUpperCase() !== calculated[1].toUpperCase()) {
    fail(`${path.basename(filePath)} signature digest does not match the file`);
  }
  return { trusted: !/self-signed certificate/i.test(output) && !/certificate verify error/i.test(output) };
}

const startedAt = Date.now();
const appId = readDiscordAppId();
const microsoftAppId = readMicrosoftAppId();
if (!appId) {
  console.warn('\n! src/core/discord.ts has an empty DISCORD_APPLICATION_ID — Discord presence will not display.');
}
if (!microsoftAppId) {
  console.warn(
    '\n! electron/auth.ts has an empty MICROSOFT_CLIENT_ID — only offline accounts can sign in.',
  );
}

// A real (trusted) certificate opts into signature verification for updates.
if (process.env.FLERIX_SIGN_PFX || process.env.FLERIX_SIGN_CERT) {
  process.env.FLERIX_TRUSTED_SIGNING = '1';
}

if (skipBuild) {
  console.log('\n▸ build (skipped)');
} else {
  run('build', 'npm', ['run', 'build']);
}
for (const required of ['dist/index.html', 'dist-electron/main.cjs', 'dist-electron/preload.cjs']) {
  if (!existsSync(path.join(root, required))) fail(`missing ${required} — run without --skip-build`);
}
if (!existsSync(iconPath)) run('icon', process.execPath, [path.join(root, 'scripts', 'make-icon.mjs')]);

// A stale win-unpacked could ship yesterday's bundle, so it is always removed.
console.log(`\n▸ clean\n  $ rm -rf ${path.relative(root, appDir)}`);
rmSync(appDir, { recursive: true, force: true });

run('package windows app', path.join(root, 'node_modules', '.bin', 'electron-builder'), [
  '--win',
  '--x64',
  '--dir',
  '--config.directories.output=release',
]);
if (!existsSync(asarPath)) fail('electron-builder did not produce release/win-unpacked/resources/app.asar');

const asar = readFileSync(asarPath);
for (const marker of ['discord-ipc', 'PriorityClass', 'library_directory']) {
  if (!asar.includes(marker)) fail(`app.asar is missing the compiled marker "${marker}"`);
}
if (appId && !asar.includes(appId)) fail(`app.asar does not contain the Discord application ID ${appId}`);

// electron-updater reads its feed from app-update.yml in resources. The custom
// Linux build does not produce it, so write it here.
const appUpdateYml = path.join(appDir, 'resources', 'app-update.yml');
writeFileSync(
  appUpdateYml,
  `provider: github\nowner: Xiterog\nrepo: flerix-client\nreleaseType: release\nupdaterCacheDirName: flerix-client-updater\n`,
);

// Branding has to happen before signing, because the signature covers every byte.
const iconBuffer = readFileSync(iconPath);
const iconSummary = brandExecutable(appExe, iconBuffer);
console.log(`\n▸ brand\n  icon  ${path.relative(root, iconPath)} (${iconSummary})\n  version ${version} · FLERIX CLIENT`);

let material = null;
let signer = null;
let appVerified = null;
if (unsigned) {
  console.log('\n▸ sign (skipped, --unsigned)');
} else {
  material = resolveSigningMaterial();
  signer = findOsslsigncode();
  console.log(`\n▸ sign\n  ${material.label}\n  signer: ${signer}`);
  signExecutable(appExe, material, signer);
  appVerified = verifySignature(appExe, signer);
}

const makensis = findMakensis();
// The cached toolchain keeps its includes, stubs and plugins next to linux/.
const nsisDir = path.dirname(path.dirname(makensis));
const uiDir = path.join(root, 'build', 'installer');
run('setup ui', process.execPath, [path.join(root, 'scripts', 'make-installer-ui.mjs')]);
console.log(`\n▸ nsis\n  compiler: ${makensis}`);

const nsisLog = spawnSync(
  makensis,
  [
    `-DVERSION=${version}`,
    `-DAPP_DIR=${appDir}`,
    `-DOUTFILE=${outFile}`,
    `-DICON=${iconPath}`,
    `-DUI_DIR=${uiDir}`,
    '-V2',
    path.join(root, 'flerix.nsi'),
  ],
  { cwd: root, env: { ...process.env, NSISDIR: process.env.NSISDIR || nsisDir }, encoding: 'utf8' },
);
if (nsisLog.stdout) process.stdout.write(nsisLog.stdout);
if (nsisLog.stderr) process.stderr.write(nsisLog.stderr);
if (nsisLog.status !== 0) fail(`makensis exited with ${nsisLog.status}`);
if (!existsSync(outFile)) fail('makensis reported success but wrote no installer');

let installerVerified = null;
if (!unsigned) {
  signExecutable(outFile, material, signer);
  installerVerified = verifySignature(outFile, signer);
}

const bytes = statSync(outFile).size;
if (bytes < 20 * 1024 * 1024) fail(`installer looks truncated (${bytes} bytes)`);
if (bytes > 512 * 1024 * 1024) fail(`installer looks overlarge (${bytes} bytes)`);

const sha256 = createHash('sha256').update(readFileSync(outFile)).digest('hex');
const sha512 = createHash('sha512').update(readFileSync(outFile)).digest('base64');
// latest.yml is the metadata electron-updater fetches from the GitHub release.
writeFileSync(
  path.join(root, 'release', 'latest.yml'),
  `version: ${version}\nfiles:\n  - url: ${path.basename(outFile)}\n    sha512: ${sha512}\n    size: ${bytes}\npath: ${path.basename(outFile)}\nsha512: ${sha512}\nreleaseDate: '${new Date().toISOString()}'\n`,
);
const seconds = Math.round((Date.now() - startedAt) / 1000);
const signatureLine = material
  ? `app ${appVerified ? 'digest verified' : 'unverified'} · installer ${installerVerified ? 'digest verified' : 'unverified'}`
  : 'unsigned (--unsigned)';

console.log(`
========================================================================
 FLERIX CLIENT installer
 file       ${path.relative(root, outFile)}
 version    ${version}
 size       ${(bytes / 1024 / 1024).toFixed(1)} MB
 sha256     ${sha256}
 icon       FLERIX mark, 16–256 px, in the app and the installer
 publisher  ${material ? material.label : 'unsigned'}
 signature  ${signatureLine}
 discord    ${appId ? `application ID compiled in (${appId})` : 'no application ID compiled in (presence off)'}
 microsoft  ${microsoftAppId ? `Entra client ID compiled in (${microsoftAppId})` : 'no Entra client ID compiled in (offline accounts only)'}
 built in   ${seconds}s
========================================================================`);

if (material?.selfSigned) {
  console.log(`
! The development certificate signs both executables, so any modification is
  detectable, but Windows does not trust the certificate and SmartScreen will
  still warn. To get a trusted publisher line, sign with a real code-signing
  certificate:

    FLERIX_SIGN_PFX=/path/to/app.pfx FLERIX_SIGN_PASSWORD=… npm run build:installer

  or FLERIX_SIGN_CERT=/path/cert.pem FLERIX_SIGN_KEY=/path/key.pem.
`);
}
