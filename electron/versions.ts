import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { downloadFile, fetchJson, sha1OfFile } from './http';
import { extractZip } from './zip';
import {
  assetsRoot,
  ensureDir,
  instanceDir,
  instanceModsDir,
  launcherLayoutRoot,
  librariesRoot,
  pathExists,
  sharedRoot,
  versionsRoot,
} from './paths';
import type { LoaderId } from '../src/core/types';

/* ------------------------------ types ------------------------------ */

export interface Rule {
  action: 'allow' | 'disallow';
  os?: { name?: string; arch?: string };
  features?: Record<string, boolean>;
}

export interface Artifact {
  path?: string;
  url: string;
  sha1?: string;
  size?: number;
}

export interface Library {
  name: string;
  /** Maven repository for profiles that list coordinates instead of files. */
  url?: string;
  /** Hash and size of the Maven file, when the profile gives them. */
  sha1?: string;
  size?: number;
  downloads?: {
    artifact?: Artifact;
    classifiers?: Record<string, Artifact>;
  };
  natives?: Record<string, string>;
  rules?: Rule[];
  extract?: { exclude?: string[] };
}

export type ArgumentValue =
  | string
  | {
      rules?: Rule[];
      value: string | string[];
    };

export interface VersionJson {
  id: string;
  type?: string;
  mainClass: string;
  assets?: string;
  assetIndex?: { id: string; url: string; sha1?: string; size?: number };
  downloads?: { client?: Artifact };
  libraries?: Library[];
  arguments?: { game?: ArgumentValue[]; jvm?: ArgumentValue[] };
  minecraftArguments?: string;
  javaVersion?: { component?: string; majorVersion?: number };
  inheritsFrom?: string;
  releaseTime?: string;
  time?: string;
  complianceLevel?: number;
}

export interface InstallReport {
  versionId: string;
  instanceDir: string;
  libraries: number;
  assets: number;
  natives: number;
  javaMajor: number;
  loader: LoaderId;
  loaderVersion: string | null;
}

export interface InstallOptions {
  gameDir: string;
  versionId: string;
  versionUrl: string;
  loader: LoaderId;
  verify: boolean;
  concurrency: number;
  onProgress: (stage: string, current: number, total: number, detail?: string) => void;
}

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FABRIC_META = 'https://meta.fabricmc.net/v2';
const FORGE_PROMOTIONS = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const NEOFORGE_VERSIONS =
  'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';

/* --------------------------- rule engine --------------------------- */

export function rulesAllow(rules: Rule[] | undefined): boolean {
  if (!rules?.length) return true;
  let allowed = false;
  for (const rule of rules) {
    const os = rule.os;
    if (os?.name && os.name !== 'windows') continue;
    if (os?.arch && os.arch !== 'x86') continue;
    if (rule.features) continue;
    allowed = rule.action === 'allow';
  }
  return allowed;
}

/* ----------------------------- helpers ---------------------------- */

export function versionDir(gameDir: string, versionId: string): string {
  return path.join(versionsRoot(gameDir), versionId);
}

export function versionJsonPath(gameDir: string, versionId: string): string {
  return path.join(versionDir(gameDir, versionId), `${versionId}.json`);
}

async function runProcess(
  command: string,
  args: string[],
  cwd: string,
): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, windowsHide: true });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', (error) => resolve({ code: -1, output: `${output}\n${error.message}` }));
    child.on('exit', (code) => resolve({ code: code ?? -1, output }));
  });
}

async function pool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const limit = Math.max(1, Math.min(16, concurrency));
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      await worker(items[index], index);
    }
  });
  await Promise.all(runners);
}

export async function fetchManifest(): Promise<{
  latest: { release: string; snapshot: string };
  versions: Array<{ id: string; type: string; url: string; releaseTime: string; sha1: string }>;
}> {
  return fetchJson(MANIFEST_URL);
}

/* --------------------------- version json -------------------------- */

export async function ensureVersionJson(
  gameDir: string,
  versionId: string,
  versionUrl: string,
): Promise<VersionJson> {
  const target = versionJsonPath(gameDir, versionId);
  if (await pathExists(target)) {
    try {
      return JSON.parse(await fs.readFile(target, 'utf8')) as VersionJson;
    } catch {
      await fs.rm(target, { force: true });
    }
  }
  const json = await fetchJson<VersionJson>(versionUrl);
  await ensureDir(path.dirname(target));
  await fs.writeFile(target, JSON.stringify(json, null, 2));
  return json;
}

/** Resolves `inheritsFrom` chains by merging libraries and argument lists. */
export async function resolveWithInheritance(
  gameDir: string,
  jsonPath: string,
  depth = 0,
): Promise<VersionJson> {
  const json = JSON.parse(await fs.readFile(jsonPath, 'utf8')) as VersionJson;
  if (!json.inheritsFrom || depth > 3) return json;

  const parentDirCandidates = [
    path.join(versionsRoot(gameDir), json.inheritsFrom, `${json.inheritsFrom}.json`),
    path.join(launcherLayoutRoot(gameDir), 'versions', json.inheritsFrom, `${json.inheritsFrom}.json`),
  ];

  let parentPath: string | null = null;
  for (const candidate of parentDirCandidates) {
    if (await pathExists(candidate)) {
      parentPath = candidate;
      break;
    }
  }
  if (!parentPath) {
    throw new Error(
      `The parent version ${json.inheritsFrom} is missing. Install it before launching this profile.`,
    );
  }

  const parent = await resolveWithInheritance(gameDir, parentPath, depth + 1);

  const mergedArguments = {
    game: [...(parent.arguments?.game ?? []), ...(json.arguments?.game ?? [])],
    jvm: [...(parent.arguments?.jvm ?? []), ...(json.arguments?.jvm ?? [])],
  };

  return {
    ...parent,
    ...json,
    mainClass: json.mainClass ?? parent.mainClass,
    assets: json.assets ?? parent.assets,
    assetIndex: json.assetIndex ?? parent.assetIndex,
    downloads: json.downloads ?? parent.downloads,
    javaVersion: json.javaVersion ?? parent.javaVersion,
    libraries: [...(parent.libraries ?? []), ...(json.libraries ?? [])],
    arguments:
      mergedArguments.game.length || mergedArguments.jvm.length ? mergedArguments : undefined,
    minecraftArguments: json.minecraftArguments ?? parent.minecraftArguments,
  };
}

/* ----------------------------- installs --------------------------- */

const MAVEN_COORDINATE = /^([^:@]+):([^:@]+):([^:@]+)(?::([^:@]+))?(?:@([^:@]+))?$/;

/**
 * Returns the file of a library. Vanilla manifests give a downloads block with
 * a URL. Fabric, Forge and NeoForge profiles give only a Maven name and a
 * repository URL, for example net.fabricmc:fabric-loader:0.16.10 with
 * https://maven.fabricmc.net/. Without this the loader jar never reaches the
 * classpath, and the game fails with ClassNotFoundException for KnotClient.
 */
function artifactFor(
  library: Library,
): { path: string; url: string; sha1: string | null; size: number | null } | null {
  const artifact = library.downloads?.artifact;
  if (artifact?.url) {
    return {
      path: artifact.path ?? `${library.name.replace(/[:@]/g, '/')}.jar`,
      url: artifact.url,
      sha1: artifact.sha1 ?? null,
      size: artifact.size ?? null,
    };
  }
  if (!library.url) return null;
  const match = MAVEN_COORDINATE.exec(library.name);
  if (!match) return null;
  const [, group, name, version, classifier, extension] = match;
  const file = `${name}-${version}${classifier ? `-${classifier}` : ''}.${extension ?? 'jar'}`;
  const relative = `${group.replace(/\./g, '/')}/${name}/${version}/${file}`;
  const base = library.url.endsWith('/') ? library.url : `${library.url}/`;
  return { path: relative, url: `${base}${relative}`, sha1: library.sha1 ?? null, size: library.size ?? null };
}

async function installLibraries(
  gameDir: string,
  json: VersionJson,
  options: InstallOptions,
  progress: (stage: string, current: number, total: number, detail?: string) => void,
  offset: number,
  total: number,
): Promise<{ count: number; natives: number }> {
  const libraries = (json.libraries ?? []).filter((library) => rulesAllow(library.rules));
  let index = 0;
  let natives = 0;

  await pool(libraries, options.concurrency, async (library) => {
    index += 1;
    progress('Libraries', offset + index, total, library.name.split(':')[1]);

    const artifact = artifactFor(library);
    if (artifact) {
      const destination = path.join(librariesRoot(gameDir), ...artifact.path.split('/'));
      await downloadFile({
        url: artifact.url,
        destination,
        sha1: artifact.sha1,
        size: artifact.size,
        verify: options.verify,
      });
    }

    const classifierKey = library.natives?.windows;
    if (classifierKey) {
      const classifier = classifierKey.replace('${arch}', '64');
      const nativeArtifact = library.downloads?.classifiers?.[classifier];
      if (nativeArtifact) {
        const relative = nativeArtifact.path ?? `${library.name}-${classifier}.jar`;
        const archive = path.join(librariesRoot(gameDir), ...relative.split('/'));
        await downloadFile({
          url: nativeArtifact.url,
          destination: archive,
          sha1: nativeArtifact.sha1 ?? null,
          size: nativeArtifact.size ?? null,
          verify: options.verify,
        });
        const nativesDir = path.join(versionDir(gameDir, json.id), 'natives');
        await ensureDir(nativesDir);
        const buffer = await fs.readFile(archive);
        const exclude = library.extract?.exclude ?? [];
        await extractZip(buffer, nativesDir, {
          suffixes: ['.dll'],
          excludePrefixes: exclude,
        });
        natives += 1;
      }
    }
  });

  return { count: libraries.length, natives };
}

async function installAssets(
  gameDir: string,
  json: VersionJson,
  options: InstallOptions,
  progress: (stage: string, current: number, total: number, detail?: string) => void,
  offset: number,
  total: number,
): Promise<number> {
  const indexRef = json.assetIndex;
  if (!indexRef) return 0;

  const indexDir = path.join(assetsRoot(gameDir), 'indexes');
  const indexFile = path.join(indexDir, `${indexRef.id}.json`);
  await downloadFile({
    url: indexRef.url,
    destination: indexFile,
    sha1: indexRef.sha1 ?? null,
    size: indexRef.size ?? null,
    verify: options.verify,
  });

  const index = JSON.parse(await fs.readFile(indexFile, 'utf8')) as {
    objects: Record<string, { hash: string; size: number }>;
  };
  const objects = Object.values(index.objects ?? {});
  let index2 = 0;

  await pool(objects, Math.max(4, options.concurrency), async (object) => {
    index2 += 1;
    progress('Assets', offset + index2, total);
    const relative = path.join(
      assetsRoot(gameDir),
      'objects',
      object.hash.slice(0, 2),
      object.hash,
    );
    await downloadFile({
      url: `https://resources.download.minecraft.net/${object.hash.slice(0, 2)}/${object.hash}`,
      destination: relative,
      sha1: object.hash,
      size: object.size,
      verify: options.verify,
    });
  });

  return objects.length;
}

export async function fabricLoaderVersion(gameVersion: string): Promise<string | null> {
  try {
    const loaders = await fetchJson<Array<{ loader: { version: string; stable: boolean } }>>(
      `${FABRIC_META}/versions/loader/${encodeURIComponent(gameVersion)}`,
    );
    return loaders.find((entry) => entry.loader.stable)?.loader.version ?? loaders[0]?.loader.version ?? null;
  } catch {
    return null;
  }
}

async function installFabric(
  gameDir: string,
  base: VersionJson,
  loaderVersion: string,
): Promise<VersionJson> {
  const profile = await fetchJson<{
    libraries: Library[];
    mainClass: string;
  }>(
    `${FABRIC_META}/versions/loader/${encodeURIComponent(base.id)}/${encodeURIComponent(
      loaderVersion,
    )}/profile/json`,
  );

  const mergedId = `${base.id}-fabric`;
  const merged: VersionJson = {
    ...base,
    id: mergedId,
    mainClass: profile.mainClass,
    libraries: [...(base.libraries ?? []), ...profile.libraries],
  };

  const target = versionJsonPath(gameDir, mergedId);
  await ensureDir(path.dirname(target));
  await fs.writeFile(target, JSON.stringify(merged, null, 2));
  return merged;
}

async function installForgeLike(
  gameDir: string,
  base: VersionJson,
  loader: 'forge' | 'neoforge',
  javaPath: string | null,
  onOutput: (line: string) => void,
): Promise<VersionJson> {
  const layoutRoot = launcherLayoutRoot(gameDir);
  const vanillaPath = versionJsonPath(gameDir, base.id);
  const layoutVersionDir = path.join(layoutRoot, 'versions', base.id);
  await ensureDir(layoutVersionDir);
  await fs.copyFile(vanillaPath, path.join(layoutVersionDir, `${base.id}.json`));

  let installerUrl: string;
  let label: string;

  if (loader === 'forge') {
    const promotions = await fetchJson<{ promos: Record<string, string> }>(FORGE_PROMOTIONS);
    const version =
      promotions.promos[`${base.id}-latest`] ??
      promotions.promos[`${base.id}-recommended`] ??
      null;
    if (!version) {
      throw new Error(`There is no Forge build published for Minecraft ${base.id}.`);
    }
    label = `${base.id}-${version}`;
    installerUrl = `https://maven.minecraftforge.net/net/minecraftforge/forge/${label}/forge-${label}-installer.jar`;
  } else {
    const versions = await fetchJson<{ versions: string[] }>(NEOFORGE_VERSIONS);
    const [major, minor] = base.id.replace(/^1\./, '').split('.');
    const prefix = `${major}.${minor}.`;
    const candidates = versions.versions
      .filter((entry) => entry.startsWith(prefix) && /^\d/.test(entry))
      .sort((a, b) => (a > b ? -1 : 1));
    const version = candidates[0];
    if (!version) {
      throw new Error(`There is no NeoForge build published for Minecraft ${base.id}.`);
    }
    label = version;
    installerUrl = `https://maven.neoforged.net/releases/net/neoforged/neoforge/${version}/neoforge-${version}-installer.jar`;
  }

  const installerPath = path.join(sharedRoot(gameDir), 'installers', `${label}-installer.jar`);
  await downloadFile({ url: installerUrl, destination: installerPath, verify: false });

  const java = javaPath ?? 'java';
  onOutput(`Running the ${loader === 'forge' ? 'Forge' : 'NeoForge'} installer (${label}).`);
  const result = await runProcess(java, ['-jar', installerPath, '--installClient', layoutRoot], layoutRoot);
  if (result.code !== 0) {
    throw new Error(
      `The ${loader} installer exited with code ${result.code}. ${result.output.slice(-400)}`,
    );
  }

  const generatedDir = path.join(layoutRoot, 'versions');
  const entries = await fs.readdir(generatedDir, { withFileTypes: true });
  const generated = entries
    .filter((entry) => entry.isDirectory() && entry.name !== base.id)
    .map((entry) => entry.name)
    .filter((name) => (loader === 'forge' ? name.startsWith(base.id) : true))
    .sort((a, b) => (a > b ? -1 : 1));

  const generatedId = generated[0];
  if (!generatedId) {
    throw new Error(`The ${loader} installer did not produce a version profile.`);
  }

  const generatedPath = path.join(generatedDir, generatedId, `${generatedId}.json`);
  const resolved = await resolveWithInheritance(gameDir, generatedPath);

  const target = versionJsonPath(gameDir, `${base.id}-${loader}`);
  await ensureDir(path.dirname(target));
  await fs.writeFile(target, JSON.stringify({ ...resolved, id: `${base.id}-${loader}` }, null, 2));

  return { ...resolved, id: `${base.id}-${loader}` };
}

/* ------------------------------ install ---------------------------- */

export interface InstalledProfile {
  versionId: string;
  instanceDir: string;
  jsonPath: string;
  json: VersionJson;
  loader: LoaderId;
  loaderVersion: string | null;
  gameDir: string;
  javaMajor: number;
}

export async function installVersion(options: InstallOptions): Promise<InstallReport> {
  const { gameDir, versionId, versionUrl, loader, verify } = options;

  const base = await ensureVersionJson(gameDir, versionId, versionUrl);
  const libraryTotal = (base.libraries ?? []).length;
  const assetTotal = base.assetIndex ? 1 : 0;
  const total = 3 + libraryTotal + assetTotal;

  options.onProgress('Version manifest', 1, total, versionId);

  const clientArtifact = base.downloads?.client;
  if (!clientArtifact?.url) {
    throw new Error(`${versionId} has no client jar in its manifest.`);
  }
  options.onProgress('Client jar', 2, total, versionId);
  await downloadFile({
    url: clientArtifact.url,
    destination: path.join(versionDir(gameDir, versionId), `${versionId}.jar`),
    sha1: clientArtifact.sha1 ?? null,
    size: clientArtifact.size ?? null,
    verify,
  });

  const libraries = await installLibraries(
    gameDir,
    base,
    options,
    options.onProgress,
    2,
    total,
  );

  let assets = 0;
  if (base.assetIndex) {
    assets = await installAssets(
      gameDir,
      base,
      options,
      options.onProgress,
      2 + libraries.count,
      total,
    );
  }

  options.onProgress('Loader profile', 2 + libraries.count, total, loader);

  let loaderVersion: string | null = null;
  if (loader === 'fabric') {
    loaderVersion = await fabricLoaderVersion(versionId);
    if (!loaderVersion) {
      throw new Error(`Fabric has no loader build for Minecraft ${versionId}.`);
    }
    await installFabric(gameDir, base, loaderVersion);
  } else if (loader === 'forge' || loader === 'neoforge') {
    const profile = await installForgeLike(
      gameDir,
      base,
      loader,
      process.env.FLERIX_JAVA ?? null,
      (line) => options.onProgress('Loader installer', 2 + libraries.count, total, line),
    );
    loaderVersion = profile.id;
  }

  const instance = instanceDir(gameDir, versionId, loader);
  await ensureDir(instance);
  await ensureDir(path.join(instance, 'mods'));
  await fs.writeFile(
    path.join(instance, 'instance.json'),
    JSON.stringify(
      {
        versionId,
        loader,
        loaderVersion,
        installedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );

  options.onProgress('Finished', total, total, versionId);

  return {
    versionId,
    instanceDir: instance,
    libraries: libraries.count,
    assets,
    natives: libraries.natives,
    javaMajor: base.javaVersion?.majorVersion ?? 21,
    loader,
    loaderVersion,
  };
}

/* ------------------------- launch resolution ----------------------- */

export interface LaunchProfile {
  json: VersionJson;
  jsonPath: string;
  instanceDir: string;
  modsDir: string;
  assetIndexId: string;
  gameDir: string;
  /** The declared Java requirement, or null when the manifest has none. */
  javaMajor: number | null;
}

export async function resolveLaunchProfile(args: {
  gameDir: string;
  versionId: string;
  loader: LoaderId;
}): Promise<LaunchProfile> {
  const { gameDir, versionId, loader } = args;

  const loaderVersionId = loader === 'vanilla' ? versionId : `${versionId}-${loader}`;
  // A loader launch never falls back to the plain version: that would start
  // vanilla and drop the mods without a word.
  const candidates = [versionJsonPath(gameDir, loaderVersionId)];

  let jsonPath: string | null = null;
  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      jsonPath = candidate;
      break;
    }
  }
  if (!jsonPath) {
    throw new Error(
      `Version ${versionId} is not installed with ${loader}. Install it on the Versions page first.`,
    );
  }

  const merged = await resolveWithInheritance(gameDir, jsonPath);

  // Ensure loader libraries exist even if the generated profile lost them. The
  // loader profiles name their jars as Maven coordinates, so this also repairs
  // installs made before the coordinate handling was added.
  const libraries = merged.libraries ?? [];
  for (const library of libraries) {
    if (!rulesAllow(library.rules)) continue;
    if (library.natives && library.natives.windows) continue;
    const artifact = artifactFor(library);
    if (!artifact) continue;
    const target = path.join(librariesRoot(gameDir), ...artifact.path.split('/'));
    if (!(await pathExists(target))) {
      await downloadFile({
        url: artifact.url,
        destination: target,
        sha1: artifact.sha1,
        size: artifact.size,
        verify: true,
      });
    }
  }

  const assetsId = merged.assetIndex?.id ?? merged.assets ?? 'legacy';
  const instance = instanceDir(gameDir, versionId, loader);
  await ensureDir(instance);

  return {
    json: merged,
    jsonPath,
    instanceDir: instance,
    modsDir: path.join(instance, 'mods'),
    assetIndexId: assetsId,
    gameDir,
    javaMajor: merged.javaVersion?.majorVersion ?? null,
  };
}

export async function classpathFor(profile: LaunchProfile): Promise<string[]> {
  const entries: string[] = [];

  const baseId = profile.json.id.replace(/-fabric$|-forge$|-neoforge$/, '');
  const clientJar = path.join(versionDir(profile.gameDir, baseId), `${baseId}.jar`);
  const fallbackJar = path.join(versionDir(profile.gameDir, profile.json.id), `${profile.json.id}.jar`);

  if (await pathExists(clientJar)) entries.push(clientJar);
  else if (await pathExists(fallbackJar)) entries.push(fallbackJar);
  else {
    throw new Error(
      `The Minecraft client jar for ${baseId} is missing. Install ${baseId} again on the Versions page.`,
    );
  }

  const missing: string[] = [];
  for (const library of profile.json.libraries ?? []) {
    if (!rulesAllow(library.rules)) continue;
    if (library.natives && library.natives.windows) continue;
    // The x86 and arm64 native jars hold DLLs with the same names as the x64
    // ones, so they stay off the classpath of this x64 launcher.
    if (/:natives-windows-(x86|arm64)$/.test(library.name)) continue;
    const artifact = artifactFor(library);
    if (!artifact) continue;
    const target = path.join(librariesRoot(profile.gameDir), ...artifact.path.split('/'));
    if (await pathExists(target)) entries.push(target);
    else missing.push(library.name);
  }

  if (missing.length) {
    throw new Error(
      `${missing.length} required librar${missing.length === 1 ? 'y is' : 'ies are'} missing (${missing.slice(0, 3).join(', ')}). Install the version again on the Versions page.`,
    );
  }

  return entries;
}

export async function nativesDirFor(gameDir: string, versionId: string): Promise<string> {
  const directory = path.join(versionDir(gameDir, versionId), 'natives');
  await ensureDir(directory);
  return directory;
}

export async function verifyInstall(gameDir: string, versionId: string): Promise<boolean> {
  const jar = path.join(versionDir(gameDir, versionId), `${versionId}.jar`);
  if (!(await pathExists(jar))) return false;
  await sha1OfFile(jar);
  return true;
}

export async function listInstalled(gameDir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(versionsRoot(gameDir), { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {
    return [];
  }
}

export { instanceModsDir, instanceDir };
