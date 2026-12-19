import { useState } from 'react';
import {
  ArrowLeft,
  Download,
  LoaderCircle,
  Play,
  Search,
  TriangleAlert,
} from 'lucide-react';
import { Badge, Card, CardHead, Empty } from './ui';
import {
  loadProjectVersions,
  pickPrimaryFile,
  searchProjects,
  type ModrinthHit,
  type ModrinthVersion,
} from '../lib/api';
import { installModpackPack, isDesktop } from '../lib/bridge';
import { useResource } from '../lib/hooks';
import { useApp } from '../state/app';
import { useLauncher } from '../state/launcher';
import {
  finishModpackJob,
  selectModpack,
  startModpackJob,
  useModpackStore,
} from '../state/modpackJobs';
import type { LoaderId } from '../core/types';

const compact = (value: number): string => {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  return String(value);
};

interface PackReport {
  name?: string;
  minecraftVersion?: string;
  loader?: LoaderId;
  files?: number;
  overrides?: number;
}

export function ModpackBrowser() {
  const { settings, updateSettings, notify } = useApp();
  const launcher = useLauncher();
  const [query, setQuery] = useState('');
  // The selected pack and the active download live in a module store so
  // navigating to another page and back keeps both.
  const { selected: target, active: job } = useModpackStore();
  const busy = Boolean(job);

  const results = useResource(
    () => searchProjects({ query, type: 'modpack', limit: 12, index: 'downloads' }),
    [query],
  );

  const versions = useResource(
    () =>
      target
        ? loadProjectVersions(target.slug)
        : Promise.resolve<ModrinthVersion[]>([]),
    [target?.slug],
  );

  const install = async (
    project: ModrinthHit,
    version: ModrinthVersion,
    andPlay: boolean,
  ) => {
    if (job) return;
    const file = pickPrimaryFile(version);
    if (!file) {
      notify('bad', 'No downloadable file', 'This modpack version ships no primary file.');
      return;
    }
    if (!file.filename.toLowerCase().endsWith('.mrpack')) {
      notify(
        'bad',
        'Unsupported archive',
        `${file.filename} is not a Modrinth .mrpack file.`,
      );
      return;
    }
    if (!isDesktop) {
      notify(
        'warn',
        'The Windows host is required',
        'Applying a .mrpack downloads its mods into an instance folder and installs the matching loader, which the browser panel cannot do.',
      );
      return;
    }

    const jobId = `modpack_${Date.now()}`;
    startModpackJob({
      jobId,
      projectId: project.project_id,
      projectTitle: project.title,
      versionNumber: version.version_number,
      andPlay,
    });

    const result = await installModpackPack({
      jobId,
      url: file.url,
      gameDir:
        settings.gameDirMode === 'custom' && settings.customGameDir
          ? settings.customGameDir
          : null,
    });
    finishModpackJob();

    if (!result.ok) {
      notify('bad', `${project.title} was not installed`, result.error);
      return;
    }

    let report: PackReport | null = null;
    try {
      report = result.detail ? (JSON.parse(result.detail) as PackReport) : null;
    } catch {
      report = null;
    }

    if (report?.minecraftVersion && report.loader) {
      updateSettings({
        selectedVersionId: report.minecraftVersion,
        selectedLoader: report.loader,
      });
    }

    notify(
      'ok',
      `${project.title} installed`,
      report?.minecraftVersion
        ? `${report.minecraftVersion} · ${report.loader} · ${report.files ?? 0} files · ${report.overrides ?? 0} overrides`
        : (result.detail ?? 'The instance is ready.'),
    );

    if (andPlay && report?.minecraftVersion && report.loader) {
      await launcher.launch({
        versionId: report.minecraftVersion,
        loader: report.loader,
      });
    }
  };

  return (
    <Card style={{ marginBottom: 18 }}>
      <CardHead
        title="Modrinth modpacks"
        sub="Every Minecraft version a pack supports: the pack index decides the version and loader, then the same engine installs both."
        right={
          <Badge tone={isDesktop ? 'violet' : 'warn'}>
            {isDesktop ? 'Windows host' : 'Host required'}
          </Badge>
        }
      />
      <div className="card-body">
        <div className="search">
          <Search size={14} />
          <input
            className="input"
            placeholder="Search modpacks on Modrinth"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search modpacks"
          />
        </div>

        {job ? (
          <div
            style={{
              marginTop: 12,
              padding: '10px 12px',
              border: '1px solid var(--line)',
              borderRadius: 10,
            }}
          >
            <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
              <LoaderCircle size={13} className="spin" />
              <strong className="small">
                {job.andPlay ? 'Downloading & running' : 'Downloading'} {job.projectTitle}
              </strong>
              <span className="tiny dim mono">{job.versionNumber}</span>
            </div>
            <div className="meter" style={{ marginTop: 8 }}>
              <div
                className={`meter-fill${job.error ? ' bad' : ''}`}
                style={{
                  width: `${
                    job.total > 0
                      ? Math.min(100, Math.max(4, (job.current / job.total) * 100))
                      : 12
                  }%`,
                }}
              />
            </div>
            <p className="tiny dim" style={{ marginTop: 5 }}>
              {job.stage}
              {job.detail ? ` · ${job.detail}` : ''}
              {job.total > 1 ? ` (${job.current}/${job.total})` : ''}
            </p>
            <p className="tiny" style={{ color: 'var(--faint)', marginTop: 4 }}>
              The download keeps running when you open another page. Come back here to see it.
            </p>
          </div>
        ) : null}

        {target ? (
          <div style={{ marginTop: 12 }}>
            <div className="row wrap" style={{ gap: 8, marginBottom: 8 }}>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => selectModpack(null)}
              >
                <ArrowLeft size={13} /> All packs
              </button>
              {target.icon_url ? (
                <img
                  src={target.icon_url}
                  alt=""
                  className="result-icon"
                  loading="lazy"
                />
              ) : (
                <span className="result-icon result-mono" aria-hidden="true">
                  {target.title.slice(0, 1)}
                </span>
              )}
              <strong className="small">{target.title}</strong>
              <span className="tiny dim">
                {versions.data ? `${versions.data.length} published versions` : 'Reading versions'}
              </span>
            </div>

            {versions.error ? (
              <p className="tiny" style={{ color: 'var(--bad)' }}>
                {versions.error}
              </p>
            ) : versions.loading ? (
              <div className="row" style={{ gap: 8, color: 'var(--dim)' }}>
                <LoaderCircle size={13} className="spin" />
                <span className="tiny">Reading the version list…</span>
              </div>
            ) : (versions.data?.length ?? 0) === 0 ? (
              <Empty icon={<TriangleAlert size={18} />} title="No published files">
                This project has no uploaded modpack versions yet.
              </Empty>
            ) : (
              <div className="list">
                {(versions.data ?? []).slice(0, 20).map((version) => {
                  const isThisJob =
                    job?.projectId === target.project_id &&
                    job?.versionNumber === version.version_number;
                  return (
                    <div
                      key={version.id}
                      className="list-row"
                      style={{ gap: 10, flexWrap: 'wrap' }}
                    >
                      <div className="row-main">
                        <strong className="mono" style={{ fontSize: 11.5 }}>
                          {version.version_number}
                        </strong>
                        <span>
                          {version.game_versions.slice(0, 5).join(', ')}
                          {version.game_versions.length > 5
                            ? ` +${version.game_versions.length - 5}`
                            : ''}{' '}
                          · {version.loaders.join(', ') || 'no loader'} · {compact(version.downloads)} dl
                        </span>
                      </div>
                      <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn ghost sm"
                          disabled={busy}
                          title="Download and install this modpack, without starting the game"
                          onClick={() => void install(target, version, false)}
                        >
                          {isThisJob && !job?.andPlay ? (
                            <LoaderCircle size={12} className="spin" />
                          ) : (
                            <Download size={12} />
                          )}{' '}
                          Download
                        </button>
                        <button
                          type="button"
                          className="btn primary sm"
                          disabled={busy}
                          title="Download this modpack, install it, then start Minecraft"
                          onClick={() => void install(target, version, true)}
                        >
                          {isThisJob && job?.andPlay ? (
                            <LoaderCircle size={12} className="spin" />
                          ) : (
                            <Play size={12} />
                          )}{' '}
                          Download &amp; run
                        </button>
                      </div>
                      {isThisJob ? (
                        <div style={{ flexBasis: '100%', marginTop: 4 }}>
                          <div className="meter">
                            <div
                              className={`meter-fill${job?.error ? ' bad' : ''}`}
                              style={{
                                width: `${
                                  job && job.total > 0
                                    ? Math.min(100, Math.max(4, (job.current / job.total) * 100))
                                    : 12
                                }%`,
                              }}
                            />
                          </div>
                          <p className="tiny dim" style={{ marginTop: 5 }}>
                            {job?.stage}
                            {job?.detail ? ` · ${job.detail}` : ''}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : results.error ? (
          <p className="tiny" style={{ color: 'var(--bad)', marginTop: 10 }}>
            {results.error}
          </p>
        ) : results.loading && !results.data ? (
          <div className="stack" style={{ gap: 8, marginTop: 10 }}>
            {[0, 1, 2].map((index) => (
              <div key={index} className="skeleton" style={{ height: 50 }} />
            ))}
          </div>
        ) : (
          <div className="list" style={{ marginTop: 10 }}>
            {(results.data?.hits ?? []).map((hit) => (
              <button
                key={hit.project_id}
                type="button"
                className="list-row"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => selectModpack(hit)}
              >
                {hit.icon_url ? (
                  <img
                    src={hit.icon_url}
                    alt=""
                    className="result-icon"
                    loading="lazy"
                  />
                ) : (
                  <span className="result-icon result-mono" aria-hidden="true">
                    {hit.title.slice(0, 1)}
                  </span>
                )}
                <span className="row-main">
                  <strong>{hit.title}</strong>
                  <span>{hit.description}</span>
                </span>
                <span className="tiny dim mono" style={{ flexShrink: 0 }}>
                  {compact(hit.downloads)} dl
                </span>
              </button>
            ))}
          </div>
        )}

        <p className="tiny dim" style={{ marginTop: 10, lineHeight: 1.6 }}>
          Modpacks are applied exactly as their index describes: every listed file is downloaded
          and hash-checked, overrides are extracted, and the declared loader is installed into the
          shared layout before the first launch. Use Download to install only, or Download &amp;
          run to install and start the game.
        </p>
      </div>
    </Card>
  );
}
