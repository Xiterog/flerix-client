import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FolderOpen,
  Grid2x2,
  LoaderCircle,
  Play,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import { LOADER_LABEL } from '../core/mods';
import { SUPPORTED_VERSIONS } from '../core/content';
import { artForVersion } from '../core/versionArt';
import { openGameFolder } from '../lib/folders';
import { useManifest } from '../lib/hooks';
import { useApp } from '../state/app';
import { useLauncher } from '../state/launcher';
import type { LoaderId } from '../core/types';

export default function Home() {
  const { state, settings, updateSettings, activeAccount, notify } = useApp();
  const launcher = useLauncher();
  const manifest = useManifest();
  const navigate = useNavigate();
  const [switchTick, setSwitchTick] = useState(0);
  const [pulsingId, setPulsingId] = useState<string | null>(null);
  const pulseTimer = useRef(0);

  useEffect(
    () => () => {
      window.clearTimeout(pulseTimer.current);
    },
    [],
  );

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

  const cards = useMemo(() => {
    const rest = [...SUPPORTED_VERSIONS]
      .reverse()
      .filter((id) => id !== activeVersion);
    return [activeVersion, ...rest].slice(0, 3).map((id) => ({
      id,
      art: artForVersion(id),
      loader: LOADER_LABEL[settings.selectedLoader],
      active: id === activeVersion,
    }));
  }, [activeVersion, settings.selectedLoader]);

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
    if (sameVersion && sameLoader) return;
    updateSettings({ selectedVersionId: id, ...(loader ? { selectedLoader: loader } : {}) });
    setSwitchTick((tick) => tick + 1);
    setPulsingId(id);
    window.clearTimeout(pulseTimer.current);
    pulseTimer.current = window.setTimeout(() => setPulsingId(null), 760);
  };

  // The Home backdrop orbs and hero glow follow the pointer smoothly.
  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)));
    event.currentTarget.style.setProperty('--hx', `${(x * 100).toFixed(2)}%`);
    event.currentTarget.style.setProperty('--hy', `${(y * 100).toFixed(2)}%`);
    event.currentTarget.style.setProperty('--ox', (x - 0.5).toFixed(3));
    event.currentTarget.style.setProperty('--oy', (y - 0.5).toFixed(3));
  };

  const handlePointerLeave = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.style.setProperty('--hx', '50%');
    event.currentTarget.style.setProperty('--hy', '38%');
    event.currentTarget.style.setProperty('--ox', '0');
    event.currentTarget.style.setProperty('--oy', '0');
  };

  return (
    <div
      className={`oc-home${pulsingId ? ' is-switching' : ''}`}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <div className="oc-home-bg" aria-hidden="true">
        <span className="oc-home-orb a" />
        <span className="oc-home-orb b" />
      </div>
      {switchTick > 0 ? <span key={switchTick} className="oc-switch-wash" aria-hidden="true" /> : null}
      <section className="oc-home-hero" aria-label="Launch">
        <span className="oc-float-badge" style={{ ['--float' as string]: '0s' }}>
          <span className="oc-pulse-dot" />
          {launcher.running
            ? `Running ${launcher.runningLabel ?? activeVersion}`
            : `FLX Client · ${activeAccount ? activeAccount.name : 'Not signed in'}`}
        </span>

        <h1
          key={`title-${activeVersion}-${settings.selectedLoader}-${switchTick}`}
          className={`oc-home-title${switchTick > 0 ? ' switching' : ''}`}
        >
          {activeVersion} {LOADER_LABEL[settings.selectedLoader]}
        </h1>
        <p
          key={`sub-${activeVersion}-${settings.selectedLoader}-${switchTick}`}
          className={`oc-home-sub${switchTick > 0 ? ' switching' : ''}`}
        >
          FLX Client · {settings.showSnapshots ? 'Snapshots enabled' : 'Release build'} ·{' '}
          {settings.ramMb} MB memory
        </p>

        <div className="oc-home-actions">
          {launcher.running ? (
            <button type="button" className="oc-cta" onClick={launch}>
              <Square size={14} fill="currentColor" /> Stop
            </button>
          ) : (
            <button
              type="button"
              className="oc-cta"
              onClick={launch}
              disabled={launcher.progress !== null}
            >
              {launcher.progress !== null ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Play size={15} fill="currentColor" />
              )}
              {launcher.progress !== null ? 'Preparing…' : 'Launch'}
            </button>
          )}
          <Link to="/play" className="oc-cta-icon" title="Console and launch settings" aria-label="Console and launch settings">
            <SlidersHorizontal size={17} />
          </Link>
          <button type="button" className="oc-cta-icon" onClick={() => void handleFolder()} title="Open game folder" aria-label="Open game folder">
            <FolderOpen size={17} />
          </button>
          {!activeAccount ? (
            <Link to="/accounts" className="oc-home-signin">
              Sign in to play
            </Link>
          ) : null}
        </div>

        {launcher.progress ? (
          <div className="oc-home-progress">
            <span>{launcher.progress.stage}</span>
            <div className="oc-home-meter">
              <i
                style={{
                  width: `${
                    launcher.progress.total > 0
                      ? Math.min(100, Math.round((launcher.progress.current / launcher.progress.total) * 100))
                      : 18
                  }%`,
                }}
              />
            </div>
          </div>
        ) : null}
      </section>

      <section className="oc-home-cards" aria-label="Versions">
        {cards.map((card, index) => (
          <button
            key={card.id}
            type="button"
            className={`oc-version-card${card.active ? ' active' : ''}${pulsingId === card.id ? ' pulse' : ''}`}
            style={{
              backgroundImage: `linear-gradient(180deg, rgba(7,10,18,0.05) 18%, rgba(7,10,18,0.86) 100%), url(${card.art})`,
              ['--stagger' as string]: `${0.12 + index * 0.09}s`,
            }}
            onClick={() => selectVersion(card.id)}
            aria-pressed={card.active}
          >
            <span className="oc-version-card-copy">
              <strong>{card.id}</strong>
              <small>
                {card.id} · {card.loader}
              </small>
            </span>
          </button>
        ))}
        <button
          type="button"
          className="oc-version-all"
          style={{ ['--stagger' as string]: '0.4s' }}
          onClick={() => navigate('/versions')}
          aria-label="Show all versions"
          title="All versions"
        >
          <Grid2x2 size={26} />
        </button>
      </section>

      <div className="oc-home-strip">
        <span>
          <b>{state.mods.length}</b> mods tracked
        </span>
        <span>
          <b>{state.modpacks.length}</b> modpacks
        </span>
        <span>
          <b>{state.installed.length}</b> installed
        </span>
        <span className="grow" />
        <button
          type="button"
          className="oc-text-link"
          onClick={() =>
            selectVersion(activeVersion, settings.selectedLoader === 'fabric' ? 'neoforge' : 'fabric')
          }
        >
          Loader: {LOADER_LABEL[settings.selectedLoader]} · switch
        </button>
      </div>
    </div>
  );
}
