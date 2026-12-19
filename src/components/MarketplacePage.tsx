import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  Boxes,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  LoaderCircle,
  PackageOpen,
  Search,
  Sun,
  TriangleAlert,
} from 'lucide-react';
import { Empty, Modal } from './ui';
import {
  loadProject,
  loadProjectVersions,
  pickPrimaryFile,
  searchProjects,
  type ModrinthHit,
  type ModrinthProject,
  type ModrinthVersion,
  type ProjectSearchParams,
} from '../lib/api';
import {
  isSupportedVersion,
  isValidContentFile,
  preferContentVersion,
  supportedOnly,
  SUPPORTED_VERSIONS,
  type ContentKind,
} from '../core/content';
import { LOADER_LABEL, planModInstall } from '../core/mods';
import {
  downloadedModpack,
  downloadedModpackId,
  type InstalledPackMod,
} from '../core/modpacks';
import { formatBytes } from '../lib/format';
import { useDebounced, useManifest, useResource } from '../lib/hooks';
import {
  installContent,
  installMod,
  installModpackPack,
  isDesktop,
  onProgress,
  openExternal,
  type JobProgress,
} from '../lib/bridge';
import { useApp } from '../state/app';
import { useLauncher } from '../state/launcher';
import {
  finishModpackJob,
  startModpackJob,
  useModpackStore,
  type ActiveModpackJob,
} from '../state/modpackJobs';
import type { LoaderId, ModEntry } from '../core/types';

export type MarketKind = 'mod' | 'modpack' | 'resourcepack' | 'shader';

interface FilterOption {
  value: string;
  label: string;
}

interface FilterGroup {
  key: string;
  title: string;
  facet: 'categories' | 'versions';
  options: FilterOption[];
}

const options = (entries: Array<[string, string]>): FilterOption[] =>
  entries.map(([value, label]) => ({ value, label }));

const MOD_CATEGORIES = options([
  ['optimization', 'Optimization'],
  ['library', 'Libraries'],
  ['utility', 'Utility'],
  ['adventure', 'Adventure'],
  ['decoration', 'Decoration'],
  ['equipment', 'Equipment'],
  ['food', 'Food'],
  ['game-mechanics', 'Game mechanics'],
  ['magic', 'Magic'],
  ['management', 'Management'],
  ['minigame', 'Minigames'],
  ['mobs', 'Mobs'],
  ['social', 'Social'],
  ['storage', 'Storage'],
  ['technology', 'Technology'],
  ['transportation', 'Transportation'],
  ['worldgen', 'World generation'],
  ['cursed', 'Cursed'],
  ['economy', 'Economy'],
]);

const MODPACK_CATEGORIES = options([
  ['adventure', 'Adventure'],
  ['challenging', 'Challenging'],
  ['combat', 'Combat'],
  ['kitchen-sink', 'Kitchen Sink'],
  ['lightweight', 'Lightweight'],
  ['magic', 'Magic'],
  ['multiplayer', 'Multiplayer'],
  ['optimization', 'Optimization'],
  ['quests', 'Quests'],
  ['technology', 'Technology'],
]);

const RESOURCE_CATEGORIES = options([
  ['combat', 'Combat'],
  ['cursed', 'Cursed'],
  ['decoration', 'Decoration'],
  ['modded', 'Modded'],
  ['realistic', 'Realistic'],
  ['simplistic', 'Simplistic'],
  ['themed', 'Themed'],
  ['tweaks', 'Tweaks'],
  ['utility', 'Utility'],
  ['vanilla-like', 'Vanilla-like'],
]);

const RESOURCE_FEATURES = options([
  ['audio', 'Audio'],
  ['blocks', 'Blocks'],
  ['core-shaders', 'Core Shaders'],
  ['entities', 'Entities'],
  ['environment', 'Environment'],
  ['equipment', 'Equipment'],
  ['fonts', 'Fonts'],
  ['gui', 'GUI'],
  ['items', 'Items'],
  ['locale', 'Locale'],
  ['models', 'Models'],
]);

const RESOLUTIONS = options([
  ['128x', '128x'],
  ['16x', '16x'],
  ['256x', '256x'],
  ['32x', '32x'],
  ['48x', '48x'],
  ['512x+', '512x+'],
  ['64x', '64x'],
  ['8x-', '8x-'],
]);

const SHADER_CATEGORIES = options([
  ['cartoon', 'Cartoon'],
  ['cursed', 'Cursed'],
  ['fantasy', 'Fantasy'],
  ['realistic', 'Realistic'],
  ['semi-realistic', 'Semi-realistic'],
  ['vanilla-like', 'Vanilla-like'],
]);

const SHADER_FEATURES = options([
  ['atmosphere', 'Atmospheres'],
  ['bloom', 'Bloom'],
  ['colored-lighting', 'Colored Lights'],
  ['foliage', 'Foliage'],
  ['path-tracing', 'Path Tracing'],
  ['pbr', 'PBR'],
  ['reflections', 'Reflections'],
  ['shadows', 'Shadows'],
]);

const SHADER_PERFORMANCE = options([
  ['high', 'High'],
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['potato', 'Potato'],
  ['screenshot', 'Screenshot'],
]);

const LOADER_OPTIONS = options([
  ['fabric', 'Fabric'],
  ['forge', 'Forge'],
  ['neoforge', 'NeoForge'],
  ['quilt', 'Quilt'],
]);

const TABS: Array<{ kind: MarketKind; label: string; to: string; icon: typeof Boxes }> = [
  { kind: 'mod', label: 'Mods', to: '/mods', icon: Boxes },
  { kind: 'shader', label: 'Shaders', to: '/shaders', icon: Sun },
  { kind: 'resourcepack', label: 'Textures', to: '/resource-packs', icon: ImageIcon },
  { kind: 'modpack', label: 'Modpacks', to: '/modpacks', icon: PackageOpen },
];

const TITLES: Record<MarketKind, { title: string; placeholder: string }> = {
  mod: { title: 'Mods', placeholder: 'Search for content' },
  modpack: { title: 'Modpacks', placeholder: 'Search for content' },
  resourcepack: { title: 'Textures', placeholder: 'Search for content' },
  shader: { title: 'Shaders', placeholder: 'Search for content' },
};

const SORTS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'downloads', label: 'Downloads' },
  { value: 'follows', label: 'Followers' },
  { value: 'newest', label: 'Newest' },
  { value: 'updated', label: 'Recently updated' },
] as const;

type SortIndex = (typeof SORTS)[number]['value'];

const FALLBACK_COLORS = [
  '#2c7a68',
  '#2c5f9e',
  '#7650a3',
  '#a53f3f',
  '#a36c2c',
  '#4358a8',
  '#62713c',
];

const compact = (value: number): string => {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  return String(value);
};

function shortDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'The request did not finish.';
}

function hexFrom(value: number | null | undefined, index: number): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `#${(value & 0xffffff).toString(16).padStart(6, '0')}`;
  }
  return FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

function mixHex(from: string, to: string, weight: number): string {
  const parse = (hex: string) => {
    const clean = hex.replace('#', '');
    const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const a = parse(from);
  const b = parse(to);
  const channel = (index: number) =>
    Math.round(a[index] * weight + b[index] * (1 - weight))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

function trendStyle(hit: ModrinthHit, index: number): CSSProperties {
  const base = hexFrom(hit.color, index);
  return {
    '--trend-a': mixHex(base, '#12141a', 0.58),
    '--trend-b': mixHex(base, '#090a0d', 0.2),
  } as CSSProperties;
}

function groupsFor(kind: MarketKind, versions: FilterOption[]): FilterGroup[] {
  const versionGroup: FilterGroup = {
    key: 'version',
    title: 'Game Version',
    facet: 'versions',
    options: versions,
  };
  const loaderGroup = (title: string): FilterGroup => ({
    key: 'loader',
    title,
    facet: 'categories',
    options: LOADER_OPTIONS,
  });
  const categoryGroup = (items: FilterOption[]): FilterGroup => ({
    key: 'category',
    title: 'Category',
    facet: 'categories',
    options: items,
  });

  if (kind === 'mod') {
    return [versionGroup, loaderGroup('Mod Loader'), categoryGroup(MOD_CATEGORIES)];
  }
  if (kind === 'modpack') {
    return [categoryGroup(MODPACK_CATEGORIES), versionGroup, loaderGroup('Loader')];
  }
  if (kind === 'resourcepack') {
    return [
      categoryGroup(RESOURCE_CATEGORIES),
      { key: 'feature', title: 'Features', facet: 'categories', options: RESOURCE_FEATURES },
      { key: 'resolution', title: 'Resolution', facet: 'categories', options: RESOLUTIONS },
    ];
  }
  return [
    categoryGroup(SHADER_CATEGORIES),
    { key: 'feature', title: 'Features', facet: 'categories', options: SHADER_FEATURES },
    {
      key: 'performance',
      title: 'Performance Impact',
      facet: 'categories',
      options: SHADER_PERFORMANCE,
    },
  ];
}

interface DisplayJob {
  title: string;
  stage: string;
  current: number;
  total: number;
  detail?: string;
  error?: string;
}

function toDisplayJob(job: JobProgress | null, packJob: ActiveModpackJob | null): DisplayJob | null {
  if (packJob) {
    return {
      title: `${packJob.andPlay ? 'Downloading & running' : 'Downloading'} ${packJob.projectTitle}`,
      stage: packJob.stage,
      current: packJob.current,
      total: packJob.total,
      detail: packJob.detail,
      error: packJob.error,
    };
  }
  if (job) {
    return {
      title: 'Installing content',
      stage: job.stage,
      current: job.current,
      total: job.total,
      detail: job.detail,
      error: job.error,
    };
  }
  return null;
}

function JobBar({ job }: { job: DisplayJob }) {
  const width =
    job.total > 0 ? Math.min(100, Math.max(4, (job.current / job.total) * 100)) : 12;
  return (
    <div className="mkt-job">
      <div className="mkt-job-head">
        {job.error ? <TriangleAlert size={13} /> : <LoaderCircle size={13} className="spin" />}
        <strong>{job.title}</strong>
      </div>
      <div className="mkt-meter">
        <span
          className={job.error ? 'bad' : undefined}
          style={{ width: `${job.error ? 100 : width}%` }}
        />
      </div>
      <p>
        {job.stage}
        {job.detail ? ` · ${job.detail}` : ''}
        {job.total > 1 ? ` (${job.current}/${job.total})` : ''}
      </p>
    </div>
  );
}

function ProjectIcon({
  hit,
  className,
}: {
  hit: Pick<ModrinthHit, 'icon_url' | 'title' | 'slug'>;
  className: string;
}) {
  if (hit.icon_url) {
    return <img className={className} src={hit.icon_url} alt="" loading="lazy" />;
  }
  return (
    <span className={`${className} mkt-icon-fallback`} aria-hidden="true">
      {hit.title.slice(0, 1).toUpperCase()}
    </span>
  );
}

interface DetailProps {
  hit: ModrinthHit | null;
  kind: MarketKind;
  gameVersion: string;
  loader: string;
  busy: boolean;
  busyKey: string | null;
  job: DisplayJob | null;
  onClose: () => void;
  onQuickInstall: (hit: ModrinthHit) => void;
  onInstallModBuild: (
    hit: ModrinthHit,
    project: ModrinthProject,
    version: ModrinthVersion,
  ) => void;
  onInstallModpack: (hit: ModrinthHit, version: ModrinthVersion, andPlay: boolean) => void;
  onInstallContent: (hit: ModrinthHit, version: ModrinthVersion, andPlay: boolean) => void;
}

function ProjectDetail({
  hit,
  kind,
  gameVersion,
  loader,
  busy,
  busyKey,
  job,
  onClose,
  onQuickInstall,
  onInstallModBuild,
  onInstallModpack,
  onInstallContent,
}: DetailProps) {
  const [project, setProject] = useState<ModrinthProject | null>(null);
  const [versions, setVersions] = useState<ModrinthVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hit) {
      setProject(null);
      setVersions(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setProject(null);
    setVersions(null);
    setError(null);

    const versionRequest =
      kind === 'mod'
        ? loadProjectVersions(
            hit.slug,
            gameVersion || undefined,
            loader === 'vanilla' ? undefined : loader,
          )
        : loadProjectVersions(hit.slug);

    Promise.all([loadProject(hit.slug), versionRequest]).then(
      ([detail, builds]) => {
        if (cancelled) return;
        setProject(detail);
        setVersions(builds);
      },
      (reason: unknown) => {
        if (cancelled) return;
        setError(errorText(reason));
      },
    );

    return () => {
      cancelled = true;
    };
  }, [hit, kind, gameVersion, loader]);

  const description = useMemo(() => {
    if (!project) return '';
    const source = project.body?.trim() ? project.body : project.description;
    return source
      .replace(/<[^>]+>/g, ' ')
      .replace(/[#*_`>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 560);
  }, [project]);

  const slugBusy = Boolean(hit && busyKey?.split(':')[1] === hit.slug);
  const quickDisabled =
    busy ||
    !hit ||
    (kind === 'mod' && loader === 'vanilla') ||
    (kind === 'modpack' && !isDesktop) ||
    ((kind === 'resourcepack' || kind === 'shader') && !isDesktop);

  const shownVersions = (versions ?? []).slice(0, kind === 'modpack' ? 12 : 10);

  return (
    <Modal
      open={hit !== null}
      onClose={onClose}
      title={hit?.title ?? 'Project'}
      description={
        hit
          ? `by ${hit.author || hit.slug} · ${compact(hit.downloads)} downloads · updated ${shortDate(
              hit.date_modified,
            )}`
          : undefined
      }
      wide
      footer={
        <>
          <button
            type="button"
            className="mkt-btn"
            onClick={() => hit && void openExternal(`https://modrinth.com/${kind === 'mod' ? 'mod' : kind}/${hit.slug}`)}
          >
            <ExternalLink size={13} /> Open on Modrinth
          </button>
          <button type="button" className="mkt-btn" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {error ? (
        <Empty icon={<TriangleAlert size={18} />} title="Project could not be read">
          {error}
        </Empty>
      ) : !project || !hit ? (
        <div className="stack" style={{ gap: 10 }}>
          <div className="skeleton" style={{ height: 16, width: '50%' }} />
          <div className="skeleton" style={{ height: 12 }} />
          <div className="skeleton" style={{ height: 12, width: '80%' }} />
        </div>
      ) : (
        <div className="stack">
          <div className="mkt-detail-top">
            <ProjectIcon hit={hit} className="mkt-detail-icon" />
            <div className="grow">
              <p className="mkt-detail-copy">{description || project.description}</p>
              <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
                {(project.categories ?? []).slice(0, 8).map((entry) => (
                  <span key={entry} className="mkt-chip">
                    {entry}
                  </span>
                ))}
                {project.license && typeof project.license === 'object' && project.license.name ? (
                  <span className="mkt-chip">{project.license.name}</span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="row wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className="mkt-btn green"
              disabled={quickDisabled}
              onClick={() => onQuickInstall(hit)}
              title={
                kind === 'mod' && loader === 'vanilla'
                  ? 'Switch to Fabric or NeoForge in Settings first'
                  : 'Install the newest matching build'
              }
            >
              {slugBusy ? (
                <LoaderCircle size={13} className="spin" />
              ) : (
                <Download size={13} />
              )}
              Install latest
            </button>
            {kind === 'mod' ? (
              <span className="mkt-note">
                Builds for {gameVersion || 'any version'}
                {loader !== 'vanilla' ? ` · ${LOADER_LABEL[loader as LoaderId]}` : ''}
              </span>
            ) : kind === 'resourcepack' || kind === 'shader' ? (
              <span className="mkt-note">Installed for {gameVersion || 'no version'}</span>
            ) : (
              <span className="mkt-note">The pack index sets its Minecraft version and loader</span>
            )}
          </div>

          {kind === 'shader' ? (
            <p className="mkt-note">
              Your instance needs Iris or OptiFine for shaders; FLERIX does not bundle either.
            </p>
          ) : null}

          {job ? <JobBar job={job} /> : null}

          <div>
            <div className="mkt-section-label">Published builds</div>
            {versions === null ? (
              <div className="skeleton" style={{ height: 60 }} />
            ) : shownVersions.length === 0 ? (
              <p className="mkt-note" style={{ marginTop: 8 }}>
                {kind === 'mod'
                  ? 'No matching build. Change the game version or loader in Settings, then try again.'
                  : 'This project has no published files yet.'}
              </p>
            ) : (
              <div className="mkt-version-list">
                {shownVersions.map((version) => {
                  const file = pickPrimaryFile(version);
                  const isModpackFile =
                    !file || file.filename.toLowerCase().endsWith('.mrpack');
                  const rowKey = `${hit.slug}:${version.id}`;
                  const rowBusy =
                    busyKey === `build:${rowKey}` ||
                    busyKey === `modpack:${rowKey}` ||
                    busyKey === `content:${rowKey}`;
                  const disabled =
                    busy ||
                    !file ||
                    (kind === 'mod' && loader === 'vanilla') ||
                    (kind === 'modpack' && !isModpackFile) ||
                    (kind === 'modpack' && !isDesktop) ||
                    ((kind === 'resourcepack' || kind === 'shader') && !isDesktop);
                  const disabledText =
                    kind === 'modpack' && !isDesktop
                      ? 'Requires the Windows host'
                      : kind === 'resourcepack' || kind === 'shader'
                        ? !isDesktop
                          ? 'Requires the Windows host'
                          : 'Install the build manually'
                        : 'Install';
                  return (
                    <div key={version.id} className="mkt-version-row">
                      <div className="mkt-version-main">
                        <strong>{version.version_number}</strong>
                        <span>
                          {version.game_versions.slice(0, 4).join(', ')}
                          {version.game_versions.length > 4
                            ? ` +${version.game_versions.length - 4}`
                            : ''}
                          {version.loaders.length ? ` · ${version.loaders.join(', ')}` : ''}
                          {` · ${compact(version.downloads)} dl`}
                          {file ? ` · ${formatBytes(file.size ?? null)}` : ''}
                        </span>
                      </div>
                      <div className="mkt-version-actions">
                        {kind === 'modpack' ? (
                          <>
                            <button
                              type="button"
                              className="mkt-btn"
                              disabled={disabled}
                              title={disabled ? disabledText : 'Install this modpack without launching'}
                              onClick={() => onInstallModpack(hit, version, false)}
                            >
                              {rowBusy ? (
                                <LoaderCircle size={12} className="spin" />
                              ) : (
                                <Download size={12} />
                              )}{' '}
                              Download
                            </button>
                            <button
                              type="button"
                              className="mkt-btn green"
                              disabled={disabled}
                              title={disabled ? disabledText : 'Install this modpack, then launch Minecraft'}
                              onClick={() => onInstallModpack(hit, version, true)}
                            >
                              {rowBusy ? (
                                <LoaderCircle size={12} className="spin" />
                              ) : (
                                <Download size={12} />
                              )}{' '}
                              Download &amp; run
                            </button>
                          </>
                        ) : kind === 'mod' ? (
                          <button
                            type="button"
                            className="mkt-btn green"
                            disabled={disabled}
                            title={disabled ? disabledText : 'Add this exact build'}
                            onClick={() => onInstallModBuild(hit, project, version)}
                          >
                            {rowBusy ? (
                              <LoaderCircle size={12} className="spin" />
                            ) : (
                              <Download size={12} />
                            )}{' '}
                            Add build
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="mkt-btn green"
                            disabled={disabled}
                            title={disabled ? disabledText : 'Install this build'}
                            onClick={() => onInstallContent(hit, version, false)}
                          >
                            {rowBusy ? (
                              <LoaderCircle size={12} className="spin" />
                            ) : (
                              <Download size={12} />
                            )}{' '}
                            Install
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <p className="mkt-note">
            {kind === 'mod'
              ? 'Install latest resolves required dependencies automatically. Add build installs exactly the file you pick.'
              : kind === 'modpack'
                ? 'Download installs only. Download & run starts Minecraft when the pack is ready.'
                : 'FLERIX writes the archive into the selected instance folder and verifies it against Modrinth.'}
          </p>
        </div>
      )}
    </Modal>
  );
}

export function MarketplacePage({ kind }: { kind: MarketKind }) {
  const { state, settings, addMod, saveModpack, setInstalled, notify, updateSettings } = useApp();
  const launcher = useLauncher();
  const manifest = useManifest();
  const { active: packJob } = useModpackStore();

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query, 420);
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [sort, setSort] = useState<SortIndex>('relevance');
  const [pageSize, setPageSize] = useState(20);
  const [page, setPage] = useState(0);
  const [detailed, setDetailed] = useState<ModrinthHit | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [job, setJob] = useState<JobProgress | null>(null);
  const activeJob = useRef<string | null>(null);
  const trendRef = useRef<HTMLDivElement>(null);
  const [trendPage, setTrendPage] = useState(0);
  const [trendPages, setTrendPages] = useState(1);

  const loaderLabel = LOADER_LABEL[settings.selectedLoader];
  const gameVersion = settings.selectedVersionId;
  const contentKind: ContentKind | null =
    kind === 'resourcepack' || kind === 'shader' ? kind : null;

  useEffect(() => {
    const off = onProgress((update) => {
      if (activeJob.current && update.jobId === activeJob.current) setJob(update);
    });
    return off;
  }, []);

  const versionOptions = useMemo<FilterOption[]>(() => {
    const releases = (manifest.data?.versions ?? [])
      .filter((entry) => entry.type === 'release')
      .slice(0, 10)
      .map((entry) => ({ value: entry.id, label: entry.id }));
    let list: FilterOption[] = releases.length
      ? releases
      : [...SUPPORTED_VERSIONS].reverse().map((value) => ({ value, label: value }));
    if (gameVersion && !list.some((entry) => entry.value === gameVersion)) {
      list = [{ value: gameVersion, label: gameVersion }, ...list];
    }
    return list;
  }, [manifest.data, gameVersion]);

  const groups = useMemo(() => groupsFor(kind, versionOptions), [kind, versionOptions]);
  const filtersKey = JSON.stringify(filters);
  const resetKey = `${kind}|${debouncedQuery}|${sort}|${pageSize}|${filtersKey}`;

  useEffect(() => {
    setPage(0);
  }, [resetKey]);

  const installedSlugs = useMemo(
    () => new Set(state.mods.map((mod) => mod.slug)),
    [state.mods],
  );

  const buildParams = (
    index: SortIndex,
    limit: number,
    offset: number,
  ): ProjectSearchParams => {
    const extraFacets: string[][] = [];
    for (const group of groups) {
      const chosen = filters[group.key] ?? [];
      if (!chosen.length || group.key === 'category' || group.key === 'loader') continue;
      extraFacets.push(chosen.map((value) => `${group.facet}:${value}`));
    }
    return {
      query: debouncedQuery,
      type: kind,
      index,
      limit,
      offset,
      categories: filters.category ?? [],
      loaders: filters.loader ?? [],
      extraFacets,
    };
  };

  const results = useResource(
    () => searchProjects(buildParams(sort, pageSize, page * pageSize)),
    [resetKey, page],
  );

  const trending = useResource(
    () => searchProjects(buildParams('downloads', 7, 0)),
    [resetKey],
  );

  const activeCount = Object.values(filters).reduce((total, list) => total + list.length, 0);
  const busy = busyKey !== null || Boolean(packJob) || Boolean(job);
  const displayJob = toDisplayJob(job, packJob);
  const totalHits = results.data?.total_hits ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalHits / pageSize));
  const hits = results.data?.hits ?? [];
  const trendHits = trending.data?.hits ?? [];

  useEffect(() => {
    const el = trendRef.current;
    if (!el) return;
    const update = () => {
      setTrendPages(Math.max(1, Math.ceil(el.scrollWidth / Math.max(1, el.clientWidth))));
      setTrendPage(
        Math.min(
          Math.max(0, Math.ceil(el.scrollWidth / Math.max(1, el.clientWidth)) - 1),
          Math.round(el.scrollLeft / Math.max(1, el.clientWidth)),
        ),
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [trendHits.length]);

  const scrollTrend = (direction: number) => {
    const el = trendRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: 'smooth' });
  };

  const goTrendPage = (index: number) => {
    const el = trendRef.current;
    if (!el) return;
    el.scrollTo({ left: index * el.clientWidth, behavior: 'smooth' });
  };

  const toggleFilter = (key: string, value: string) => {
    setFilters((current) => {
      const list = current[key] ?? [];
      return {
        ...current,
        [key]: list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value],
      };
    });
  };

  const isHitBusy = (hit: ModrinthHit) =>
    busyKey?.split(':')[1] === hit.slug ||
    (kind === 'modpack' && packJob?.projectId === hit.project_id);

  const isInstalled = (hit: ModrinthHit) => kind === 'mod' && installedSlugs.has(hit.slug);

  const installModPlan = async (hit: ModrinthHit) => {
    if (busy) return;
    if (settings.selectedLoader === 'vanilla') {
      notify('warn', 'No mod loader selected', 'Switch to Fabric or NeoForge in Settings first.');
      return;
    }
    const key = `plan:${hit.slug}`;
    setBusyKey(key);
    try {
      const plan = await planModInstall(
        hit.slug,
        gameVersion || '1.21.8',
        settings.selectedLoader,
      );

      const installed: ModEntry[] = [];
      for (const step of plan.steps) {
        const result = await installMod({
          url: step.url,
          fileName: step.fileName,
          sha1: step.sha1,
          projectSlug: step.slug,
        });
        if (!result.ok) {
          notify('bad', `${step.title} could not be added`, result.error);
          return;
        }
        const entry: ModEntry = {
          projectId: step.projectId,
          slug: step.slug,
          title: step.title,
          description: step.description,
          author: '',
          iconUrl: step.iconUrl,
          categories: step.categories,
          downloads: step.downloads,
          versionId: step.versionId,
          versionNumber: step.versionNumber,
          fileName: step.fileName,
          url: step.url,
          sha1: step.sha1,
          sizeBytes: step.sizeBytes,
          enabled: true,
          loaders: step.loaders,
          gameVersions: step.gameVersions,
          installedAt: new Date().toISOString(),
        };
        addMod(entry);
        installed.push(entry);
      }

      notify(
        'ok',
        `${plan.rootTitle} added`,
        `${
          installed.length === 1 ? 'Single file' : `${installed.length} files including dependencies`
        } · ${
          isDesktop ? 'written to the instance mods folder' : 'downloaded through the browser'
        }`,
      );
      for (const warning of plan.warnings.slice(0, 2)) {
        notify('warn', 'Dependency note', warning);
      }
    } catch (error) {
      notify('bad', 'Could not add this mod', errorText(error));
    } finally {
      setBusyKey(null);
    }
  };

  const installModBuild = async (
    hit: ModrinthHit,
    project: ModrinthProject,
    version: ModrinthVersion,
  ) => {
    if (busy) return;
    const file = version.files.find((entry) => entry.primary) ?? version.files[0];
    if (!file) {
      notify('bad', 'No file for this build', 'This version has no downloadable file.');
      return;
    }
    setBusyKey(`build:${hit.slug}:${version.id}`);
    try {
      const result = await installMod({
        url: file.url,
        fileName: file.filename,
        sha1: file.hashes?.sha1 ?? null,
        projectSlug: project.slug,
      });
      if (!result.ok) {
        notify('bad', 'Download failed', result.error);
        return;
      }
      addMod({
        projectId: project.id,
        slug: project.slug,
        title: project.title,
        description: project.description,
        author: '',
        iconUrl: project.icon_url,
        categories: project.categories,
        downloads: project.downloads,
        versionId: version.id,
        versionNumber: version.version_number,
        fileName: file.filename,
        url: file.url,
        sha1: file.hashes?.sha1 ?? null,
        sizeBytes: file.size ?? null,
        enabled: true,
        loaders: version.loaders,
        gameVersions: version.game_versions,
        installedAt: new Date().toISOString(),
      });
      notify('ok', `${project.title} ${version.version_number} added`, file.filename);
    } catch (error) {
      notify('bad', 'Could not add this mod', errorText(error));
    } finally {
      setBusyKey(null);
    }
  };

  const runModpackInstall = async (
    hit: ModrinthHit,
    version: ModrinthVersion,
    andPlay: boolean,
  ) => {
    const file = pickPrimaryFile(version);
    if (!file) {
      notify('bad', 'No downloadable file', 'This modpack version ships no primary file.');
      return;
    }
    if (!file.filename.toLowerCase().endsWith('.mrpack')) {
      notify('bad', 'Unsupported archive', `${file.filename} is not a Modrinth .mrpack file.`);
      return;
    }
    if (!isDesktop) {
      notify(
        'warn',
        'The Windows host is required',
        'Applying a .mrpack writes mods into an instance folder and installs the matching loader, which the browser panel cannot do.',
      );
      return;
    }

    const jobId = `modpack_${Date.now()}`;
    startModpackJob({
      jobId,
      projectId: hit.project_id,
      projectTitle: hit.title,
      versionNumber: version.version_number,
      andPlay,
    });

    let result: Awaited<ReturnType<typeof installModpackPack>> | null = null;
    try {
      result = await installModpackPack({
        jobId,
        url: file.url,
        gameDir:
          settings.gameDirMode === 'custom' && settings.customGameDir
            ? settings.customGameDir
            : null,
        meta: {
          projectId: hit.project_id,
          slug: hit.slug,
          name: hit.title,
          description: hit.description ?? '',
          versionNumber: version.version_number,
          iconUrl: hit.icon_url ?? null,
        },
      });
    } finally {
      finishModpackJob();
    }

    if (!result) return;
    if (!result.ok) {
      notify('bad', `${hit.title} was not installed`, result.error);
      return;
    }

    let report: {
      name?: string;
      minecraftVersion?: string;
      loader?: LoaderId;
      files?: number;
      overrides?: number;
      mods?: InstalledPackMod[];
    } | null = null;
    try {
      report = result.detail ? JSON.parse(result.detail) : null;
    } catch {
      report = null;
    }

    if (report?.minecraftVersion && report.loader) {
      updateSettings({
        selectedVersionId: report.minecraftVersion,
        selectedLoader: report.loader,
      });
      const packId = downloadedModpackId(hit.project_id);
      saveModpack(
        downloadedModpack(
          {
            projectId: hit.project_id,
            slug: hit.slug,
            name: report.name ?? hit.title,
            description: hit.description ?? '',
            gameVersion: report.minecraftVersion,
            loader: report.loader,
            ramMb: settings.ramMb,
            versionNumber: version.version_number,
            iconUrl: hit.icon_url ?? null,
            mods: report.mods ?? [],
          },
          state.modpacks.find((entry) => entry.id === packId),
        ),
      );
      setInstalled(report.minecraftVersion, report.loader, null);
    }

    notify(
      'ok',
      `${hit.title} installed`,
      report?.minecraftVersion
        ? `${report.minecraftVersion} · ${report.loader} · ${report.files ?? 0} files · ${
            report.overrides ?? 0
          } overrides · saved to Modpacks`
        : (result.detail ?? 'The instance is ready.'),
    );

    if (andPlay && report?.minecraftVersion && report.loader) {
      await launcher.launch({
        versionId: report.minecraftVersion,
        loader: report.loader,
      });
    }
  };

  const installModpackVersion = async (
    hit: ModrinthHit,
    version: ModrinthVersion,
    andPlay: boolean,
  ) => {
    if (busy) return;
    setBusyKey(`modpack:${hit.slug}:${version.id}`);
    try {
      await runModpackInstall(hit, version, andPlay);
    } catch (error) {
      notify('bad', `${hit.title} was not installed`, errorText(error));
    } finally {
      setBusyKey(null);
    }
  };

  const installModpackQuick = async (hit: ModrinthHit) => {
    if (busy) return;
    setBusyKey(`modpack:${hit.slug}`);
    try {
      const versions = await loadProjectVersions(hit.slug);
      const usable = versions
        .filter((version) => {
          const file = pickPrimaryFile(version);
          return Boolean(file && file.filename.toLowerCase().endsWith('.mrpack'));
        })
        .sort(
          (a, b) => new Date(b.date_published).getTime() - new Date(a.date_published).getTime(),
        );
      if (!usable.length) {
        notify('bad', 'No downloadable file', 'This modpack has no .mrpack file.');
        return;
      }
      await runModpackInstall(hit, usable[0], false);
    } catch (error) {
      notify('bad', `${hit.title} was not installed`, errorText(error));
    } finally {
      setBusyKey(null);
    }
  };

  const runContentInstall = async (
    hit: ModrinthHit,
    version: ModrinthVersion,
    andPlay: boolean,
  ) => {
    if (!contentKind) return;
    const meta = contentKind === 'shader'
      ? { title: 'Shader packs', folder: 'shaderpacks' }
      : { title: 'Resource packs', folder: 'resourcepacks' };
    const file = pickPrimaryFile(version);
    if (!file) {
      notify('bad', 'No downloadable file', 'This build has no primary file.');
      return;
    }
    if (!isValidContentFile(contentKind, file.filename)) {
      notify(
        'bad',
        'That file is not supported',
        `${file.filename} is not a .zip archive.`,
      );
      return;
    }
    if (!isDesktop) {
      notify(
        'warn',
        'The Windows host is required',
        `${meta.title} are installed into the instance folder on disk, which this browser panel cannot write to.`,
      );
      return;
    }
    if (!isSupportedVersion(gameVersion)) {
      notify(
        'warn',
        'Select a supported release',
        'Open Versions and pick 1.16.5, 1.20.1, 1.20.4, 1.21.1 or 1.21.4 first.',
      );
      return;
    }

    const jobId = `content_${Date.now()}`;
    activeJob.current = jobId;
    setJob({
      jobId,
      stage: `Preparing ${file.filename}`,
      current: 0,
      total: 1,
      done: false,
    });

    let result: Awaited<ReturnType<typeof installContent>> | null = null;
    try {
      result = await installContent({
        jobId,
        kind: contentKind,
        fileName: file.filename,
        url: file.url,
        sha1: file.hashes?.sha1 ?? null,
        versionId: gameVersion,
        loader: settings.selectedLoader,
        gameDir:
          settings.gameDirMode === 'custom' && settings.customGameDir
            ? settings.customGameDir
            : null,
      });
    } finally {
      activeJob.current = null;
      setJob(null);
    }

    if (!result) return;
    if (!result.ok) {
      notify('bad', `${hit.title} was not installed`, result.error);
      return;
    }

    notify(
      'ok',
      `${hit.title} installed`,
      `${meta.folder} · ${gameVersion} · ${loaderLabel}`,
    );

    if (andPlay) await launcher.launch();
  };

  const installContentVersion = async (
    hit: ModrinthHit,
    version: ModrinthVersion,
    andPlay: boolean,
  ) => {
    if (busy) return;
    setBusyKey(`content:${hit.slug}:${version.id}`);
    try {
      await runContentInstall(hit, version, andPlay);
    } catch (error) {
      notify('bad', `${hit.title} was not installed`, errorText(error));
    } finally {
      setBusyKey(null);
    }
  };

  const installContentQuick = async (hit: ModrinthHit) => {
    if (busy) return;
    setBusyKey(`content:${hit.slug}`);
    try {
      const versions = await loadProjectVersions(hit.slug);
      const supported = supportedOnly(versions);
      const version = preferContentVersion(
        supported.length ? supported : versions,
        gameVersion,
      );
      if (!version) {
        notify('warn', 'No build available', 'This project has no published files.');
        return;
      }
      await runContentInstall(hit, version, false);
    } catch (error) {
      notify('bad', `${hit.title} was not installed`, errorText(error));
    } finally {
      setBusyKey(null);
    }
  };

  const quickInstall = async (hit: ModrinthHit) => {
    if (busy) return;
    if (kind === 'mod') {
      await installModPlan(hit);
    } else if (kind === 'modpack') {
      await installModpackQuick(hit);
    } else {
      await installContentQuick(hit);
    }
  };

  const title = TITLES[kind];
  const meta = kind === 'resourcepack' || kind === 'shader'
    ? kind === 'shader'
      ? { note: 'Requires Iris or OptiFine in the instance; FLERIX does not bundle either.' }
      : { note: 'Installed packs appear in Minecraft under Options → Resource Packs.' }
    : null;

  return (
    <div className="mkt">
      <Link to="/" className="mkt-back">
        <ChevronLeft size={15} /> Back to Home
      </Link>

      <div className="mkt-head">
        <div>
          <h1 className="mkt-title">Browse {title.title}</h1>
          {kind === 'mod' && settings.selectedLoader === 'vanilla' ? (
            <p className="mkt-warn">
              Vanilla has no mod loader. Switch to Fabric or NeoForge in Settings to install mods.
            </p>
          ) : null}
        </div>
        <div className="mkt-head-right">
          <div className="mkt-build-chip" title={`Current build: ${gameVersion || 'no version'} · ${loaderLabel}`}>
            <span>{gameVersion || 'No version'} · {loaderLabel}</span>
          </div>
          <div className="mkt-search">
            <Search size={15} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={title.placeholder}
              aria-label={title.placeholder}
              spellCheck={false}
            />
          </div>
        </div>
      </div>

      <div className="mkt-toprow">
        <nav className="mkt-tabs" aria-label="Browse tabs">
          {TABS.map((tab) => {
            const active = tab.kind === kind;
            const Icon = tab.icon;
            return (
              <Link
                key={tab.kind}
                to={tab.to}
                className={`mkt-tab${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={14} aria-hidden="true" />
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mkt-layout">
        <aside className="mkt-filters" aria-label="Filters">
          <div className="mkt-filters-head">
            <span>Filters</span>
            {activeCount > 0 ? (
              <button type="button" className="mkt-clear" onClick={() => setFilters({})}>
                Clear ({activeCount})
              </button>
            ) : null}
          </div>
          {groups.map((group) => (
            <div key={group.key} className="mkt-filter-group">
              <div className="mkt-filter-title">{group.title}</div>
              <div className="mkt-filter-list">
                {group.options.map((option) => {
                  const checked = (filters[group.key] ?? []).includes(option.value);
                  return (
                    <label key={option.value} className="mkt-check-row">
                      <input
                        type="checkbox"
                        className="mkt-check"
                        checked={checked}
                        onChange={() => toggleFilter(group.key, option.value)}
                      />
                      <span>{option.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        <section className="mkt-main" aria-label={`${title.title} catalogue`}>
          <div className="mkt-controls">
            <select
              className="mkt-select"
              value={sort}
              onChange={(event) => setSort(event.target.value as SortIndex)}
              aria-label="Sort results"
            >
              {SORTS.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {entry.label}
                </option>
              ))}
            </select>
            <select
              className="mkt-select mkt-select-limit"
              value={pageSize}
              onChange={(event) => setPageSize(Number(event.target.value))}
              aria-label="Results per page"
            >
              {[10, 20, 30].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <span className="mkt-count">
              {results.data
                ? `${totalHits.toLocaleString('en-US')} results`
                : results.loading
                  ? 'Loading results…'
                  : 'No results'}
            </span>
            <span className="grow" />
            <div className="mkt-pager">
              <button
                type="button"
                className="mkt-page-btn"
                aria-label="Previous page"
                disabled={page === 0 || results.loading}
                onClick={() => setPage((value) => Math.max(0, value - 1))}
              >
                <ChevronLeft size={15} />
              </button>
              <span className="mkt-page-count">
                {page + 1} / {totalPages.toLocaleString('en-US')}
              </span>
              <button
                type="button"
                className="mkt-page-btn"
                aria-label="Next page"
                disabled={page + 1 >= totalPages || results.loading}
                onClick={() => setPage((value) => value + 1)}
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          {displayJob ? <JobBar job={displayJob} /> : null}

          <div className="mkt-trend">
            <div className="mkt-trend-head">
              <strong>Trending</strong>
              <button
                type="button"
                className="mkt-trend-btn"
                aria-label="Previous trending projects"
                disabled={trendPage === 0}
                onClick={() => scrollTrend(-1)}
              >
                <ChevronLeft size={13} />
              </button>
              <button
                type="button"
                className="mkt-trend-btn"
                aria-label="Next trending projects"
                disabled={trendPage + 1 >= trendPages}
                onClick={() => scrollTrend(1)}
              >
                <ChevronRight size={13} />
              </button>
              <div className="mkt-trend-dots" aria-hidden="true">
                {Array.from({ length: trendPages }).map((_, index) => (
                  <button
                    key={index}
                    type="button"
                    tabIndex={-1}
                    className={`mkt-trend-dot${index === trendPage ? ' on' : ''}`}
                    onClick={() => goTrendPage(index)}
                  />
                ))}
              </div>
            </div>
            {trending.loading && !trending.data ? (
              <div className="mkt-trend-row">
                {[0, 1, 2, 3, 4, 5, 6].map((index) => (
                  <div key={index} className="mkt-trend-card mkt-trend-skeleton skeleton" />
                ))}
              </div>
            ) : trendHits.length === 0 ? (
              <div className="mkt-trend-empty">No trending projects for these filters.</div>
            ) : (
              <div
                className="mkt-trend-row"
                ref={trendRef}
                onScroll={() => {
                  const el = trendRef.current;
                  if (!el) return;
                  setTrendPage(
                    Math.min(
                      trendPages - 1,
                      Math.round(el.scrollLeft / Math.max(1, el.clientWidth)),
                    ),
                  );
                }}
              >
                {trendHits.map((hit, index) => {
                  const installed = isInstalled(hit);
                  const installing = isHitBusy(hit);
                  return (
                    <div
                      key={hit.project_id}
                      className="mkt-trend-card"
                      style={trendStyle(hit, index)}
                      role="button"
                      tabIndex={0}
                      onClick={() => setDetailed(hit)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setDetailed(hit);
                        }
                      }}
                    >
                      <span className="mkt-rank">#{index + 1}</span>
                      <div className="mkt-trend-art">
                        <ProjectIcon hit={hit} className="mkt-trend-icon" />
                      </div>
                      <div className="mkt-trend-copy">
                        <strong>{hit.title}</strong>
                        <span>
                          <Download size={10} aria-hidden="true" />
                          {compact(hit.downloads)} downloads
                        </span>
                      </div>
                      {installed ? (
                        <span className="mkt-installed mkt-installed-sm">
                          <Check size={11} /> Installed
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="mkt-install"
                          disabled={
                            busy ||
                            (kind === 'mod' && settings.selectedLoader === 'vanilla') ||
                            (!isDesktop && kind !== 'mod')
                          }
                          title={
                            !isDesktop && kind !== 'mod'
                              ? 'Requires the Windows host'
                              : kind === 'mod' && settings.selectedLoader === 'vanilla'
                                ? 'Switch to Fabric or NeoForge in Settings first'
                                : 'Install this project'
                          }
                          onClick={(event) => {
                            event.stopPropagation();
                            void quickInstall(hit);
                          }}
                        >
                          {installing ? (
                            <LoaderCircle size={11} className="spin" />
                          ) : (
                            <Download size={11} />
                          )}
                          Install
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {meta ? <p className="mkt-note mkt-meta-note">{meta.note}</p> : null}

          <div className="mkt-results">
            {results.error ? (
              <Empty
                icon={<TriangleAlert size={18} />}
                title="Modrinth could not be reached"
                action={
                  <button type="button" className="mkt-btn" onClick={() => results.reload()}>
                    Retry
                  </button>
                }
              >
                {results.error}
              </Empty>
            ) : results.loading && !results.data ? (
              <div className="mkt-rows">
                {[0, 1, 2, 3, 4].map((index) => (
                  <div key={index} className="mkt-row mkt-row-skeleton skeleton" />
                ))}
              </div>
            ) : hits.length === 0 ? (
              <Empty icon={<Search size={18} />} title="Nothing matched">
                Try a broader search, or clear some filters on the left.
              </Empty>
            ) : (
              <div className="mkt-rows" style={{ opacity: results.loading ? 0.65 : 1 }}>
                {hits.map((hit) => {
                  const installed = isInstalled(hit);
                  const installing = isHitBusy(hit);
                  return (
                    <article
                      key={hit.project_id}
                      className="mkt-row"
                      role="button"
                      tabIndex={0}
                      onClick={() => setDetailed(hit)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setDetailed(hit);
                        }
                      }}
                    >
                      <ProjectIcon hit={hit} className="mkt-row-icon" />
                      <div className="mkt-row-main">
                        <div className="mkt-row-title">
                          <strong>{hit.title}</strong>
                          <span>by {hit.author || hit.slug}</span>
                        </div>
                        <p>{hit.description}</p>
                      </div>
                      <div className="mkt-row-side">
                        <div className="mkt-row-meta">
                          <span>
                            <Download size={11} aria-hidden="true" />
                            {compact(hit.downloads)}
                          </span>
                          <span>
                            <Heart size={11} aria-hidden="true" />
                            {compact(hit.follows ?? 0)}
                          </span>
                          <span>
                            <Clock size={11} aria-hidden="true" />
                            {shortDate(hit.date_modified)}
                          </span>
                        </div>
                        {installed ? (
                          <span className="mkt-installed">
                            <Check size={12} /> Installed
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="mkt-install mkt-install-lg"
                            disabled={
                              busy ||
                              (kind === 'mod' && settings.selectedLoader === 'vanilla') ||
                              (!isDesktop && kind !== 'mod')
                            }
                            title={
                              !isDesktop && kind !== 'mod'
                                ? 'Requires the Windows host'
                                : kind === 'mod' && settings.selectedLoader === 'vanilla'
                                  ? 'Switch to Fabric or NeoForge in Settings first'
                                  : 'Install this project'
                            }
                            onClick={(event) => {
                              event.stopPropagation();
                              void quickInstall(hit);
                            }}
                          >
                            {installing ? (
                              <LoaderCircle size={12} className="spin" />
                            ) : (
                              <Download size={12} />
                            )}
                            {installing ? 'Installing' : 'Install'}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {totalPages > 1 ? (
            <div className="mkt-bottom-pager">
              <button
                type="button"
                className="mkt-btn"
                disabled={page === 0 || results.loading}
                onClick={() => setPage((value) => Math.max(0, value - 1))}
              >
                <ChevronLeft size={13} /> Prev
              </button>
              <span>
                Page {page + 1} of {totalPages.toLocaleString('en-US')}
              </span>
              <button
                type="button"
                className="mkt-btn"
                disabled={page + 1 >= totalPages || results.loading}
                onClick={() => setPage((value) => value + 1)}
              >
                Next <ChevronRight size={13} />
              </button>
            </div>
          ) : null}
        </section>
      </div>

      <ProjectDetail
        hit={detailed}
        kind={kind}
        gameVersion={gameVersion}
        loader={settings.selectedLoader}
        busy={busy}
        busyKey={busyKey}
        job={displayJob}
        onClose={() => setDetailed(null)}
        onQuickInstall={(hit) => void quickInstall(hit)}
        onInstallModBuild={(hit, project, version) => void installModBuild(hit, project, version)}
        onInstallModpack={(hit, version, andPlay) =>
          void installModpackVersion(hit, version, andPlay)
        }
        onInstallContent={(hit, version, andPlay) =>
          void installContentVersion(hit, version, andPlay)
        }
      />
    </div>
  );
}

