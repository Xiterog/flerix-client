import type {
  VersionDetail,
  VersionManifest,
  VersionSummary,
} from '../core/types';

/**
 * Live metadata clients. Mojang's piston meta, the official launcher content
 * service and Modrinth all send `Access-Control-Allow-Origin: *`, so the client
 * can read them directly from the renderer.
 */

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const CONTENT_BASE = 'https://launchercontent.mojang.com';
const NEWS_URL = `${CONTENT_BASE}/v2/javaPatchNotes.json`;
const MODRINTH = 'https://api.modrinth.com/v2';
const FABRIC_META = 'https://meta.fabricmc.net/v2';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly url?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const cache = new Map<string, { expires: number; value: Promise<unknown> }>();

async function getJson<T>(url: string, ttlMs = 5 * 60_000): Promise<T> {
  const now = Date.now();
  const hit = cache.get(url);
  if (hit && hit.expires > now) return hit.value as Promise<T>;

  const value = (async () => {
    let response: Response;
    try {
      response = await fetch(url, { headers: { Accept: 'application/json' } });
    } catch {
      cache.delete(url);
      throw new ApiError('Network request failed. Check the connection and retry.', url);
    }
    if (!response.ok) {
      cache.delete(url);
      throw new ApiError(
        `Request failed with status ${response.status}.`,
        url,
      );
    }
    return (await response.json()) as T;
  })();

  cache.set(url, { expires: now + ttlMs, value });
  return value;
}

/* ---------------------------- Minecraft ---------------------------- */

export async function loadManifest(): Promise<VersionManifest> {
  const raw = await getJson<{
    latest: { release: string; snapshot: string };
    versions: Array<VersionSummary>;
  }>(MANIFEST_URL, 10 * 60_000);

  return {
    latest: raw.latest,
    versions: raw.versions.map((version) => ({
      id: version.id,
      type: version.type,
      url: version.url,
      releaseTime: version.releaseTime,
      sha1: version.sha1,
      complianceLevel: version.complianceLevel,
    })),
    fetchedAt: Date.now(),
  };
}

export async function loadVersionDetail(url: string): Promise<VersionDetail> {
  const raw = await getJson<{
    id: string;
    type: string;
    mainClass: string;
    assets: string;
    javaVersion?: { component: string; majorVersion: number };
    releaseTime: string;
    time: string;
    libraries: Array<{
      name: string;
      downloads?: { artifact?: { size?: number; url?: string } };
    }>;
    downloads: Record<string, { url?: string; size?: number }>;
  }>(url, 30 * 60_000);
  return raw;
}

export interface NewsItem {
  id: string;
  title: string;
  version: string;
  type: string;
  date: string;
  summary: string;
  imageUrl: string | null;
  contentPath: string;
}

type RawNews = {
  entries?: Array<{
    id: string;
    title: string;
    version: string;
    type: string;
    date: string;
    shortText: string;
    image?: { url?: string } | null;
    contentPath: string;
  }>;
};

export async function loadNews(): Promise<NewsItem[]> {
  const raw = await getJson<RawNews>(NEWS_URL, 10 * 60_000);
  return (raw.entries ?? []).map((entry) => ({
    id: entry.id,
    title: entry.title,
    version: entry.version,
    type: entry.type,
    date: entry.date,
    summary: (entry.shortText ?? '').replace(/\s+/g, ' ').trim(),
    imageUrl: entry.image?.url ? `${CONTENT_BASE}${entry.image.url}` : null,
    contentPath: entry.contentPath,
  }));
}

export interface PatchNote {
  title: string;
  paragraphs: string[];
}

function htmlToParagraphs(html: string): string[] {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h1|h2|h3|li|div)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export async function loadPatchNote(contentPath: string): Promise<PatchNote> {
  const raw = await getJson<{ title?: string; body?: string }>(
    `${CONTENT_BASE}/v2/${contentPath}`,
    30 * 60_000,
  );
  const body = raw.body ?? '';
  const heading = raw.title ?? 'Patch notes';
  return {
    title: heading,
    paragraphs: htmlToParagraphs(body).slice(0, 90),
  };
}

/* ----------------------------- Fabric ------------------------------ */

export interface FabricLoader {
  version: string;
  stable: boolean;
}

export async function loadFabricLoaders(gameVersion: string): Promise<FabricLoader[]> {
  const raw = await getJson<Array<{ loader: { version: string; stable: boolean } }>>(
    `${FABRIC_META}/versions/loader/${encodeURIComponent(gameVersion)}`,
    30 * 60_000,
  );
  return raw.map((entry) => ({ version: entry.loader.version, stable: entry.loader.stable }));
}

/* ---------------------------- Modrinth ----------------------------- */

export interface ModrinthHit {
  project_id: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  categories: string[];
  display_categories?: string[];
  versions: string[];
  downloads: number;
  follows: number;
  icon_url: string | null;
  color?: number | null;
  latest_version?: string;
  client_side?: string;
  license?: string;
  date_modified?: string;
  date_created?: string;
}

export interface ModrinthSearchResult {
  hits: ModrinthHit[];
  total_hits: number;
  offset: number;
  limit: number;
}

export interface ModrinthProject {
  id: string;
  slug: string;
  title: string;
  description: string;
  body?: string;
  categories: string[];
  loaders: string[];
  game_versions: string[];
  downloads: number;
  followers: number;
  icon_url: string | null;
  license?: { id?: string; name?: string } | string;
  source_url?: string | null;
  issues_url?: string | null;
  gallery?: Array<{ url: string; title?: string; featured?: boolean }>;
}

export interface ModrinthVersionFile {
  url: string;
  filename: string;
  size: number;
  hashes: { sha1?: string; sha512?: string };
  primary?: boolean;
}

export interface ModrinthDependency {
  version_id: string | null;
  project_id: string | null;
  file_name: string | null;
  dependency_type: 'required' | 'optional' | 'incompatible' | 'embedded';
}

export interface ModrinthVersion {
  id: string;
  project_id: string;
  name: string;
  version_number: string;
  version_type: string;
  game_versions: string[];
  loaders: string[];
  date_published: string;
  downloads: number;
  files: ModrinthVersionFile[];
  dependencies: ModrinthDependency[];
}

export interface ModSearchParams {
  query: string;
  gameVersion?: string;
  loader?: string;
  category?: string;
  index?: 'relevance' | 'downloads' | 'follows' | 'newest' | 'updated';
  limit?: number;
  offset?: number;
}

export type ProjectType = 'mod' | 'modpack' | 'shader' | 'resourcepack';

export interface ProjectSearchParams {
  query: string;
  type?: ProjectType;
  gameVersion?: string;
  gameVersions?: string[];
  loader?: string;
  loaders?: string[];
  category?: string;
  categories?: string[];
  /** Each entry is an AND group of Modrinth facets; values inside one group are OR. */
  extraFacets?: string[][];
  index?: 'relevance' | 'downloads' | 'follows' | 'newest' | 'updated';
  limit?: number;
  offset?: number;
}

/**
 * One Modrinth search for every content type. Shaders and resource packs have
 * no loaders, so the loader facet is only sent when one is given.
 */
export async function searchProjects(
  params: ProjectSearchParams,
): Promise<ModrinthSearchResult> {
  const facets: string[][] = [[`project_type:${params.type ?? 'mod'}`]];
  if (params.gameVersion) facets.push([`versions:${params.gameVersion}`]);
  if (params.gameVersions?.length) {
    facets.push(params.gameVersions.map((version) => `versions:${version}`));
  }
  if (params.loader) facets.push([`categories:${params.loader}`]);
  if (params.loaders?.length) {
    facets.push(params.loaders.map((loader) => `categories:${loader}`));
  }
  if (params.category) facets.push([`categories:${params.category}`]);
  if (params.categories?.length) {
    facets.push(params.categories.map((category) => `categories:${category}`));
  }
  if (params.extraFacets?.length) {
    for (const group of params.extraFacets) {
      if (group.length) facets.push(group);
    }
  }

  const query = new URLSearchParams({
    query: params.query,
    limit: String(params.limit ?? 24),
    offset: String(params.offset ?? 0),
    index: params.index ?? 'relevance',
    facets: JSON.stringify(facets),
  });

  return getJson<ModrinthSearchResult>(`${MODRINTH}/search?${query.toString()}`, 60_000);
}

export async function searchMods(params: ModSearchParams): Promise<ModrinthSearchResult> {
  return searchProjects({
    query: params.query,
    type: 'mod',
    gameVersion: params.gameVersion,
    loader: params.loader,
    category: params.category,
    index: params.index,
    limit: params.limit,
    offset: params.offset,
  });
}

export async function loadProjects(ids: string[]): Promise<ModrinthProject[]> {
  if (!ids.length) return [];
  const query = new URLSearchParams({ ids: JSON.stringify(ids) });
  return getJson<ModrinthProject[]>(`${MODRINTH}/projects?${query.toString()}`, 5 * 60_000);
}

export async function loadProject(idOrSlug: string): Promise<ModrinthProject> {
  return getJson<ModrinthProject>(
    `${MODRINTH}/project/${encodeURIComponent(idOrSlug)}`,
    5 * 60_000,
  );
}

export async function loadProjectVersions(
  idOrSlug: string,
  gameVersion?: string,
  loader?: string,
): Promise<ModrinthVersion[]> {
  const query = new URLSearchParams();
  if (gameVersion) query.set('game_versions', JSON.stringify([gameVersion]));
  if (loader) query.set('loaders', JSON.stringify([loader]));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return getJson<ModrinthVersion[]>(
    `${MODRINTH}/project/${encodeURIComponent(idOrSlug)}/version${suffix}`,
    60_000,
  );
}

export const OPTIMIZATION_CATEGORIES = [
  'optimization',
  'rendering',
  'utility',
  'combat',
  'hud',
] as const;

export function pickPrimaryFile(version: ModrinthVersion): ModrinthVersionFile | null {
  if (!version.files.length) return null;
  return version.files.find((file) => file.primary) ?? version.files[0];
}
