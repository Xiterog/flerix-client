import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutGrid, Play, Settings, Square, UserRound, X, Zap } from 'lucide-react';
import { Badge, Segmented, SwitchRow } from './ui';
import { LogoMark } from './Logo';
import { getProfile, PERFORMANCE_PROFILES } from '../core/performance';
import { LOADER_LABEL } from '../core/mods';
import type { HudElementId } from '../core/types';
import { useApp } from '../state/app';
import { useLauncher } from '../state/launcher';

const HUD_LABEL: Record<HudElementId, string> = {
  keystrokes: 'Keystrokes',
  cps: 'CPS',
  fps: 'FPS',
  ping: 'Ping',
  armor: 'Armor',
  potions: 'Potions',
  coords: 'Coords',
  direction: 'Direction',
  combo: 'Combo',
  reach: 'Reach',
  crosshair: 'Crosshair',
  blockOverlay: 'Block overlay',
  sprint: 'Sprint',
  sneak: 'Sneak',
  perspective: 'Perspective',
  zoom: 'Zoom',
};

const QUICK_MODULES: HudElementId[] = ['keystrokes', 'cps', 'fps', 'ping', 'coords', 'armor'];

export function ClientMenu({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { settings, updateSettings, activeHud, updateHudElement, notify } = useApp();
  const launcher = useLauncher();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const applyProfile = (id: typeof settings.selectedProfile) => {
    const next = getProfile(id);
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
      autoRam: false,
    });
    notify('ok', `${next.name} applied`, `${next.settings.length} options queued for the next launch.`);
  };

  return (
    <div
      className="client-menu-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="client-menu" role="dialog" aria-modal="true" aria-label="FLERIX client menu">
        <div className="cm-head">
          <LogoMark size={26} />
          <div className="cm-title">
            <strong>FLERIX CLIENT</strong>
            <span>Client menu · Right Shift</span>
          </div>
          <span className="grow" />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close client menu">
            <X size={15} />
          </button>
        </div>

        <div className="cm-body">
          <div className="cm-status">
            <Badge tone={launcher.running ? 'ok' : 'violet'}>
              {launcher.running ? 'Game running' : 'Idle'}
            </Badge>
            <span className="tiny dim mono">
              {launcher.running
                ? (launcher.runningLabel ?? 'Minecraft')
                : `${settings.selectedVersionId} · ${LOADER_LABEL[settings.selectedLoader]}`}
            </span>
            <span className="grow" />
            {launcher.progress && !launcher.progress.done ? (
              <span className="tiny dim">{launcher.progress.stage}</span>
            ) : null}
          </div>

          <div className="row wrap" style={{ gap: 7 }}>
            <button
              type="button"
              className={`btn ${launcher.running ? 'ghost' : 'primary'} sm`}
              disabled={!settings.selectedVersionId}
              onClick={() => {
                void (launcher.running ? launcher.stop() : launcher.launch());
              }}
            >
              {launcher.running ? <Square size={12} /> : <Play size={12} />}
              {launcher.running ? 'Stop' : 'Play'}
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                navigate('/hud');
                onClose();
              }}
            >
              <LayoutGrid size={12} /> HUD editor
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                navigate('/accounts');
                onClose();
              }}
            >
              <UserRound size={12} /> Accounts
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                navigate('/settings');
                onClose();
              }}
            >
              <Settings size={12} /> Settings
            </button>
          </div>

          <div className="cm-section">
            <span className="cm-label">
              <Zap size={11} /> Automatic boost
            </span>
            <SwitchRow
              title="Boost every launch"
              description="Low-pause garbage collection and a larger young generation."
              checked={settings.autoBoost}
              onChange={(next) => updateSettings({ autoBoost: next })}
            />
          </div>

          <div className="cm-section">
            <span className="cm-label">Performance profile</span>
            <Segmented
              ariaLabel="Performance profile"
              value={settings.selectedProfile}
              options={PERFORMANCE_PROFILES.map((profile) => ({
                value: profile.id,
                label: profile.name,
              }))}
              onChange={applyProfile}
            />
          </div>

          <div className="cm-section">
            <span className="cm-label">HUD modules</span>
            <div className="cm-grid">
              {QUICK_MODULES.map((id) => {
                const element = activeHud?.elements.find((entry) => entry.id === id);
                const enabled = Boolean(element?.enabled);
                return (
                  <button
                    key={id}
                    type="button"
                    className={`cm-toggle${enabled ? ' on' : ''}`}
                    onClick={() =>
                      updateHudElement(id, { enabled: !enabled })
                    }
                    aria-pressed={enabled}
                  >
                    <span>{HUD_LABEL[id]}</span>
                    <span className="dot" />
                  </button>
                );
              })}
            </div>
          </div>

          <p className="tiny" style={{ color: 'var(--faint)', lineHeight: 1.6 }}>
            This client menu is part of the launcher and opens anywhere with Right Shift. The HUD
            overlay drawn inside the running game is rendered by the companion mod; the layout this
            menu edits is the same JSON the HUD editor exports.
          </p>
        </div>
      </div>
    </div>
  );
}
