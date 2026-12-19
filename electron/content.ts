import type { Dirent } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { downloadFile, fetchJson, sha1OfFile } from './http';
import {
  ensureDir,
  instanceDir,
  instanceModsDir,
  pathExists,
  sharedRoot,
  versionsRoot,
} from './paths';
import { extractZip, readZipEntries } from './zip';
import { installVersion } from './versions';
import type { LoaderId } from '../src/core/types';

/**
 * Installs shaders, resource packs and Modrinth `.mrpack` modpacks into the
 * instance folders that the launch engine already reads.
 */

export type ContentKind = 'mod' | 'shader' | 'resourcepack';

export type ContentProgress = (
  stage: string,
  current: number,
  total: number,
  detail?: string,
) => void;

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

const FOLDERS: Record<ContentKind, string> = {
  mod: 'mods',
  shader: 'shaderpacks',
  resourcepack: 'resourcepacks',
};

export function contentFolder(
  gameDir: string,
  versionId: string,
  loader: LoaderId,
  kind: ContentKind,
): string {
  if (kind === 'mod') return instanceModsDir(gameDir, versionId, loader);
  return path.join(instanceDir(gameDir, versionId, loader), FOLDERS[kind]);
}

export interface ContentInstallOptions {
  gameDir: string;
  versionId: string;
  loader: LoaderId;
  kind: ContentKind;
  fileName: string;
  url: string;
  sha1: string | null;
  onProgress: ContentProgress;
}

export interface ContentInstallResult {
  destination: string;
  skipped: boolean;
}

export async function installContentFile(
  options: ContentInstallOptions,
): Promise<ContentInstallResult> {
  if (!options.versionId) {
    throw new Error(
      'Select a Minecraft version first: FLERIX installs content into that version’s instance folder.',
    );
  }

  const folder = contentFolder(options.gameDir, options.versionId, options.loader, options.kind);
  await ensureDir(folder);

  const fileName = path.basename(options.fileName).replace(/[\\/:*?"<>|]/g, '_');
  const destination = path.join(folder, fileName);

  if (await pathExists(destination)) {
    options.onProgress('Already installed', 1, 1, fileName);
    return { destination, skipped: true };
  }

  options.onProgress('Downloading', 0, 1, fileName);
  await downloadFile({
    url: options.url,
    destination,
    sha1: options.sha1,
    verify: Boolean(options.sha1),
  });
  options.onProgress('Finished', 1, 1, fileName);

  return { destination, skipped: false };
}

/* ----------------------------- modpacks ----------------------------- */

interface ModrinthPackFile {
  path: string;
  hashes?: { sha1?: string; sha512?: string };
  env?: { client?: 'required' | 'optional' | 'unsupported'; server?: string };
  downloads: string[];
  fileSize?: number;
}

interface ModrinthIndex {
  formatVersion: number;
  game: string;
  name: string;
  versionId?: string;
  dependencies: Record<string, string>;
  files: ModrinthPackFile[];
}

function loaderFromDependencies(dependencies: Record<string, string>): {
  loader: LoaderId;
  loaderVersion: string | null;
} {
  const fabric = dependencies['fabric-loader'];
  if (fabric) return { loader: 'fabric', loaderVersion: fabric };
  const quilt = dependencies['quilt-loader'];
  if (quilt) return { loader: 'fabric', loaderVersion: null };
  const neoforge = dependencies.neoforge;
  if (neoforge) return { loader: 'neoforge', loaderVersion: neoforge };
  const forge = dependencies.forge;
  if (forge) return { loader: 'forge', loaderVersion: forge };
  return { loader: 'vanilla', loaderVersion: null };
}

export interface ModpackInstallMeta {
  projectId?: string;
  slug?: string;
  name?: string;
  description?: string;
  versionNumber?: string;
  iconUrl?: string | null;
}

export interface ModpackInstallOptions {
  gameDir: string;
  /** The `.mrpack` download URL. */
  url: string;
  /** Modrinth details saved next to the instance so the pack can be restored. */
  meta?: ModpackInstallMeta;
  onProgress: ContentProgress;
}

export interface ModpackInstalledMod {
  path: string;
  fileName: string;
  url: string;
  sha1: string | null;
  sizeBytes: number | null;
}

export interface ModpackInstallResult {
  name: string;
  instanceDir: string;
  minecraftVersion: string;
  loader: LoaderId;
  loaderVersion: string | null;
  files: number;
  overrides: number;
  mods: ModpackInstalledMod[];
}

export async function installModpack(
  options: ModpackInstallOptions,
): Promise<ModpackInstallResult> {
  const archiveDir = path.join(sharedRoot(options.gameDir), 'modpacks');
  await ensureDir(archiveDir);
  const archivePath = path.join(archiveDir, `${Date.now()}.mrpack`);

  options.onProgress('Downloading modpack', 1, 3, 'Archive');
  await downloadFile({ url: options.url, destination: archivePath, verify: false });

  const buffer = await fs.readFile(archivePath);
  const indexEntry = readZipEntries(buffer).find((entry) =>
    entry.name.endsWith('modrinth.index.json'),
  );
  if (!indexEntry) {
    await fs.rm(archivePath, { force: true });
    throw new Error('That archive is not a Modrinth modpack (.mrpack).');
  }

  let index: ModrinthIndex;
  try {
    index = JSON.parse(indexEntry.data.toString('utf8')) as ModrinthIndex;
  } catch {
    throw new Error('The modpack index is not valid JSON.');
  }

  const minecraftVersion = index.dependencies?.minecraft;
  if (!minecraftVersion) {
    throw new Error('The modpack index does not declare a Minecraft version.');
  }

  const { loader, loaderVersion } = loaderFromDependencies(index.dependencies ?? {});
  if (loader === 'vanilla') {
    throw new Error('The modpack does not declare a supported mod loader.');
  }

  const target = instanceDir(options.gameDir, minecraftVersion, loader);
  await ensureDir(target);

  const files = (index.files ?? []).filter(
    (file) =>
      file.downloads?.length > 0 &&
      (!file.env?.client || file.env.client === 'required'),
  );

  let done = 0;
  for (const file of files) {
    const relative = file.path.replace(/^\.?[\\/]/, '');
    if (relative.includes('..')) continue;

    const destination = path.join(target, ...relative.split('/'));
    done += 1;

    if (await pathExists(destination)) {
      options.onProgress('Files already present', done, files.length, relative);
      continue;
    }

    await ensureDir(path.dirname(destination));
    await downloadFile({
      url: file.downloads[0],
      destination,
      sha1: file.hashes?.sha1 ?? null,
      size: file.fileSize ?? null,
      verify: Boolean(file.hashes?.sha1),
    });
    options.onProgress('Downloading files', done, files.length, relative);
  }

  options.onProgress('Extracting overrides', 0, 2, 'overrides');
  const overrides = await extractZip(buffer, target, { prefix: 'overrides/' });
  const clientOverrides = await extractZip(buffer, target, {
    prefix: 'client-overrides/',
  });

  const manifest = await fetchJson<{
    versions: Array<{ id: string; url: string }>;
  }>(MANIFEST_URL);
  const summary = manifest.versions.find((version) => version.id === minecraftVersion);
  if (!summary) {
    throw new Error(`Minecraft ${minecraftVersion} is not in the version index.`);
  }

  // The loader profile and its libraries must live in the shared layout so the
  // launch engine can resolve the classpath for this instance.
  await installVersion({
    gameDir: options.gameDir,
    versionId: minecraftVersion,
    versionUrl: summary.url,
    loader,
    verify: true,
    concurrency: 8,
    onProgress: options.onProgress,
  });

  await fs.rm(archivePath, { force: true });

  // Report the mod jars inside the pack so the launcher can save the pack
  // in the Modpacks library with its mod list.
  const mods: ModpackInstalledMod[] = files.flatMap((file) => {
    const relative = file.path.replace(/^\.?[\\/]/, '');
    const lower = relative.toLowerCase();
    if (!lower.startsWith('mods/') || !lower.endsWith('.jar')) return [];
    return [
      {
        path: relative,
        fileName: relative.split('/').pop() ?? relative,
        url: file.downloads[0],
        sha1: file.hashes?.sha1 ?? null,
        sizeBytes: file.fileSize ?? null,
      },
    ];
  });

  // Save the pack details inside the instance so the Modpacks library can
  // rebuild the entry even if the launcher state is cleared.
  const metadata: ScannedModpack = {
    instanceId: path.basename(target),
    projectId: options.meta?.projectId ?? null,
    slug: options.meta?.slug ?? null,
    name: options.meta?.name ?? index.name ?? 'Modpack',
    description: options.meta?.description ?? '',
    versionNumber: options.meta?.versionNumber ?? index.versionId ?? '',
    iconUrl: options.meta?.iconUrl ?? null,
    gameVersion: minecraftVersion,
    loader,
    installedAt: new Date().toISOString(),
    mods,
  };
  await fs
    .writeFile(path.join(target, 'flerix-modpack.json'), JSON.stringify(metadata, null, 2), 'utf8')
    .catch(() => undefined);

  return {
    name: index.name ?? 'Modpack',
    instanceDir: target,
    minecraftVersion,
    loader,
    loaderVersion,
    files: files.length,
    overrides: overrides.length + clientOverrides.length,
    mods,
  };
}

export interface ScannedModpack {
  instanceId: string;
  projectId: string | null;
  slug: string | null;
  name: string | null;
  description: string | null;
  versionNumber: string | null;
  iconUrl: string | null;
  gameVersion: string;
  loader: LoaderId;
  installedAt: string;
  mods: ModpackInstalledMod[];
}

const INSTANCE_LOADERS: LoaderId[] = ['fabric', 'forge', 'neoforge', 'vanilla'];

function parseInstanceName(name: string): { gameVersion: string; loader: LoaderId } | null {
  for (const loader of INSTANCE_LOADERS) {
    const suffix = `-${loader}`;
    if (name.endsWith(suffix) && name.length > suffix.length) {
      return { gameVersion: name.slice(0, -suffix.length), loader };
    }
  }
  return null;
}

/**
 * Lists modpack instances already present on disk. Older builds installed the
 * pack files but did not save a Modpacks library entry, so this recovers them
 * from the instance folder (and its flerix-modpack.json when present).
 */
export async function scanInstalledModpacks(gameDir: string): Promise<ScannedModpack[]> {
  const root = path.join(gameDir, 'instances');
  let entries: Dirent[] = [];
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const found: ScannedModpack[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(root, entry.name);

    let saved: Partial<ScannedModpack> | null = null;
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(dir, 'flerix-modpack.json'), 'utf8'));
      if (parsed && typeof parsed === 'object') saved = parsed as Partial<ScannedModpack>;
    } catch {
      saved = null;
    }

    const parsedName = parseInstanceName(entry.name);
    const gameVersion =
      typeof saved?.gameVersion === 'string' && saved.gameVersion
        ? saved.gameVersion
        : parsedName?.gameVersion;
    const loader = INSTANCE_LOADERS.includes(saved?.loader as LoaderId)
      ? (saved?.loader as LoaderId)
      : parsedName?.loader;
    if (!gameVersion || !loader) continue;

    const dirStat = await fs.stat(dir).catch(() => null);
    const installedAt =
      typeof saved?.installedAt === 'string' && saved.installedAt
        ? saved.installedAt
        : (dirStat?.birthtime ?? dirStat?.mtime ?? new Date()).toISOString();

    let mods: ModpackInstalledMod[] = [];
    if (Array.isArray(saved?.mods) && saved.mods.length) {
      mods = saved.mods.filter(
        (mod): mod is ModpackInstalledMod =>
          Boolean(mod && typeof mod.fileName === 'string' && mod.fileName),
      );
    } else {
      // Old installs have no metadata: read the jars that are on disk.
      const modsDir = path.join(dir, 'mods');
      let jarNames: string[] = [];
      try {
        jarNames = (await fs.readdir(modsDir, { withFileTypes: true }))
          .filter(
            (file) =>
              file.isFile() &&
              file.name.toLowerCase().endsWith('.jar') &&
              !/^FLX-Client-/i.test(file.name),
          )
          .map((file) => file.name);
      } catch {
        jarNames = [];
      }
      if (!jarNames.length) continue;
      for (const fileName of jarNames) {
        const filePath = path.join(modsDir, fileName);
        const sizeBytes = await fs.stat(filePath).then((stat) => stat.size).catch(() => null);
        const sha1 = await sha1OfFile(filePath).catch(() => null);
        mods.push({ path: `mods/${fileName}`, fileName, url: '', sha1, sizeBytes });
      }
    }

    found.push({
      instanceId: entry.name,
      projectId: typeof saved?.projectId === 'string' && saved.projectId ? saved.projectId : null,
      slug: typeof saved?.slug === 'string' && saved.slug ? saved.slug : null,
      name: typeof saved?.name === 'string' && saved.name ? saved.name : null,
      description:
        typeof saved?.description === 'string' && saved.description ? saved.description : null,
      versionNumber:
        typeof saved?.versionNumber === 'string' && saved.versionNumber
          ? saved.versionNumber
          : null,
      iconUrl: typeof saved?.iconUrl === 'string' && saved.iconUrl ? saved.iconUrl : null,
      gameVersion,
      loader,
      installedAt,
      mods,
    });
  }

  return found;
}

export function modpackInstance(
  gameDir: string,
  minecraftVersion: string,
  loader: LoaderId,
): string {
  return instanceDir(gameDir, minecraftVersion, loader);
}

export { versionsRoot };
