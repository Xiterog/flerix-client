import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  FolderOpen,
  LoaderCircle,
  Play as PlayIcon,
  Settings,
  Square,
  Terminal,
  TriangleAlert,
} from 'lucide-react';
import { useCopy } from '../components/ui';
import { buildJvmPlan, describeHeap } from '../core/jvm';
import { LOADER_LABEL } from '../core/mods';
import { getProfile, PERFORMANCE_PROFILES } from '../core/performance';
import { openGameFolder } from '../lib/folders';
import { formatDateTime, formatMb, pluralize } from '../lib/format';
import { useManifest } from '../lib/hooks';
import { isDesktop } from '../lib/bridge';
import type { LoaderId } from '../core/types';
import { useApp } from '../state/app';
import { useLauncher } from '../state/launcher';

const LOADERS: Array<{ value: LoaderId; label: string }> = [
  { value: 'vanilla', label: 'Vanilla' },
  { value: 'fabric', label: 'Fabric' },
  { value: 'forge', label: 'Forge' },
  { value: 'neoforge', label: 'NeoForge' },
];

export default function Play() {
  const { state, settings, updateSettings, activeAccount, setActiveAccount, notify } = useApp();
  const launcher = useLauncher();
  const manifest = useManifest();
  const [copy, copied] = useCopy();
  const [serverAddress, setServerAddress] = useState('');
  const [switchFlash, setSwitchFlash] = useState<'version' | 'profile' | null>(null);
  const consoleRef = useRef<HTMLDivElement>(null);
  const flashTimer = useRef(0);

  useEffect(() => {
    const element = consoleRef.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
  }, [launcher.logs]);

  useEffect(
    () => () => {
      window.clearTimeout(flashTimer.current);
    },
    [],
  );

  const flashSwitch = (kind: 'version' | 'profile') => {
    setSwitchFlash(kind);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setSwitchFlash(null), 720);
  };

  const versions = useMemo(
    () =>
      (manifest.data?.versions ?? []).filter(
        (version) => settings.showSnapshots || version.type === 'release',
      ),
    [manifest.data, settings.showSnapshots],
  );

  const selected = manifest.data?.versions.find(
    (version) => version.id === settings.selectedVersionId,
  );
  const profile = getProfile(settings.selectedProfile);
  const jvm = buildJvmPlan({
    ramMb: settings.ramMb,
    preset: settings.jvmPreset,
    customFlags: settings.customFlags,
  });
  const enabledMods = state.mods.filter((mod) => mod.enabled);

  const checks = [
    {
      label: 'Game account selected',
      ok: Boolean(activeAccount),
      detail: activeAccount ? `${activeAccount.name} · ${activeAccount.kind}` : 'Sign in on Accounts',
    },
    {
      label: 'Version in Mojang index',
      ok: Boolean(selected),
      detail: selected ? `${selected.id} · ${selected.type}` : 'Index not ready',
    },
    {
      label: 'Windows host ready',
      ok: isDesktop,
      detail: isDesktop ? 'Desktop host attached' : 'Web preview cannot start Java',
    },
    {
      label: 'Memory and loader',
      ok:
        settings.ramMb >= 1024 &&
        settings.ramMb <= 32768 &&
        enabledMods.every((mod) => mod.loaders.includes(settings.selectedLoader)),
      detail: `${describeHeap(jvm.xmxMb)} heap · ${pluralize(enabledMods.length, 'mod')} on ${LOADER_LABEL[settings.selectedLoader]}`,
    },
  ];
  const passed = checks.filter((check) => check.ok).length;

  const launch = () => {
    void launcher.launch({ serverAddress: serverAddress.trim() || null });
  };

  const handleFolder = async () => {
    const result = await openGameFolder(settings);
    if (result.ok) notify('ok', 'Game folder opened', result.path);
    else notify('warn', 'Game folder not opened', result.error);
  };

  return (
    <div className="oc-play">
      <div className="oc-page-head">
        <div>
          <h1>Play</h1>
          <p>Launch settings and the live game console on one screen.</p>
        </div>
        <div className="oc-page-head-actions">
          {launcher.running ? (
            <button type="button" className="oc-red-btn" onClick={() => void launcher.stop()}>
              <Square size={13} fill="currentColor" /> Stop game
            </button>
          ) : (
            <button
              type="button"
              className="oc-blue-btn"
              onClick={launch}
              disabled={!isDesktop || !activeAccount || !selected || launcher.progress !== null}
              title={
                !isDesktop
                  ? 'Run the desktop app to launch Minecraft'
                  : !activeAccount
                    ? 'Sign in on Accounts first'
                    : 'Launch Minecraft'
              }
            >
              {launcher.progress !== null ? (
                <LoaderCircle size={15} className="spin" />
              ) : (
                <PlayIcon size={15} fill="currentColor" />
              )}
              {launcher.progress !== null ? 'Preparing…' : 'Launch Minecraft'}
            </button>
          )}
          <button type="button" className="oc-ghost-btn" onClick={() => void handleFolder()}>
            <FolderOpen size={14} /> Game folder
          </button>
          <Link to="/settings" className="oc-ghost-btn">
            <Settings size={14} /> Settings
          </Link>
        </div>
      </div>

      <div className="oc-play-config">
        <label className="oc-field">
          <span>Minecraft</span>
          <select
            value={settings.selectedVersionId}
            onChange={(event) => {
              if (event.target.value === settings.selectedVersionId) return;
              updateSettings({ selectedVersionId: event.target.value });
              flashSwitch('version');
            }}
          >
            {versions.slice(0, 80).map((version) => (
              <option key={version.id} value={version.id}>
                {version.id} · {version.type}
              </option>
            ))}
          </select>
        </label>
        <label className="oc-field">
          <span>Loader</span>
          <select
            value={settings.selectedLoader}
            onChange={(event) => {
              if (event.target.value === settings.selectedLoader) return;
              updateSettings({ selectedLoader: event.target.value as LoaderId });
              flashSwitch('version');
            }}
          >
            {LOADERS.map((loader) => (
              <option key={loader.value} value={loader.value}>
                {loader.label}
              </option>
            ))}
          </select>
        </label>
        <label className="oc-field">
          <span>Profile</span>
          <select
            value={settings.selectedProfile}
            onChange={(event) => {
              if (event.target.value === settings.selectedProfile) return;
              const next = getProfile(event.target.value as typeof settings.selectedProfile);
              updateSettings({
                selectedProfile: next.id,
                ramMb: next.ramMb,
                renderDistance: next.renderDistance,
                simulationDistance: next.simulationDistance,
                maxFps: next.maxFps,
                graphics: next.graphics,
                particles: next.particles,
                entityShadows: next.entityShadows,
                clouds: next.clouds,
                bobView: next.bobView,
                mipmapLevels: next.mipmapLevels,
              });
              flashSwitch('profile');
            }}
          >
            {PERFORMANCE_PROFILES.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>
        <label className="oc-field">
          <span>Account</span>
          <select
            value={state.activeAccountId ?? ''}
            onChange={(event) => setActiveAccount(event.target.value)}
          >
            {!state.accounts.length ? <option value="">No account</option> : null}
            {state.accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} · {account.kind}
              </option>
            ))}
          </select>
        </label>
        <label className="oc-field">
          <span>Quick join</span>
          <input
            value={serverAddress}
            onChange={(event) => setServerAddress(event.target.value)}
            placeholder="play.example.net"
            spellCheck={false}
          />
        </label>
      </div>

      <div
        className={`oc-play-status${switchFlash ? ` flash-${switchFlash}` : ''}`}
        aria-live="polite"
      >
        <div
          key={`version-${settings.selectedVersionId}-${settings.selectedLoader}`}
          className="oc-play-status-item"
        >
          <span>Version</span>
          <strong>
            {selected?.id ?? settings.selectedVersionId} · {LOADER_LABEL[settings.selectedLoader]}
          </strong>
        </div>
        <div className="oc-play-status-sep" aria-hidden="true" />
        <div
          key={`profile-${settings.selectedProfile}`}
          className="oc-play-status-item"
        >
          <span>Game profile</span>
          <strong>
            {profile.name} <em>{profile.tagline}</em>
          </strong>
        </div>
      </div>

      <div className="oc-play-layout">
        <section className="oc-terminal-card" aria-label="Launch console">
          <div className="oc-terminal-head">
            <div className="oc-terminal-title">
              <span className="oc-terminal-ico">
                <Terminal size={16} />
              </span>
              <div>
                <strong>Launch console</strong>
                <span>
                  {launcher.running
                    ? `Running ${launcher.runningLabel ?? 'Minecraft'} since ${formatDateTime(launcher.startedAt)}`
                    : isDesktop
                      ? 'Live output from the Minecraft process'
                      : 'Web preview · open the Windows app to see real game output'}
                </span>
              </div>
            </div>
            <div className="oc-terminal-actions">
              <button
                type="button"
                className="oc-terminal-btn"
                onClick={() => copy(launcher.logs.map((line) => line.text).join('\n'))}
                disabled={!launcher.logs.length}
              >
                <Copy size={13} /> {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                className="oc-terminal-btn"
                onClick={() => launcher.clearLogs()}
                disabled={!launcher.logs.length}
              >
                Clear
              </button>
            </div>
          </div>

          {launcher.progress ? (
            <div className="oc-terminal-progress">
              <div className="oc-terminal-progress-top">
                <span>{launcher.progress.stage}</span>
                <b>
                  {launcher.progress.total > 0
                    ? `${Math.round((launcher.progress.current / launcher.progress.total) * 100)}%`
                    : 'working'}
                </b>
              </div>
              <div className="oc-meter">
                <i
                  className={launcher.progress.error ? 'bad' : ''}
                  style={{
                    width: `${
                      launcher.progress.total > 0
                        ? Math.min(100, Math.max(3, (launcher.progress.current / launcher.progress.total) * 100))
                        : 18
                    }%`,
                  }}
                />
              </div>
              {launcher.progress.detail ? <p>{launcher.progress.detail}</p> : null}
            </div>
          ) : null}

          <div className="oc-terminal" ref={consoleRef} tabIndex={0} aria-label="Console output">
            {launcher.logs.length === 0 ? (
              <div className="oc-term-line sys">
                <span className="oc-term-no">01</span>
                <span className="oc-term-tag">[FLX]</span>
                <span>
                  {isDesktop
                    ? 'Console ready. Launch Minecraft and every log line will appear here.'
                    : 'Console ready. The browser preview cannot start a Java process.'}
                </span>
              </div>
            ) : (
              launcher.logs.map((line, index) => (
                <div
                  key={`${line.at}-${index}`}
                  className={`oc-term-line${
                    line.stream === 'stderr' ? ' err' : line.stream === 'system' ? ' sys' : ''
                  }`}
                >
                  <span className="oc-term-no">{String(index + 1).padStart(2, '0')}</span>
                  <time>{new Date(line.at).toLocaleTimeString()}</time>
                  <span className="oc-term-tag">
                    {line.stream === 'stderr' ? '[ERR]' : line.stream === 'system' ? '[FLX]' : '[OUT]'}
                  </span>
                  <span className="oc-term-text">{line.text}</span>
                </div>
              ))
            )}
          </div>
          <div className="oc-terminal-foot">
            <span>
              <i className={launcher.running ? 'on' : ''} />
              {launcher.running ? 'Game process running' : 'Idle'}
            </span>
            <span>{launcher.logs.length} lines</span>
            <span className="grow" />
            <span>{settings.selectedVersionId} · {LOADER_LABEL[settings.selectedLoader]}</span>
          </div>
        </section>

        <aside className="oc-play-side">
          <div className="oc-side-card">
            <div className="oc-side-card-head">
              <strong>Launch check</strong>
              <span>{passed} / {checks.length} ready</span>
            </div>
            <div className="oc-check-list">
              {checks.map((check) => (
                <div key={check.label} className="oc-check-row">
                  {check.ok ? (
                    <CheckCircle2 size={15} className="ok" />
                  ) : (
                    <TriangleAlert size={15} className="warn" />
                  )}
                  <div>
                    <strong>{check.label}</strong>
                    <span>{check.detail}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="oc-side-card">
            <div className="oc-side-card-head">
              <strong>Memory</strong>
              <span>{formatMb(settings.ramMb)}</span>
            </div>
            <input
              type="range"
              className="oc-range"
              min={1024}
              max={16384}
              step={256}
              value={settings.ramMb}
              onChange={(event) =>
                updateSettings({ ramMb: Number(event.target.value), autoRam: false })
              }
              aria-label="Allocated memory"
              style={{
                ['--fill' as string]: `${((settings.ramMb - 1024) / (16384 - 1024)) * 100}%`,
              }}
            />
            <div className="oc-memory-row">
              <span>Heap</span>
              <b>{describeHeap(jvm.xmxMb)} max · {describeHeap(jvm.xmsMb)} initial</b>
            </div>
            <div className="oc-memory-row">
              <span>Profile</span>
              <b>{profile.name}</b>
            </div>
            <div className="oc-memory-row">
              <span>Boost</span>
              <b>{settings.autoBoost ? 'On' : 'Off'}</b>
            </div>
          </div>

          <div className="oc-side-card note">
            <strong>No invented numbers</strong>
            <p>
              FLX counts real log lines, memory and launch results. It never shows fake FPS or ping
              values.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
