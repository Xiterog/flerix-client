import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  FolderOpen,
  LoaderCircle,
  Play,
  RefreshCw,
  Search,
  Settings,
  Square,
} from 'lucide-react';
import {
  SUPPORTED_VERSIONS,
  SUPPORTED_VERSION_NOTES,
  type SupportedVersion,
} from '../core/content';
import { LOADER_LABEL } from '../core/mods';
import { artForVersion } from '../core/versionArt';
import { host, isDesktop } from '../lib/bridge';
import { openGameFolder } from '../lib/folders';
import { timeAgo } from '../lib/format';
import { useManifest } from '../lib/hooks';
import { useApp } from '../state/app';
import { useInstalls } from '../state/installs';
import { useLauncher } from '../state/launcher';

const ORDER: SupportedVersion[] = [...SUPPORTED_VERSIONS].reverse();

type Filter = 'all' | 'installed';

export default function Versions() {
  const { settings, updateSettings, state, setInstalled, notify } = useApp();
  const manifest = useManifest();
  const launcher = useLauncher();
  const { jobs, setJob } = useInstalls();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<SupportedVersion>(() =>
    ORDER.includes(settings.selectedVersionId as SupportedVersion)
      ? (settings.selectedVersionId as SupportedVersion)
      : '1.21.1',
  );

  const installedKeys = useMemo(
    () => new Set(state.installed.map((entry) => `${entry.versionId}:${entry.loader}`)),
    [state.installed],
  );
  const installedVersions = useMemo(
    () => new Set(state.installed.map((entry) => entry.versionId)),
    [state.installed],
  );

  const selected = selectedId;
  const summary = manifest.data?.versions.find((version) => version.id === selected);
  const installed = installedKeys.has(`${selected}:${settings.selectedLoader}`);
  const isSelected = settings.selectedVersionId === selected;
  const job = jobs[selected];

  const lastPlayed = useMemo(() => {
    const sessions = state.sessions.filter((session) => session.versionId === selected);
    return sessions.length ? sessions[sessions.length - 1].endedAt : null;
  }, [state.sessions, selected]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return ORDER.filter((id) => {
      if (filter === 'installed' && !installedVersions.has(id)) return false;
      if (needle && !id.includes(needle)) return false;
      return true;
    });
  }, [filter, query, installedVersions]);

  const pick = (id: SupportedVersion) => {
    setSelectedId(id);
  };

  const launch = () => {
    if (launcher.running) {
      void launcher.stop();
      return;
    }
    updateSettings({ selectedVersionId: selected });
    void launcher.launch({ versionId: selected, loader: settings.selectedLoader });
  };

  const install = async () => {
    if (!summary) {
      notify('warn', 'Version index not ready', 'Wait for the Mojang version list to load.');
      return;
    }
    if (!host) {
      notify(
        'warn',
        'The Windows host is required',
        'Installing a version downloads libraries, natives and assets to disk, which the web build cannot do.',
      );
      return;
    }
    const jobId = `install_${selected}_${Date.now()}`;
    setJob(selected, {
      jobId,
      stage: `Preparing ${selected}`,
      current: 0,
      total: 0,
      done: false,
    });
    const result = await host.installVersion({
      jobId,
      versionId: selected,
      loader: settings.selectedLoader,
      loaderVersion: null,
      versionUrl: summary.url,
      gameDir:
        settings.gameDirMode === 'custom' && settings.customGameDir
          ? settings.customGameDir
          : null,
    });
    if (result.ok) {
      setInstalled(selected, settings.selectedLoader, null);
      notify('ok', `${selected} installed`, `${LOADER_LABEL[settings.selectedLoader]} · ${selected}`);
    } else {
      notify('bad', `${selected} could not be installed`, result.error);
    }
  };

  const handleFolder = async () => {
    const result = await openGameFolder(settings);
    if (result.ok) notify('ok', 'Game folder opened', result.path);
    else notify('warn', 'Game folder not opened', result.error);
  };

  return (
    <div className="oc-versions">
      <div className="oc-page-head">
        <div>
          <h1>Versions</h1>
          <p>Pick a FLX Client version, or launch one of your own instances.</p>
        </div>
        <div className="oc-page-head-actions">
          <Link to="/play" className="oc-ghost-btn">
            <Play size={14} /> Console
          </Link>
          <button
            type="button"
            className="oc-ghost-btn"
            onClick={() => manifest.reload()}
            disabled={manifest.loading}
          >
            <RefreshCw size={14} className={manifest.loading ? 'spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      <div className="oc-versions-layout">
        <section className="oc-versions-main">
          <div className="oc-versions-toolbar">
            <div className="oc-subtabs" role="tablist" aria-label="Version filters">
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'all'}
                className={`oc-subtab${filter === 'all' ? ' on' : ''}`}
                onClick={() => setFilter('all')}
              >
                All
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'installed'}
                className={`oc-subtab${filter === 'installed' ? ' on' : ''}`}
                onClick={() => setFilter('installed')}
              >
                Installed {state.installed.length ? `(${installedVersions.size})` : ''}
              </button>
            </div>
            <div className="oc-inline-search">
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search versions"
                aria-label="Search versions"
                spellCheck={false}
              />
            </div>
          </div>

          <div className="oc-section-label">
            <strong>FLX releases</strong>
            <span>Grouped by Minecraft version</span>
          </div>

          {manifest.loading && !manifest.data ? (
            <div className="oc-version-grid">
              {ORDER.map((id) => (
                <div key={id} className="oc-version-tile skeleton" style={{ height: 156 }} />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <div className="oc-empty-panel">
              <strong>No versions match</strong>
              <span>Clear the search or switch to All.</span>
            </div>
          ) : (
            <div className="oc-version-grid">
              {shown.map((id, index) => {
                const active = selectedId === id;
                const has = installedKeys.has(`${id}:${settings.selectedLoader}`);
                return (
                  <button
                    key={id}
                    type="button"
                    className={`oc-version-tile${active ? ' active' : ''}`}
                    style={{
                      backgroundImage: `linear-gradient(180deg, rgba(7,10,18,0.02) 20%, rgba(7,10,18,0.88) 100%), url(${artForVersion(id)})`,
                      ['--stagger' as string]: `${index * 0.055}s`,
                    }}
                    onClick={() => pick(id)}
                    aria-pressed={active}
                  >
                    <span className="oc-version-tile-copy">
                      <strong>{id}</strong>
                      <small>
                        {id} · {LOADER_LABEL[settings.selectedLoader]}
                      </small>
                    </span>
                    {has ? (
                      <span className="oc-tile-check" title="Installed">
                        <CheckCircle2 size={13} />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}

          <div className="oc-versions-meta">
            <span>{ORDER.length} supported releases</span>
            <span>·</span>
            <span>Manifest {manifest.data ? `latest ${manifest.data.latest.release}` : 'loading'}</span>
            <span className="grow" />
            <span>{state.installed.length} installed</span>
          </div>
        </section>

        <aside className="oc-version-detail" aria-label="Selected version">
          <div
            className="oc-detail-art"
            style={{ backgroundImage: `url(${artForVersion(selected)})` }}
          >
            <span>FLX Client</span>
          </div>
          <div className="oc-detail-body">
            <h2>{selected}</h2>
            <p className="oc-detail-sub">
              {selected} · {LOADER_LABEL[settings.selectedLoader]}
            </p>

            <dl className="oc-detail-rows">
              <div>
                <dt>Minecraft</dt>
                <dd>{selected}</dd>
              </div>
              <div>
                <dt>Loader</dt>
                <dd>{LOADER_LABEL[settings.selectedLoader]}</dd>
              </div>
              <div>
                <dt>Last played</dt>
                <dd>{lastPlayed ? timeAgo(lastPlayed) : 'Never'}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{installed ? 'Installed' : 'Not installed'}</dd>
              </div>
            </dl>

            <p className="oc-detail-note">
              {SUPPORTED_VERSION_NOTES[selected]} Every install verifies Mojang file hashes before
              the game starts.
            </p>

            {job && !job.done ? (
              <div className="oc-inline-job">
                <div className="oc-inline-job-top">
                  <span>{job.stage}</span>
                  <b>
                    {job.total > 0 ? `${Math.round((job.current / job.total) * 100)}%` : '…'}
                  </b>
                </div>
                <div className="oc-meter">
                  <i
                    className={job.error ? 'bad' : ''}
                    style={{
                      width: `${job.total > 0 ? Math.max(5, (job.current / job.total) * 100) : 12}%`,
                    }}
                  />
                </div>
              </div>
            ) : null}

            <div className="oc-detail-actions">
              <button
                type="button"
                className="oc-blue-btn grow"
                onClick={launch}
                disabled={!summary || launcher.progress !== null}
              >
                {launcher.running ? (
                  <>
                    <Square size={13} fill="currentColor" /> Stop
                  </>
                ) : launcher.progress !== null ? (
                  <>
                    <LoaderCircle size={14} className="spin" /> Preparing…
                  </>
                ) : (
                  <>
                    <Play size={14} fill="currentColor" /> Launch
                  </>
                )}
              </button>
              {!installed && !launcher.running ? (
                <button
                  type="button"
                  className="oc-cta-icon dark"
                  onClick={() => void install()}
                  disabled={Boolean(job && !job.done) || !summary}
                  title="Install this version"
                  aria-label="Install this version"
                >
                  {job && !job.done ? (
                    <LoaderCircle size={15} className="spin" />
                  ) : (
                    <Download size={16} />
                  )}
                </button>
              ) : (
                <Link to="/settings" className="oc-cta-icon dark" title="Version settings" aria-label="Version settings">
                  <Settings size={16} />
                </Link>
              )}
              <button
                type="button"
                className="oc-cta-icon dark"
                onClick={() => void handleFolder()}
                title="Open game folder"
                aria-label="Open game folder"
              >
                <FolderOpen size={16} />
              </button>
            </div>
            {!isSelected ? (
              <button
                type="button"
                className="oc-text-link detail-pick"
                onClick={() => {
                  updateSettings({ selectedVersionId: selected });
                  notify('ok', `${selected} selected`, 'The next launch uses this version.');
                }}
              >
                Use this version as default
              </button>
            ) : (
              <span className="oc-detail-selected">Default launch version</span>
            )}
            {!isDesktop ? (
              <p className="oc-detail-hint">Launch and install need the Windows desktop app.</p>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
