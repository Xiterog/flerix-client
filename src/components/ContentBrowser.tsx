import { useEffect, useRef, useState } from 'react';
import {
  Download,
  LoaderCircle,
  Play,
  Search,
  TriangleAlert,
} from 'lucide-react';
import { Badge, Card, CardHead, Empty, PageHeader } from './ui';
import {
  loadProjectVersions,
  pickPrimaryFile,
  searchProjects,
  type ModrinthHit,
  type ModrinthVersion,
} from '../lib/api';
import {
  CONTENT_META,
  isValidContentFile,
  isSupportedVersion,
  preferContentVersion,
  supportedOnly,
  type ContentKind,
} from '../core/content';
import { LOADER_LABEL } from '../core/mods';
import {
  installContent,
  isDesktop,
  onProgress,
  type JobProgress,
} from '../lib/bridge';
import { useResource } from '../lib/hooks';
import { useApp } from '../state/app';
import { useLauncher } from '../state/launcher';

const compact = (value: number): string => {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`;
  return String(value);
};

export function ContentBrowser({ kind }: { kind: ContentKind }) {
  const meta = CONTENT_META[kind];
  const { settings, notify } = useApp();
  const launcher = useLauncher();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ModrinthHit | null>(null);
  const [job, setJob] = useState<JobProgress | null>(null);
  const activeJob = useRef<string | null>(null);

  useEffect(() => {
    const off = onProgress((update) => {
      if (activeJob.current && update.jobId === activeJob.current) setJob(update);
    });
    return off;
  }, []);

  const results = useResource(
    () =>
      searchProjects({
        query,
        type: kind,
        gameVersion: settings.selectedVersionId || undefined,
        limit: 18,
      }),
    [query, settings.selectedVersionId, kind],
  );

  const versions = useResource(
    () =>
      selected
        ? loadProjectVersions(selected.slug)
        : Promise.resolve<ModrinthVersion[]>([]),
    [selected?.slug],
  );

  const compatible = supportedOnly(versions.data ?? []).slice(0, 12);
  const best = selected
    ? preferContentVersion(versions.data ?? [], settings.selectedVersionId)
    : null;

  const install = async (
    project: ModrinthHit,
    version: ModrinthVersion | null,
    andPlay: boolean,
  ) => {
    if (!version) {
      notify('warn', 'No build available', 'This project has no published files.');
      return;
    }
    const file = pickPrimaryFile(version);
    if (!file) {
      notify('bad', 'No downloadable file', 'This build has no primary file.');
      return;
    }
    if (!isValidContentFile(kind, file.filename)) {
      notify(
        'bad',
        'That file is not supported',
        `${file.filename} is not a ${meta.extensions.join(' / ')} archive.`,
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
    if (!isSupportedVersion(settings.selectedVersionId)) {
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

    const result = await installContent({
      jobId,
      kind,
      fileName: file.filename,
      url: file.url,
      sha1: file.hashes?.sha1 ?? null,
      versionId: settings.selectedVersionId,
      loader: settings.selectedLoader,
      gameDir:
        settings.gameDirMode === 'custom' && settings.customGameDir
          ? settings.customGameDir
          : null,
    });

    activeJob.current = null;
    setJob(null);

    if (!result.ok) {
      notify('bad', `${project.title} was not installed`, result.error);
      return;
    }

    notify(
      'ok',
      `${project.title} installed`,
      `${meta.folder} · ${settings.selectedVersionId} · ${LOADER_LABEL[settings.selectedLoader]}`,
    );

    if (andPlay) await launcher.launch();
  };

  const supported = isSupportedVersion(settings.selectedVersionId);

  return (
    <>
      <PageHeader
        kicker={meta.kicker}
        title={meta.title}
        sub={meta.blurb}
        actions={
          <>
            <Badge tone={supported ? 'ok' : 'warn'}>
              {settings.selectedVersionId || 'No version'} ·{' '}
              {LOADER_LABEL[settings.selectedLoader]}
            </Badge>
            <Badge tone={isDesktop ? 'violet' : 'warn'}>
              {isDesktop ? 'Windows host' : 'Host required'}
            </Badge>
          </>
        }
      />

      <Card style={{ marginBottom: 18 }}>
        <div className="card-body">
          <div className="search">
            <Search size={14} />
            <input
              className="input"
              placeholder={`Search ${meta.title.toLowerCase()} on Modrinth`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={`Search ${meta.title}`}
            />
          </div>
          <p className="tiny dim" style={{ marginTop: 10, lineHeight: 1.6 }}>
            {meta.installHint}
          </p>
          <p className="tiny" style={{ color: 'var(--faint)', marginTop: 4, lineHeight: 1.6 }}>
            {meta.playHint}
          </p>
        </div>
      </Card>

      <div
        className="grid"
        style={{
          gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 0.95fr)',
          alignItems: 'start',
        }}
      >
        <Card>
          <CardHead
            title="Modrinth catalogue"
            sub={
              results.data
                ? `${results.data.total_hits} projects · newest builds for ${settings.selectedVersionId}`
                : results.loading
                  ? 'Reading the catalogue'
                  : 'Catalogue unavailable'
            }
            right={<Badge>{kind === 'shader' ? 'shader' : 'resourcepack'}</Badge>}
          />
          <div className="card-body">
            {results.error ? (
              <Empty icon={<TriangleAlert size={18} />} title="Modrinth could not be reached">
                {results.error}
              </Empty>
            ) : results.loading && !results.data ? (
              <div className="stack" style={{ gap: 8 }}>
                {[0, 1, 2, 3, 4].map((index) => (
                  <div key={index} className="skeleton" style={{ height: 54 }} />
                ))}
              </div>
            ) : (results.data?.hits.length ?? 0) === 0 ? (
              <Empty icon={<Search size={18} />} title="Nothing matched">
                Try another search, or switch to a supported release so more projects match.
              </Empty>
            ) : (
              <div className="list">
                {(results.data?.hits ?? []).map((hit) => {
                  const active = selected?.project_id === hit.project_id;
                  return (
                    <button
                      key={hit.project_id}
                      type="button"
                      className={`list-row${active ? ' on' : ''}`}
                      onClick={() => setSelected(hit)}
                      aria-pressed={active}
                      style={{ textAlign: 'left', width: '100%' }}
                    >
                      {hit.icon_url ? (
                        <img
                          src={hit.icon_url}
                          alt=""
                          loading="lazy"
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 9,
                            objectFit: 'cover',
                            flex: 'none',
                            border: '1px solid var(--line)',
                          }}
                        />
                      ) : (
                        <span
                          aria-hidden
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 9,
                            flex: 'none',
                            background:
                              'linear-gradient(135deg, var(--violet), var(--violet-deep))',
                          }}
                        />
                      )}
                      <span className="row-main">
                        <strong>{hit.title}</strong>
                        <span>{hit.description}</span>
                      </span>
                      <span
                        className="tiny dim mono"
                        style={{ flexShrink: 0, textAlign: 'right' }}
                      >
                        {compact(hit.downloads)}
                        <br />
                        dl
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </Card>

        <Card glow>
          {!selected ? (
            <div className="card-body">
              <Empty icon={<Download size={18} />} title="Pick a project">
                Select a project to read its description and every published build.
              </Empty>
            </div>
          ) : (
            <>
              <CardHead
                title={selected.title}
                sub={`${selected.author} · ${compact(selected.downloads)} downloads`}
                right={
                  <Badge tone={compatible.length ? 'ok' : 'warn'}>
                    {compatible.length
                      ? `${compatible.length} supported build${compatible.length === 1 ? '' : 's'}`
                      : 'No supported build'}
                  </Badge>
                }
              />
              <div className="card-body">
                <p className="small dim" style={{ lineHeight: 1.65 }}>
                  {selected.description}
                </p>
                <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
                  {(selected.display_categories ?? selected.categories ?? [])
                    .slice(0, 6)
                    .map((category) => (
                      <span key={category} className="chip">
                        {category}
                      </span>
                    ))}
                </div>

                {kind === 'shader' ? (
                  <p className="tiny" style={{ color: 'var(--faint)', marginTop: 10 }}>
                    Requires Iris or OptiFine in the instance; FLERIX does not bundle either.
                  </p>
                ) : null}

                <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn primary sm"
                    disabled={!isDesktop || !supported || !best}
                    onClick={() => void install(selected, best, true)}
                    title={
                      !isDesktop
                        ? 'Requires the Windows host'
                        : !supported
                          ? 'Select a supported release first'
                          : `Install ${best?.version_number ?? ''} and launch`
                    }
                  >
                    <Play size={13} /> Install &amp; play
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={!isDesktop || !supported || !best}
                    onClick={() => void install(selected, best, false)}
                    title={!isDesktop ? 'Requires the Windows host' : 'Install only'}
                  >
                    <Download size={13} /> Install
                  </button>
                  {best ? (
                    <span className="tiny dim mono" style={{ alignSelf: 'center' }}>
                      {best.version_number}
                    </span>
                  ) : versions.loading ? (
                    <span className="tiny dim">Reading builds…</span>
                  ) : null}
                </div>

                {job ? (
                  <div style={{ marginTop: 12 }}>
                    <div className="meter">
                      <div
                        className={`meter-fill${job.error ? ' bad' : ''}`}
                        style={{
                          width: `${
                            job.total > 0 ? (job.current / job.total) * 100 : 15
                          }%`,
                        }}
                      />
                    </div>
                    <p className="tiny dim" style={{ marginTop: 5 }}>
                      {job.stage}
                      {job.detail ? ` · ${job.detail}` : ''}
                    </p>
                  </div>
                ) : null}

                <div
                  style={{
                    marginTop: 14,
                    borderTop: '1px solid var(--line)',
                    paddingTop: 10,
                  }}
                >
                  <strong className="small">Published builds</strong>
                  {versions.loading ? (
                    <div className="row" style={{ gap: 8, marginTop: 8, color: 'var(--dim)' }}>
                      <LoaderCircle size={13} className="spin" />
                      <span className="tiny">Reading every version…</span>
                    </div>
                  ) : versions.error ? (
                    <p className="tiny" style={{ color: 'var(--bad)', marginTop: 8 }}>
                      {versions.error}
                    </p>
                  ) : compatible.length === 0 ? (
                    <p className="tiny dim" style={{ marginTop: 8 }}>
                      No build targets 1.16.5, 1.20.1, 1.20.4, 1.21.1 or 1.21.4.
                    </p>
                  ) : (
                    <div className="list" style={{ marginTop: 6 }}>
                      {compatible.map((version) => {
                        const file = pickPrimaryFile(version);
                        const busy = Boolean(job) && job?.stage !== 'Already installed';
                        return (
                          <div key={version.id} className="list-row" style={{ gap: 10 }}>
                            <div className="row-main">
                              <strong className="mono" style={{ fontSize: 11.5 }}>
                                {version.version_number}
                              </strong>
                              <span>
                                {version.game_versions
                                  .filter((id) => isSupportedVersion(id))
                                  .join(', ')}{' '}
                                · {compact(version.downloads)} dl
                                {file ? ` · ${file.filename}` : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="btn ghost sm"
                              disabled={!isDesktop || !supported || busy}
                              onClick={() => void install(selected, version, false)}
                            >
                              Install
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
