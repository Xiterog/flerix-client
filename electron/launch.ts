import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildJvmPlan } from '../src/core/jvm';
import type { GameLogLine, LaunchRequest } from '../src/lib/bridge';
import type { Settings } from '../src/core/types';
import { applyClientPack } from './clientpack';
import { CLIENT_MOD_MINECRAFT_LABEL, clientModSupports, ensureClientMod, MOD_FILE } from './clientmod';
import { syncBundledCapes } from './cosmetics';
import { ensureJavaRuntime } from './javaruntime';
import { javaVersionOfClassMajor, requiredJavaForMods } from './modjava';
import { assetsRoot, ensureDir, librariesRoot, logsDir } from './paths';
import {
  classpathFor,
  nativesDirFor,
  resolveLaunchProfile,
  rulesAllow,
  type ArgumentValue,
  type LaunchProfile,
} from './versions';

/**
 * Writes Minecraft's own options.txt in the instance folder. Unknown lines are
 * preserved, so anything the game saved itself survives.
 */

const GRAPHICS: Record<Settings['graphics'], number> = { fast: 0, fancy: 1, fabulous: 2 };
const PARTICLES: Record<Settings['particles'], number> = { all: 0, decreased: 1, minimal: 2 };
const CLOUDS: Record<Settings['clouds'], number> = { off: 0, fast: 1, fancy: 2 };

export function optionLines(settings: Settings): Array<[string, string]> {
  return [
    ['renderDistance', String(settings.renderDistance)],
    ['simulationDistance', String(settings.simulationDistance)],
    ['graphicsMode', String(GRAPHICS[settings.graphics])],
    ['particles', String(PARTICLES[settings.particles])],
    ['entityShadows', String(settings.entityShadows)],
    ['cloudStatus', String(CLOUDS[settings.clouds])],
    ['mipmapLevels', String(settings.mipmapLevels)],
    ['maxFps', String(settings.maxFps)],
    ['bobView', String(settings.bobView)],
    ['guiScale', String(settings.guiScale)],
    ['mouseSensitivity', (settings.mouseSensitivity / 200).toFixed(3)],
    ['rawMouseInput', String(settings.rawInput)],
    ['invertYMouse', String(settings.invertMouse)],
    ['autoJump', String(settings.autoJump)],
    ['soundCategory_master', (settings.masterVolume / 100).toFixed(2)],
    ['soundCategory_music', (settings.musicVolume / 100).toFixed(2)],
    ['fullscreen', String(settings.fullscreen)],
    ['overrideWidth', String(settings.resolutionWidth)],
    ['overrideHeight', String(settings.resolutionHeight)],
  ];
}

export async function writeOptions(
  instanceDirPath: string,
  settings: Settings,
): Promise<string> {
  await ensureDir(instanceDirPath);
  const file = path.join(instanceDirPath, 'options.txt');

  let lines: string[] = [];
  try {
    lines = (await fs.readFile(file, 'utf8')).split(/\r?\n/);
  } catch {
    lines = [];
  }

  const entries = new Map<string, string>();
  for (const line of lines) {
    const separator = line.indexOf(':');
    if (separator <= 0) continue;
    entries.set(line.slice(0, separator), line.slice(separator + 1));
  }

  for (const [key, value] of optionLines(settings)) entries.set(key, value);

  const content = [...entries.entries()].map(([key, value]) => `${key}:${value}`).join('\n');
  await fs.writeFile(file, `${content}\n`, 'utf8');
  return file;
}

/* --------------------------- arguments ---------------------------- */

function flattenArguments(values: ArgumentValue[] | undefined): string[] {
  if (!values) return [];
  const output: string[] = [];
  for (const entry of values) {
    if (typeof entry === 'string') {
      output.push(entry);
      continue;
    }
    if (!rulesAllow(entry.rules)) continue;
    if (typeof entry.value === 'string') output.push(entry.value);
    else output.push(...entry.value);
  }
  return output;
}

export function substitute(value: string, map: Record<string, string>): string {
  return value.replace(/\$\{([a-z_]+)\}/gi, (match, key: string) => map[key] ?? match);
}

export interface LaunchArgumentContext {
  request: LaunchRequest;
  instanceDir: string;
  assetsDir: string;
  assetIndexId: string;
  nativesDir: string;
  classpath: string[];
  librariesDir: string;
  settings: Settings;
}

/** Every placeholder a version profile can use, including Forge's module path. */
export function launchReplacements(context: LaunchArgumentContext): Record<string, string> {
  const { request, settings } = context;
  return {
    auth_player_name: request.accountName,
    version_name: request.versionId,
    game_directory: context.instanceDir,
    assets_root: context.assetsDir,
    game_assets: path.join(context.assetsDir, 'virtual', 'legacy'),
    assets_index_name: context.assetIndexId,
    auth_uuid: request.accountUuid.replace(/-/g, ''),
    auth_access_token: request.accessToken ?? '0',
    auth_session: request.accessToken ?? '0',
    clientid: 'flerix-client',
    auth_xuid: '0',
    user_type: request.accessToken ? 'msa' : 'legacy',
    version_type: 'release',
    natives_directory: context.nativesDir,
    launcher_name: 'flerix',
    launcher_version: '1.2.2',
    classpath: context.classpath.join(path.delimiter),
    classpath_separator: path.delimiter,
    library_directory: context.librariesDir,
    resolution_width: String(settings.resolutionWidth),
    resolution_height: String(settings.resolutionHeight),
  };
}

/* ------------------------------ java ------------------------------ */

/** Collects every Java runtime visible on this machine. */
async function findJavaRuntimes(): Promise<Array<{ path: string; major: number | null }>> {
  const candidates = new Set<string>();
  const javaHome = process.env.JAVA_HOME;
  if (javaHome) candidates.add(path.join(javaHome, 'bin', 'java.exe'));
  candidates.add('java');

  const programFiles = [
    process.env.ProgramFiles,
    process.env['ProgramW6432'],
    process.env['ProgramFiles(x86)'],
  ].filter((value): value is string => Boolean(value));
  const vendors = [
    'Java',
    'Eclipse Adoptium',
    'Eclipse Foundation',
    'Microsoft',
    'Zulu',
    'BellSoft',
    'Amazon Corretto',
  ];
  const roots = [
    path.join(process.env.APPDATA ?? '', '.minecraft', 'runtime'),
    ...programFiles.flatMap((base) => vendors.map((vendor) => path.join(base, vendor))),
  ];

  for (const root of roots) {
    try {
      const entries = await fs.readdir(root, { withFileTypes: true });
      if (entries.some((entry) => entry.isFile())) {
        candidates.add(path.join(root, 'bin', 'java.exe'));
      }
      for (const entry of entries) {
        if (entry.isDirectory()) {
          candidates.add(path.join(root, entry.name, 'bin', 'java.exe'));
        }
      }
    } catch {
      // The runtime folder does not exist yet.
    }
  }

  // Also ask Windows `where` for java on PATH.
  await new Promise<void>((resolve) => {
    const child = spawn('where.exe', ['java'], { windowsHide: true });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.on('error', () => resolve());
    child.on('close', () => {
      for (const line of output.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) candidates.add(trimmed);
      }
      resolve();
    });
  });

  const found: Array<{ path: string; major: number | null }> = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const major = await javaMajorOf(candidate);
    if (major !== null && !seen.has(candidate)) {
      seen.add(candidate);
      found.push({ path: candidate, major });
    }
  }
  return found;
}

/**
 * Minecraft 17 and newer run on any newer Java. Versions before 17 need their
 * exact major version, because their obfuscated code does not load on Java 9+.
 */
function javaFits(major: number, required: number | null): boolean {
  if (required === null) return true;
  return required >= 17 ? major >= required : major === required;
}

/** Reads the major version of a Java runtime, or null when it cannot start. */
function javaMajorOf(executable: string): Promise<number | null> {
  return new Promise((resolve) => {
    let output = '';
    let child;
    try {
      child = spawn(executable, ['-version'], { windowsHide: true });
    } catch {
      resolve(null);
      return;
    }
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', () => resolve(null));
    child.on('close', () => {
      const match = /version "(\d+)(?:\.(\d+))?/.exec(output);
      if (!match) {
        resolve(null);
        return;
      }
      const major = Number(match[1]);
      const minor = Number(match[2] ?? 0);
      // Java 8 reports itself as 1.8.0_402, everything newer as 21.0.3.
      resolve(major === 1 ? minor : major);
    });
  });
}

/* ----------------------------- launch ----------------------------- */

interface RunningGame {
  child: ChildProcessWithoutNullStreams;
  startedAt: string;
  logFile: string;
}

let running: RunningGame | null = null;

export function isRunning(): boolean {
  return running !== null;
}

export async function stopGame(): Promise<boolean> {
  if (!running) return false;
  const pid = running.child.pid;
  if (!pid) return false;

  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/PID', String(pid), '/T'], { windowsHide: true });
    await new Promise<void>((resolve) => killer.on('close', () => resolve()));
    return true;
  }

  running.child.kill('SIGTERM');
  return true;
}

export interface LaunchOutcome {
  ok: boolean;
  error?: string;
  detail?: string;
}

export async function launch(
  request: LaunchRequest,
  gameDir: string,
  emitLog: (line: GameLogLine) => void,
  emitExit: (info: { code: number | null; startedAt: string; endedAt: string }) => void,
): Promise<LaunchOutcome> {
  if (running) {
    return { ok: false, error: 'A game instance is already running from this launcher.' };
  }

  const settings = request.settings;

  // A missing profile, jar or library is reported with the reason instead of
  // failing inside the game with an unreadable class-loading error.
  let profile: LaunchProfile;
  let classpath: string[];
  let natives: string;
  try {
    profile = await resolveLaunchProfile({
      gameDir,
      versionId: request.versionId,
      loader: request.loader,
    });
    classpath = await classpathFor(profile);
    natives = await nativesDirFor(gameDir, request.versionId);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The version could not be prepared for launch.',
    };
  }

  const assets = assetsRoot(gameDir);
  const optionsFile = await writeOptions(profile.instanceDir, settings);

  // The menu branding is a resource pack, so the title screen shows FLERIX
  // instead of the plain Minecraft wordmark. A failure here must never stop
  // the game from starting.
  let packNote: string;
  try {
    const pack = await applyClientPack(profile.instanceDir, request.versionId, request.skin ?? null);
    packNote = `FLERIX menu pack enabled for resource pack format ${pack.packFormat} (${pack.file})${
      pack.skinApplied ? '; the active skin replaces the default player textures.' : '.'
    }`;
  } catch (error) {
    packNote = `The FLERIX menu pack could not be written: ${
      error instanceof Error ? error.message : 'unknown error'
    }. The game still starts with the default menu.`;
  }

  // The FLERIX client mod is shipped inside the installer and copied into the
  // instance's mods folder at launch, so it is always there when the game starts.
  // It does nothing on Vanilla because that edition has no mod loader.
  let modNote: string | null = null;
  if (request.loader !== 'vanilla') {
    if (!clientModSupports(request.versionId, request.loader)) {
      modNote = `The FLERIX client mod supports Minecraft ${CLIENT_MOD_MINECRAFT_LABEL} on Fabric only, so it was not added to ${request.versionId} (${request.loader}).`;
    } else {
      const mods = await ensureClientMod(profile.modsDir);
      if (mods === null) {
        modNote = `The FLERIX client mod (${MOD_FILE}) was not found in this installer.`;
      } else {
        modNote = `FLERIX client mod copied to mods/ (${mods.target}).`;
      }
    }
  }

  // Keep the launcher's bundled capes in this instance's art folder, so the mod
  // sees them even when the Cosmetics page was not opened after an update.
  try {
    await syncBundledCapes(profile.instanceDir);
  } catch {
    // Cosmetic files are optional; a failure here must not stop the game.
  }

  // The Java saved in Settings comes first, then every runtime on the machine.
  // A saved Java 8 must not stop a version that needs 17 when Java 19 is
  // installed, so the first runtime that fits the version is used.
  const configuredJava = settings.javaPath.trim() || process.env.FLERIX_JAVA || '';
  const runtimes = (await findJavaRuntimes()).filter(
    (runtime): runtime is { path: string; major: number } => runtime.major !== null,
  );

  const candidates: Array<{ path: string; major: number }> = [];
  if (configuredJava) {
    const major = await javaMajorOf(configuredJava);
    if (major !== null) candidates.push({ path: configuredJava, major });
  }
  for (const runtime of runtimes) {
    if (!candidates.some((entry) => entry.path === runtime.path)) candidates.push(runtime);
  }

  // Mods can demand a newer Java than the version manifest declares. Veinminer
  // 2.0.7, for example, is compiled for Java 21, and Java 19 kills the game
  // with UnsupportedClassVersionError before the window opens.
  const modRequirement = await requiredJavaForMods(profile.modsDir);
  const modsJava =
    modRequirement.major === null ? null : javaVersionOfClassMajor(modRequirement.major);
  const versionJava = profile.javaMajor;
  const requiredJava =
    modsJava !== null && (versionJava === null || modsJava > versionJava) ? modsJava : versionJava;

  const fitting = candidates.filter((entry) => javaFits(entry.major, requiredJava));
  // With a real requirement, the smallest Java that fits is the least
  // surprising choice; without one, keep the machine's own order.
  if (requiredJava !== null) fitting.sort((left, right) => left.major - right.major);
  let chosen = fitting[0] ?? null;
  let javaNote: string | null = null;

  if (!chosen && modsJava !== null && modsJava >= 17) {
    const runtime = await ensureJavaRuntime(modsJava, gameDir, (text) =>
      emitLog({ stream: 'system', text, at: new Date().toISOString() }),
    );
    if (runtime.path) {
      const major = await javaMajorOf(runtime.path);
      if (major !== null) {
        chosen = { path: runtime.path, major };
        javaNote = `Java ${major} was downloaded for this launch, because the installed runtimes cannot load the mods.`;
      }
    } else if (runtime.error) {
      emitLog({
        stream: 'stderr',
        text: `Automatic Java download failed: ${runtime.error}`,
        at: new Date().toISOString(),
      });
    }
  }

  if (!chosen) {
    const found = candidates.map((entry) => `Java ${entry.major}`).join(', ');
    const mods = modRequirement.mods.slice(0, 3).join(', ');
    if (modsJava !== null && (versionJava === null || modsJava > versionJava)) {
      return {
        ok: false,
        error: `${mods || 'A mod'} needs Java ${modsJava}, but the newest Java that fits is not installed. Java found: ${found || 'none'}. Install Java ${modsJava} and choose it in Settings → Java & memory, or turn that mod off.`,
      };
    }
    const need =
      versionJava !== null && versionJava >= 17 ? `Java ${versionJava} or newer` : `Java ${versionJava}`;
    return {
      ok: false,
      error:
        versionJava === null
          ? 'No Java runtime could be started. Install Java and choose it in Settings → Java & memory.'
          : `Minecraft ${request.versionId} needs ${need}, but no Java that fits was found. Java found: ${found || 'none'}. Install ${need}.`,
    };
  }

  const javaPath = chosen.path;
  const detectedJava = chosen.major;

  if (modsJava !== null && (versionJava === null || modsJava > versionJava)) {
    emitLog({
      stream: 'system',
      text: `Mods in this instance need Java ${modsJava} (${modRequirement.mods.slice(0, 3).join(', ')}), so Java ${detectedJava} is used.`,
      at: new Date().toISOString(),
    });
  }
  if (javaNote) {
    emitLog({ stream: 'system', text: javaNote, at: new Date().toISOString() });
  }

  if (configuredJava && chosen.path !== configuredJava && !javaNote) {
    emitLog({
      stream: 'system',
      text: `The Java in Settings does not fit ${request.versionId}, so Java ${detectedJava} at ${javaPath} is used for this launch.`,
      at: new Date().toISOString(),
    });
  }

  const plan = buildJvmPlan({
    ramMb: settings.ramMb,
    preset: settings.jvmPreset,
    customFlags: settings.customFlags,
  });

  const replacements = launchReplacements({
    request,
    instanceDir: profile.instanceDir,
    assetsDir: assets,
    assetIndexId: profile.assetIndexId,
    nativesDir: natives,
    classpath,
    librariesDir: librariesRoot(gameDir),
    settings,
  });

  // The version JSON ends its JVM list with `-cp` and `${classpath}`. Both are
  // dropped here because the classpath is added below. A bare classpath
  // argument would make Java treat it as the main class.
  const versionJvm = flattenArguments(profile.json.arguments?.jvm)
    .filter((entry) => entry !== '-cp' && entry !== '-classpath' && entry !== '${classpath}')
    .map((entry) => substitute(entry, replacements));

  // Duplicate library paths are harmless but noisy; remove the extras.
  const seen = new Set<string>();
  const jvmArgs: string[] = [];
  for (const argument of [...plan.flags, ...versionJvm]) {
    if (argument === '-cp' || argument === '-classpath' || argument === '${classpath}') continue;
    if (argument.startsWith('-Djava.library.path')) continue;
    if (seen.has(argument) && argument.startsWith('-X')) continue;
    seen.add(argument);
    jvmArgs.push(argument);
  }
  jvmArgs.push(`-Djava.library.path=${natives}`);

  // Forge and NeoForge 1.17+ launch from a module path (`-p`) and pass their
  // classpath through -DlegacyClassPath. Adding -cp there conflicts with the
  // module path, so it is only added for profiles that launch from a classpath.
  const usesModulePath = jvmArgs.some(
    (argument) => argument === '-p' || argument === '--module-path' || argument.startsWith('--module-path='),
  );
  if (!usesModulePath) jvmArgs.push('-cp', classpath.join(path.delimiter));

  let gameArgs: string[];
  if (profile.json.arguments?.game?.length) {
    gameArgs = flattenArguments(profile.json.arguments.game).map((entry) =>
      substitute(entry, replacements),
    );
  } else {
    gameArgs = (profile.json.minecraftArguments ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .map((entry) => substitute(entry, replacements));
  }

  if (settings.fullscreen) gameArgs.push('--fullscreen');
  if (request.serverAddress) {
    const [host, port] = request.serverAddress.split(':');
    gameArgs.push('--server', host);
    if (port) gameArgs.push('--port', port);
  }

  const mainClass = profile.json.mainClass;
  if (!mainClass) {
    return { ok: false, error: 'This version has no main class. Reinstall it.' };
  }

  const unresolved = [...jvmArgs, ...gameArgs].filter((argument) => argument.includes('${'));
  if (unresolved.length) {
    emitLog({
      stream: 'stderr',
      text: `Unresolved placeholders in the launch arguments: ${unresolved.slice(0, 3).join(', ')}`,
      at: new Date().toISOString(),
    });
  }

  await ensureDir(profile.instanceDir);
  await ensureDir(logsDir(gameDir));
  const logFile = path.join(logsDir(gameDir), 'latest.log');
  await fs.writeFile(logFile, '', 'utf8');

  emitLog({
    stream: 'system',
    text: `Java: ${javaPath} (Java ${detectedJava})`,
    at: new Date().toISOString(),
  });
  if (profile.javaMajor === null) {
    emitLog({
      stream: 'system',
      text: 'This version does not declare a Java requirement, so no version check is applied.',
      at: new Date().toISOString(),
    });
  }
  emitLog({
    stream: 'system',
    text: `options.txt written to ${optionsFile}`,
    at: new Date().toISOString(),
  });
  emitLog({
    stream: 'system',
    text: packNote,
    at: new Date().toISOString(),
  });
  if (modNote) emitLog({ stream: 'system', text: modNote, at: new Date().toISOString() });
  emitLog({
    stream: 'system',
    text: `${plan.xmxMb} MB heap · ${classpath.length} classpath entries · ${profile.json.libraries?.length ?? 0} libraries${usesModulePath ? ' · module path' : ''}`,
    at: new Date().toISOString(),
  });

  const startedAt = new Date().toISOString();
  let child: ChildProcessWithoutNullStreams;
  try {
    child = spawn(javaPath, [...jvmArgs, mainClass, ...gameArgs], {
      cwd: profile.instanceDir,
      windowsHide: false,
      env: { ...process.env },
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Java could not be started.',
    };
  }

  running = { child, startedAt, logFile };

  // A failed spawn emits `error` (and, for ENOENT, may never emit `exit`), so the
  // running state has to be cleared from both paths exactly once.
  let settled = false;
  const finish = (code: number | null, failure?: string) => {
    if (settled) return;
    settled = true;
    running = null;
    const endedAt = new Date().toISOString();
    if (failure) {
      emitLog({ stream: 'stderr', text: failure, at: endedAt });
      void fs.appendFile(logFile, `[stderr] ${failure}\n`).catch(() => undefined);
    }
    emitLog({
      stream: 'system',
      text: `Minecraft exited with code ${code ?? 'unknown'}.`,
      at: endedAt,
    });
    emitExit({ code, startedAt, endedAt });
  };

  if (settings.gameBoost) {
    const pid = child.pid;
    if (process.platform === 'win32' && pid) {
      try {
        const booster = spawn(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { $p.PriorityClass = 'High'; Write-Output 'high' } else { Write-Output 'missing' }`,
          ],
          { windowsHide: true },
        );
        booster.on('error', () => {
          emitLog({
            stream: 'system',
            text: 'Game boost: PowerShell could not be started, so the default process priority was kept.',
            at: new Date().toISOString(),
          });
        });
        booster.on('close', (code) => {
          emitLog({
            stream: 'system',
            text:
              code === 0
                ? `Game boost: high process priority requested for Java (PID ${pid}).`
                : 'Game boost: Windows kept the default process priority.',
            at: new Date().toISOString(),
          });
        });
      } catch {
        emitLog({
          stream: 'system',
          text: 'Game boost: the priority call could not run; the game starts normally.',
          at: new Date().toISOString(),
        });
      }
    } else {
      emitLog({
        stream: 'system',
        text: 'Game boost skipped: raising process priority is a Windows-only step.',
        at: new Date().toISOString(),
      });
    }
  }

  const push = (stream: 'stdout' | 'stderr', chunk: string) => {
    for (const raw of chunk.split(/\r?\n/)) {
      const text = raw.trimEnd();
      if (!text) continue;
      emitLog({ stream, text, at: new Date().toISOString() });
      void fs.appendFile(logFile, `[${stream}] ${text}\n`).catch(() => undefined);
    }
  };

  child.stdout.on('data', (chunk: Buffer) => push('stdout', chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => push('stderr', chunk.toString()));

  child.on('error', (error) => {
    finish(null, `Java process error: ${error.message}`);
  });
  child.on('close', (code) => finish(code));

  return {
    ok: true,
    detail: `Started ${mainClass} with ${classpath.length} classpath entries${usesModulePath ? ' on the module path' : ''}.`,
  };
}
