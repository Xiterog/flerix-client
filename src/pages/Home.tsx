import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  FolderOpen,
  LoaderCircle,
  Play,
  SlidersHorizontal,
  Square,
  Star,
  Users,
} from 'lucide-react';
import { LOADER_LABEL } from '../core/mods';
import { SUPPORTED_VERSIONS } from '../core/content';
import { artForVersion } from '../core/versionArt';
import { openGameFolder } from '../lib/folders';
import { useManifest } from '../lib/hooks';
import { useApp } from '../state/app';
import { useLauncher } from '../state/launcher';
import { useSocial } from '../state/social';
import type { LoaderId } from '../core/types';

export default function Home() {
  const { state, settings, updateSettings, activeAccount, notify } = useApp();
  const launcher = useLauncher();
  const manifest = useManifest();
  const { friends } = useSocial();
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) setPickerOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [pickerOpen]);

  useEffect(() => {
    if (!manifest.data) return;
    const exists = manifest.data.versions.some(
      (version) => version.id === settings.selectedVersionId,
    );
    if (!exists) updateSettings({ selectedVersionId: manifest.data.latest.release });
  }, [manifest.data, settings.selectedVersionId, updateSettings]);

  const activeVersion = useMemo(() => {
    const candidates = [...SUPPORTED_VERSIONS].reverse();
    return candidates.includes(settings.selectedVersionId as (typeof SUPPORTED_VERSIONS)[number])
      ? settings.selectedVersionId
      : '1.21.1';
  }, [settings.selectedVersionId]);

  const versionList = useMemo(
    () => [...SUPPORTED_VERSIONS].reverse().map((id) => ({ id, art: artForVersion(id) })),
    [],
  );

  const launch = () => {
    if (launcher.running) {
      void launcher.stop();
      return;
    }
    void launcher.launch({ versionId: activeVersion });
  };

  const handleFolder = async () => {
    const result = await openGameFolder(settings);
    if (result.ok) notify('ok', 'Game folder opened', result.path);
    else notify('warn', 'Game folder not opened', result.error);
  };

  const selectVersion = (id: string, loader?: LoaderId) => {
    const sameVersion = id === settings.selectedVersionId;
    const sameLoader = !loader || loader === settings.selectedLoader;
    if (!sameVersion || !sameLoader) {
      updateSettings({ selectedVersionId: id, ...(loader ? { selectedLoader: loader } : {}) });
    }
    setPickerOpen(false);
  };

  const heroArt = artForVersion(activeVersion);
  const loader = LOADER_LABEL[settings.selectedLoader];
  const readyLabel = launcher.running
    ? `Running ${launcher.runningLabel ?? activeVersion}`
    : launcher.progress
      ? launcher.progress.stage
      : 'Ready to play';

  return (
    <div className="oc-lf-home">
      <header className="oc-lf-welcome">
        <h1>
          {activeAccount ? `Welcome back, ${activeAccount.name}` : 'Welcome to FLX CLIENT'}
        </h1>
      </header>

      <div className="oc-lf-grid">
        <div className="oc-lf-col">
          <section
            className="oc-lf-hero"
            style={{ backgroundImage: `linear-gradient(90deg, rgba(8, 12, 10, 0.92) 0%, rgba(8, 12, 10, 0.6) 52%, rgba(8, 12, 10, 0.2) 100%), url(${heroArt})` }}
          >
            <div className="oc-lf-hero-copy">
              <h2>
                {activeVersion} {loader}
              </h2>
              <p>
                FLX Client · {settings.showSnapshots ? 'Snapshots enabled' : 'Release build'} ·{' '}
                {settings.ramMb} MB memory
              </p>
              <div className="oc-lf-hero-row">
                {launcher.running ? (
                  <button type="button" className="oc-lf-launch" onClick={launch}>
                    <Square size={13} fill="currentColor" /> STOP GAME
                  </button>
                ) : (
                  <button
                    type="button"
                    className="oc-lf-launch"
                    onClick={launch}
                    disabled={launcher.progress !== null}
                  >
                    {launcher.progress !== null ? (
                      <LoaderCircle size={16} className="spin" />
                    ) : (
                      <Play size={14} fill="currentColor" />
                    )}
                    {launcher.progress !== null ? 'PREPARING…' : 'LAUNCH GAME'}
                  </button>
                )}

                <div className="oc-lf-picker" ref={pickerRef}>
                  <button
                    type="button"
                    className="oc-lf-picker-btn"
                    aria-expanded={pickerOpen}
                    aria-haspopup="listbox"
                    onClick={() => setPickerOpen((open) => !open)}
                  >
                    <span>
                      <strong>{activeVersion}</strong>
                      <small>
                        {activeVersion} · {loader}
                      </small>
                    </span>
                    <ChevronDown size={16} />
                  </button>
                  {pickerOpen ? (
                    <div className="oc-lf-picker-pop" role="listbox" aria-label="Version">
                      <div className="oc-lf-picker-list">
                        {versionList.map((entry) => {
                          const on = entry.id === activeVersion;
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              role="option"
                              aria-selected={on}
                              className={`oc-lf-picker-item${on ? ' on' : ''}`}
                              onClick={() => selectVersion(entry.id)}
                            >
                              <span>
                                <strong>{entry.id}</strong>
                                <small>
                                  {entry.id} · {loader}
                                </small>
                              </span>
                              {on ? <Check size={14} /> : null}
                            </button>
                          );
                        })}
                      </div>
                      <div className="oc-lf-picker-label">Loader</div>
                      <div className="oc-lf-loader-chips">
                        {(['fabric', 'neoforge'] as const).map((id) => (
                          <button
                            key={id}
                            type="button"
                            className={`oc-lf-chip${settings.selectedLoader === id ? ' on' : ''}`}
                            aria-pressed={settings.selectedLoader === id}
                            onClick={() => selectVersion(activeVersion, id)}
                          >
                            {LOADER_LABEL[id]}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                <Link
                  to="/play"
                  className="oc-lf-icon-btn"
                  title="Console and launch settings"
                  aria-label="Console and launch settings"
                >
                  <SlidersHorizontal size={17} />
                </Link>
                <button
                  type="button"
                  className="oc-lf-icon-btn"
                  onClick={() => void handleFolder()}
                  title="Open game folder"
                  aria-label="Open game folder"
                >
                  <FolderOpen size={17} />
                </button>
              </div>
              <p className="oc-lf-ready">
                <span className="dot" />
                {readyLabel}
              </p>
              {launcher.progress ? (
                <div className="oc-lf-meter" aria-hidden="true">
                  <i
                    style={{
                      width: `${
                        launcher.progress.total > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (launcher.progress.current / launcher.progress.total) * 100,
                              ),
                            )
                          : 18
                      }%`,
                    }}
                  />
                </div>
              ) : null}
              {!activeAccount ? (
                <Link to="/accounts" className="oc-lf-inline-link">
                  Sign in to play
                </Link>
              ) : null}
            </div>
          </section>

          <section className="oc-lf-section">
            <div className="oc-lf-section-head">
              <h3>Latest versions</h3>
              <Link to="/versions" className="oc-lf-inline-link">
                All versions ↗
              </Link>
            </div>
            <div className="oc-lf-cards">
              {versionList.slice(0, 2).map((card) => (
                <button
                  key={card.id}
                  type="button"
                  className={`oc-lf-card${card.id === activeVersion ? ' active' : ''}`}
                  style={{
                    backgroundImage: `linear-gradient(180deg, rgba(8, 12, 10, 0.1) 20%, rgba(8, 12, 10, 0.88) 100%), url(${card.art})`,
                  }}
                  onClick={() => selectVersion(card.id)}
                  aria-pressed={card.id === activeVersion}
                >
                  <strong>{card.id}</strong>
                  <small>
                    {card.id} · {loader}
                  </small>
                </button>
              ))}
            </div>
          </section>
        </div>

        <aside className="oc-lf-side">
          <section className="oc-lf-panel">
            <div className="oc-lf-panel-head">
              <h3>
                Friends <span>({friends.length})</span>
              </h3>
              <Users size={16} />
            </div>
            {friends.length === 0 ? (
              <p className="oc-lf-empty">
                No friends added yet. Use the Friends button in the top bar to add a Minecraft
                player.
              </p>
            ) : (
              <div className="oc-lf-friends">
                {friends.map((friend) => (
                  <div key={friend.id} className="oc-lf-friend">
                    <span className="oc-lf-friend-avatar">
                      {friend.headUrl ? (
                        <img src={friend.headUrl} alt="" loading="lazy" />
                      ) : (
                        friend.name.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <span className="oc-lf-friend-copy">
                      <strong>{friend.name}</strong>
                      <small>{friend.favorite ? 'Favourite' : 'Added'}</small>
                    </span>
                    {friend.favorite ? <Star size={14} fill="currentColor" /> : null}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="oc-lf-panel">
            <div className="oc-lf-panel-head">
              <h3>Library</h3>
            </div>
            <div className="oc-lf-stats">
              <Link to="/mods" className="oc-lf-stat">
                <span>Mods tracked</span>
                <strong>{state.mods.length}</strong>
              </Link>
              <Link to="/modpacks" className="oc-lf-stat">
                <span>Modpacks</span>
                <strong>{state.modpacks.length}</strong>
              </Link>
              <Link to="/installs" className="oc-lf-stat">
                <span>Installed</span>
                <strong>{state.installed.length}</strong>
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
