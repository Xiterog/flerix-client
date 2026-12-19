import { uid } from '../lib/format';
import type { LoaderId, ModEntry, Modpack } from './types';

export const MODPACK_MARKER = 'flerix-modpack';

export function createModpack(args: {
  name: string;
  description: string;
  gameVersion: string;
  loader: LoaderId;
  ramMb: number;
  mods: ModEntry[];
}): Modpack {
  const now = new Date().toISOString();
  return {
    id: uid('pack'),
    name: args.name.trim().slice(0, 60) || 'Untitled modpack',
    description: args.description.trim().slice(0, 240),
    gameVersion: args.gameVersion,
    loader: args.loader,
    ramMb: args.ramMb,
    mods: args.mods.map((mod) => ({ ...mod })),
    createdAt: now,
    updatedAt: now,
  };
}

export function exportModpack(pack: Modpack): string {
  return JSON.stringify(
    {
      flerix: MODPACK_MARKER,
      version: 1,
      name: pack.name,
      description: pack.description,
      gameVersion: pack.gameVersion,
      loader: pack.loader,
      ramMb: pack.ramMb,
      exportedAt: new Date().toISOString(),
      mods: pack.mods.map((mod) => ({
        projectId: mod.projectId,
        slug: mod.slug,
        title: mod.title,
        description: mod.description,
        versionId: mod.versionId,
        versionNumber: mod.versionNumber,
        fileName: mod.fileName,
        url: mod.url,
        sha1: mod.sha1,
        sizeBytes: mod.sizeBytes,
        iconUrl: mod.iconUrl,
        categories: mod.categories,
        downloads: mod.downloads,
        loaders: mod.loaders,
        gameVersions: mod.gameVersions,
        enabled: mod.enabled,
      })),
    },
    null,
    2,
  );
}

export interface InstalledPackMod {
  path: string;
  fileName: string;
  url: string;
  sha1: string | null;
  sizeBytes: number | null;
}

export function downloadedModpackId(projectId: string): string {
  return `modrinth_${projectId.replace(/[^\w-]/g, '_')}`;
}

/** Builds a library entry for a Modrinth modpack that was just installed. */
export function downloadedModpack(
  args: {
    projectId: string;
    slug: string;
    name: string;
    description: string;
    gameVersion: string;
    loader: LoaderId;
    ramMb: number;
    versionNumber: string;
    iconUrl?: string | null;
    mods: InstalledPackMod[];
  },
  existing?: Modpack,
): Modpack {
  const now = new Date().toISOString();
  const sourceId = args.projectId;
  const mods: ModEntry[] = args.mods.map((file) => ({
    projectId: `${sourceId}:${file.path}`,
    slug: args.slug,
    title: file.fileName.replace(/\.jar$/i, ''),
    description: `Included in ${args.name}`,
    author: '',
    iconUrl: null,
    categories: [],
    downloads: 0,
    versionId: '',
    versionNumber: args.versionNumber,
    fileName: file.fileName,
    url: file.url,
    sha1: file.sha1,
    sizeBytes: file.sizeBytes,
    enabled: true,
    loaders: [args.loader],
    gameVersions: [args.gameVersion],
    installedAt: now,
  }));
  return {
    id: downloadedModpackId(sourceId),
    name: args.name.trim().slice(0, 60) || 'Modrinth modpack',
    description: args.description.trim().slice(0, 240),
    gameVersion: args.gameVersion,
    loader: args.loader,
    ramMb: args.ramMb,
    mods,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    source: 'modrinth',
    sourceId,
    versionNumber: args.versionNumber,
    iconUrl: args.iconUrl ?? null,
  };
}

export interface ImportResult {
  pack: Modpack | null;
  error: string | null;
  skipped: number;
}

export function importModpack(raw: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { pack: null, error: 'That file is not valid JSON.', skipped: 0 };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { pack: null, error: 'The file does not contain a modpack object.', skipped: 0 };
  }

  const candidate = parsed as {
    flerix?: unknown;
    name?: unknown;
    description?: unknown;
    gameVersion?: unknown;
    loader?: unknown;
    ramMb?: unknown;
    mods?: unknown;
  };

  if (candidate.flerix !== MODPACK_MARKER) {
    return {
      pack: null,
      error: 'This is not a FLERIX modpack export.',
      skipped: 0,
    };
  }
  if (!Array.isArray(candidate.mods)) {
    return { pack: null, error: 'The export has no mod list.', skipped: 0 };
  }
  if (typeof candidate.gameVersion !== 'string' || !candidate.gameVersion) {
    return { pack: null, error: 'The export has no Minecraft version.', skipped: 0 };
  }

  const validLoaders: LoaderId[] = ['vanilla', 'fabric', 'forge', 'neoforge'];
  const loader = validLoaders.includes(candidate.loader as LoaderId)
    ? (candidate.loader as LoaderId)
    : 'fabric';

  let skipped = 0;
  const mods = candidate.mods.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') {
      skipped += 1;
      return [];
    }
    const mod = entry as Partial<ModEntry>;
    if (
      typeof mod.projectId !== 'string' ||
      typeof mod.slug !== 'string' ||
      typeof mod.title !== 'string' ||
      typeof mod.fileName !== 'string' ||
      typeof mod.url !== 'string'
    ) {
      skipped += 1;
      return [];
    }
    return [
      {
        projectId: mod.projectId,
        slug: mod.slug,
        title: mod.title,
        description: typeof mod.description === 'string' ? mod.description : '',
        author: typeof mod.author === 'string' ? mod.author : '',
        iconUrl: typeof mod.iconUrl === 'string' ? mod.iconUrl : null,
        categories: Array.isArray(mod.categories)
          ? mod.categories.filter((entry): entry is string => typeof entry === 'string')
          : [],
        downloads: typeof mod.downloads === 'number' ? mod.downloads : 0,
        versionId: typeof mod.versionId === 'string' ? mod.versionId : '',
        versionNumber: typeof mod.versionNumber === 'string' ? mod.versionNumber : '',
        fileName: mod.fileName,
        url: mod.url,
        sha1: typeof mod.sha1 === 'string' ? mod.sha1 : null,
        sizeBytes: typeof mod.sizeBytes === 'number' ? mod.sizeBytes : null,
        enabled: mod.enabled !== false,
        loaders: Array.isArray(mod.loaders)
          ? mod.loaders.filter((entry): entry is string => typeof entry === 'string')
          : [],
        gameVersions: Array.isArray(mod.gameVersions)
          ? mod.gameVersions.filter((entry): entry is string => typeof entry === 'string')
          : [],
        installedAt: new Date().toISOString(),
      } satisfies ModEntry,
    ];
  });

  const now = new Date().toISOString();
  const pack: Modpack = {
    id: uid('pack'),
    name:
      typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim().slice(0, 60)
        : 'Imported modpack',
    description:
      typeof candidate.description === 'string' ? candidate.description.slice(0, 240) : '',
    gameVersion: candidate.gameVersion,
    loader,
    ramMb:
      typeof candidate.ramMb === 'number' && candidate.ramMb >= 1024
        ? Math.min(32768, Math.round(candidate.ramMb))
        : 4096,
    mods,
    createdAt: now,
    updatedAt: now,
  };

  return { pack, error: null, skipped };
}
