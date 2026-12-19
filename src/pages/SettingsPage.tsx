import { useState } from 'react';
import {
  Cpu,
  FolderOpen,
  Gamepad2,
  MessageCircle,
  Monitor,
  Palette,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import {
  Badge,
  Card,
  CardHead,
  Modal,
  PageHeader,
  Segmented,
  Slider,
  SwitchRow,
  useCopy,
} from '../components/ui';
import { buildJvmPlan, describeHeap } from '../core/jvm';
import { chooseFolder, isDesktop } from '../lib/bridge';
import { formatMb } from '../lib/format';
import { useSystem } from '../lib/hooks';
import { useApp } from '../state/app';
import { DISCORD_APPLICATION_ID } from '../core/discord';

type Tab = 'video' | 'controls' | 'audio' | 'java' | 'launcher' | 'appearance';

const TABS: Array<{ id: Tab; label: string; icon: typeof Monitor }> = [
  { id: 'video', label: 'Video', icon: Monitor },
  { id: 'controls', label: 'Controls', icon: Gamepad2 },
  { id: 'audio', label: 'Audio', icon: Volume2 },
  { id: 'java', label: 'Java & memory', icon: Cpu },
  { id: 'launcher', label: 'Launcher', icon: Settings2 },
  { id: 'appearance', label: 'Appearance', icon: Palette },
];

export default function SettingsPage() {
  const { settings, updateSettings, notify, resetAll } = useApp();
  const system = useSystem();
  const [tab, setTab] = useState<Tab>('video');
  const [resetOpen, setResetOpen] = useState(false);
  const [copy, copied] = useCopy();

  const jvm = buildJvmPlan({
    ramMb: settings.ramMb,
    preset: settings.jvmPreset,
    customFlags: settings.customFlags,
  });

  return (
    <>
      <PageHeader
        kicker="Configuration"
        title="Settings"
        sub="Every option on this page is used for real: video, controls and audio are written into Minecraft's options.txt, while Java and memory shape the launch command."
        actions={
          <>
            <span className="status-pill">
              <span className="dot" />
              {settings.selectedVersionId || 'No version'}
            </span>
            <button type="button" className="btn ghost sm" onClick={() => setResetOpen(true)}>
              <RotateCcw size={13} /> Reset client
            </button>
          </>
        }
      />

      <div className="tabs" role="tablist" aria-label="Settings sections">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            className={`tab${tab === entry.id ? ' on' : ''}`}
            onClick={() => setTab(entry.id)}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <entry.icon size={14} />
              {entry.label}
            </span>
          </button>
        ))}
      </div>

      {tab === 'video' ? (
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', alignItems: 'start' }}>
          <div className="stack">
            <Card>
              <CardHead
                title="Window"
                sub="Applied on the command line and in options.txt"
                right={<Badge tone="violet">{settings.fullscreen ? 'Fullscreen' : 'Windowed'}</Badge>}
              />
              <div className="card-body">
                <div className="grid cols-2" style={{ gap: 14 }}>
                  <div className="field">
                    <label className="field-label" htmlFor="res-width">
                      Width
                    </label>
                    <input
                      id="res-width"
                      className="input mono"
                      type="number"
                      min={640}
                      max={7680}
                      step={10}
                      value={settings.resolutionWidth}
                      onChange={(event) =>
                        updateSettings({ resolutionWidth: Number(event.target.value) || 1280 })
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="res-height">
                      Height
                    </label>
                    <input
                      id="res-height"
                      className="input mono"
                      type="number"
                      min={480}
                      max={4320}
                      step={10}
                      value={settings.resolutionHeight}
                      onChange={(event) =>
                        updateSettings({ resolutionHeight: Number(event.target.value) || 720 })
                      }
                    />
                  </div>
                </div>
                <SwitchRow
                  title="Start fullscreen"
                  description="Writes fullscreen:true before the game starts."
                  checked={settings.fullscreen}
                  onChange={(next) => updateSettings({ fullscreen: next })}
                />
                <div className="field" style={{ marginTop: 14 }}>
                  <span className="field-label">GUI scale</span>
                  <Segmented
                    ariaLabel="GUI scale"
                    value={String(settings.guiScale)}
                    options={[
                      { value: '0', label: 'Auto' },
                      { value: '1', label: '1' },
                      { value: '2', label: '2' },
                      { value: '3', label: '3' },
                      { value: '4', label: '4' },
                    ]}
                    onChange={(value) => updateSettings({ guiScale: Number(value) })}
                  />
                </div>
              </div>
            </Card>

            <Card>
              <CardHead title="Graphics" sub="Written into options.txt" />
              <div className="card-body">
                <div className="grid cols-2" style={{ gap: 16 }}>
                  <div className="field">
                    <span className="field-label">Graphics mode</span>
                    <Segmented
                      ariaLabel="Graphics mode"
                      value={settings.graphics}
                      options={[
                        { value: 'fast', label: 'Fast' },
                        { value: 'fancy', label: 'Fancy' },
                        { value: 'fabulous', label: 'Fabulous' },
                      ]}
                      onChange={(value) => updateSettings({ graphics: value })}
                    />
                  </div>
                  <div className="field">
                    <span className="field-label">Particles</span>
                    <Segmented
                      ariaLabel="Particles"
                      value={settings.particles}
                      options={[
                        { value: 'minimal', label: 'Minimal' },
                        { value: 'decreased', label: 'Decreased' },
                        { value: 'all', label: 'All' },
                      ]}
                      onChange={(value) => updateSettings({ particles: value })}
                    />
                  </div>
                  <div className="field">
                    <span className="field-label">Clouds</span>
                    <Segmented
                      ariaLabel="Clouds"
                      value={settings.clouds}
                      options={[
                        { value: 'off', label: 'Off' },
                        { value: 'fast', label: 'Fast' },
                        { value: 'fancy', label: 'Fancy' },
                      ]}
                      onChange={(value) => updateSettings({ clouds: value })}
                    />
                  </div>
                  <Slider
                    label="Mipmap levels"
                    value={settings.mipmapLevels}
                    min={0}
                    max={4}
                    onChange={(value) => updateSettings({ mipmapLevels: value })}
                  />
                </div>
                <div style={{ marginTop: 8 }}>
                  <SwitchRow
                    title="Entity shadows"
                    checked={settings.entityShadows}
                    onChange={(next) => updateSettings({ entityShadows: next })}
                  />
                  <SwitchRow
                    title="View bobbing"
                    checked={settings.bobView}
                    onChange={(next) => updateSettings({ bobView: next })}
                  />
                </div>
              </div>
            </Card>
          </div>

          <div className="stack">
            <Card>
              <CardHead title="Distance & frame cap" sub="The three settings that matter most" />
              <div className="card-body">
                <Slider
                  label="Render distance"
                  value={settings.renderDistance}
                  min={2}
                  max={32}
                  onChange={(value) => updateSettings({ renderDistance: value })}
                  format={(value) => `${value} chunks`}
                />
                <Slider
                  label="Simulation distance"
                  value={settings.simulationDistance}
                  min={2}
                  max={32}
                  onChange={(value) => updateSettings({ simulationDistance: value })}
                  format={(value) => `${value} chunks`}
                  hint="Controls how far entities and block updates are simulated."
                />
                <Slider
                  label="Frame rate cap"
                  value={settings.maxFps}
                  min={30}
                  max={500}
                  step={10}
                  onChange={(value) => updateSettings({ maxFps: value })}
                  format={(value) => `${value} fps`}
                />
              </div>
            </Card>

            <Card className="pad">
              <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                <div className="tile-icon">
                  <Monitor size={15} />
                </div>
                <div className="grow">
                  <strong className="small">{system.data?.os ?? 'Windows'} · {system.data?.arch ?? 'x64'}</strong>
                  <p className="tiny dim" style={{ marginTop: 4, lineHeight: 1.6 }}>
                    {system.data
                      ? `${system.data.cpus} logical processors${
                          system.data.totalRamMb
                            ? ` · ${formatMb(system.data.totalRamMb)} total memory`
                            : ''
                        }`
                      : 'Reading this machine…'}
                  </p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'controls' ? (
        <div className="grid split-grid">
          <Card>
            <CardHead title="Mouse" sub="Written into options.txt" />
            <div className="card-body">
              <Slider
                label="Sensitivity"
                value={settings.mouseSensitivity}
                min={0}
                max={200}
                step={1}
                onChange={(value) => updateSettings({ mouseSensitivity: value })}
                format={(value) => `${value}%`}
                hint="100% is Minecraft's default sensitivity."
              />
              <SwitchRow
                title="Raw input"
                description="Reads the mouse directly instead of through the cursor, so aim stays 1:1."
                checked={settings.rawInput}
                onChange={(next) => updateSettings({ rawInput: next })}
              />
              <SwitchRow
                title="Invert mouse"
                checked={settings.invertMouse}
                onChange={(next) => updateSettings({ invertMouse: next })}
              />
              <SwitchRow
                title="Auto jump"
                checked={settings.autoJump}
                onChange={(next) => updateSettings({ autoJump: next })}
              />
            </div>
          </Card>

          <div className="stack">
            <Card className="pad">
              <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                <div className="tile-icon">
                  <Gamepad2 size={15} />
                </div>
                <div className="grow">
                  <strong className="small">Keybinds</strong>
                  <p className="tiny dim" style={{ marginTop: 4, lineHeight: 1.65 }}>
                    Movement and combat keybinds belong to Minecraft's own options screen, where every
                    key is validated by the game. FLERIX writes the mouse and movement options above
                    and leaves the bindings alone, so nothing can be silently remapped.
                  </p>
                </div>
              </div>
            </Card>

            <Card className="pad">
              <strong className="small">HUD modules</strong>
              <p className="tiny dim" style={{ marginTop: 5, lineHeight: 1.65 }}>
                Keystrokes, CPS, ping and the rest are placed in the HUD editor, not here. Layouts are
                exported as JSON for the overlay module.
              </p>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'audio' ? (
        <div className="grid split-grid">
          <Card>
            <CardHead title="Volume" sub="Written into options.txt" />
            <div className="card-body">
              <Slider
                label="Master volume"
                value={settings.masterVolume}
                min={0}
                max={100}
                onChange={(value) => updateSettings({ masterVolume: value })}
                format={(value) => `${value}%`}
              />
              <Slider
                label="Music volume"
                value={settings.musicVolume}
                min={0}
                max={100}
                onChange={(value) => updateSettings({ musicVolume: value })}
                format={(value) => `${value}%`}
                hint="Set music to 0 for competitive play and keep the game sounds intact."
              />
            </div>
          </Card>
          <Card className="pad">
            <strong className="small">Game sounds</strong>
            <p className="tiny dim" style={{ marginTop: 6, lineHeight: 1.65 }}>
              Per-category volumes (blocks, hostile mobs, players) stay in Minecraft's own sound
              settings. Only the master and music levels are managed here, so FLERIX cannot quietly
              mute something you rely on in a fight.
            </p>
          </Card>
        </div>
      ) : null}

      {tab === 'java' ? (
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', alignItems: 'start' }}>
          <div className="stack">
            <Card>
              <CardHead
                title="Runtime"
                sub={`${describeHeap(jvm.xmxMb)} max heap · ${describeHeap(jvm.xmsMb)} initial`}
                right={<Badge tone="violet">{settings.jvmPreset}</Badge>}
              />
              <div className="card-body">
                <div className="field" style={{ marginBottom: 14 }}>
                  <span className="field-label">Java executable</span>
                  <div className="row" style={{ gap: 8 }}>
                    <input
                      className="input mono"
                      placeholder="Auto-detect"
                      value={settings.javaPath}
                      onChange={(event) => updateSettings({ javaPath: event.target.value })}
                      spellCheck={false}
                      aria-label="Java executable"
                    />
                    <button
                      type="button"
                      className="btn ghost icon"
                      aria-label="Browse for Java"
                      disabled={!isDesktop}
                      onClick={async () => {
                        const path = await chooseFolder('java');
                        if (path) updateSettings({ javaPath: path });
                      }}
                    >
                      <FolderOpen size={14} />
                    </button>
                  </div>
                  <span className="field-hint">
                    {system.data?.java.length
                      ? `Detected: ${system.data.java
                          .map((entry) => entry.version ?? entry.path)
                          .slice(0, 3)
                          .join(', ')}`
                      : "The host scans JAVA_HOME, the registry and Mojang's runtime folder."}
                  </span>
                </div>

                <div className="field" style={{ marginBottom: 14 }}>
                  <span className="field-label">Game directory</span>
                  <div className="row" style={{ gap: 8 }}>
                    <input
                      className="input mono"
                      placeholder="Default: %APPDATA%\.flerix"
                      value={settings.customGameDir}
                      onChange={(event) =>
                        updateSettings({
                          customGameDir: event.target.value,
                          gameDirMode: event.target.value ? 'custom' : 'default',
                        })
                      }
                      spellCheck={false}
                      aria-label="Game directory"
                    />
                    <button
                      type="button"
                      className="btn ghost icon"
                      aria-label="Browse for a game directory"
                      disabled={!isDesktop}
                      onClick={async () => {
                        const path = await chooseFolder('game');
                        if (path) updateSettings({ customGameDir: path, gameDirMode: 'custom' });
                      }}
                    >
                      <FolderOpen size={14} />
                    </button>
                  </div>
                </div>

                <Slider
                  label="Allocated heap"
                  value={settings.ramMb}
                  min={1024}
                  max={16384}
                  step={256}
                  onChange={(value) => updateSettings({ ramMb: value, autoRam: false })}
                  format={(value) => formatMb(value)}
                />

                <div style={{ marginTop: 14 }}>
                  <SwitchRow
                    title="Automatic boost on launch"
                    description="Applies the low-pause PvP JVM plan to every launch automatically."
                    checked={settings.autoBoost}
                    onChange={(next) => updateSettings({ autoBoost: next })}
                  />
                  <SwitchRow
                    title="Game boost while playing"
                    description="On Windows, raises the Java process to high priority when the game starts. It never promises a frame-rate number."
                    checked={settings.gameBoost}
                    onChange={(next) => updateSettings({ gameBoost: next })}
                  />
                </div>

                <div className="field" style={{ marginTop: 12 }}>
                  <span className="field-label">Flag preset</span>
                  <Segmented
                    ariaLabel="JVM preset"
                    value={settings.jvmPreset}
                    options={[
                      { value: 'aikar', label: 'Aikar G1' },
                      { value: 'pvp', label: 'Low pause' },
                      { value: 'custom', label: 'Custom' },
                    ]}
                    onChange={(value) => updateSettings({ jvmPreset: value })}
                  />
                </div>

                {settings.jvmPreset === 'custom' ? (
                  <div className="field" style={{ marginTop: 12 }}>
                    <label className="field-label" htmlFor="jvm-flags">
                      Custom JVM flags
                    </label>
                    <textarea
                      id="jvm-flags"
                      className="input"
                      placeholder="-XX:+UseG1GC -XX:MaxGCPauseMillis=50"
                      value={settings.customFlags}
                      onChange={(event) => updateSettings({ customFlags: event.target.value })}
                      spellCheck={false}
                    />
                  </div>
                ) : null}
              </div>
            </Card>

            <Card>
              <CardHead title="Downloads" sub="How installs fetch files" />
              <div className="card-body">
                <Slider
                  label="Parallel downloads"
                  value={settings.downloadConcurrency}
                  min={1}
                  max={16}
                  onChange={(value) => updateSettings({ downloadConcurrency: value })}
                  format={(value) => `${value} at once`}
                />
                <SwitchRow
                  title="Verify SHA-1 for every file"
                  description="Rejects any library, jar or asset whose hash does not match."
                  checked={settings.verifyDownloads}
                  onChange={(next) => updateSettings({ verifyDownloads: next })}
                />
              </div>
            </Card>
          </div>

          <div className="stack">
            <Card>
              <CardHead
                title={
                  <>
                    <Cpu size={15} style={{ color: 'var(--violet-2)' }} /> Launch command
                  </>
                }
                sub="Generated from the settings on this page"
                right={
                  <button type="button" className="btn ghost sm" onClick={() => copy(jvm.stringified)}>
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                }
              />
              <div className="card-body">
                <div className="codeblock">{jvm.flags.join(' ')}</div>
                <ul className="tiny dim" style={{ marginTop: 10, paddingLeft: 16, lineHeight: 1.65 }}>
                  {jvm.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                  <li>Heap is clamped between 512 MB and 32 GB and rounded to 256 MB steps.</li>
                </ul>
              </div>
            </Card>

            <Card className="pad">
              <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                <div className="tile-icon">
                  <ShieldCheck size={15} />
                </div>
                <div className="grow">
                  <strong className="small">Why these flags</strong>
                  <p className="tiny dim" style={{ marginTop: 4, lineHeight: 1.65 }}>
                    A tuned young generation and a bounded pause target reduce stutter from garbage
                    collection. They cannot create performance the hardware does not have, and FLERIX
                    will not claim otherwise.
                  </p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'launcher' ? (
        <div className="grid split-grid">
          <Card>
            <CardHead title="Behaviour" sub="Applies to this installation" />
            <div className="card-body">
              <SwitchRow
                title="Keep the launcher open while playing"
                description="Turn off to close FLERIX when the game starts."
                checked={settings.keepLauncherOpen}
                onChange={(next) => updateSettings({ keepLauncherOpen: next })}
              />
              <SwitchRow
                title="Reopen after the game exits"
                description="Only applies when the launcher closes on launch."
                checked={settings.reopenOnExit}
                onChange={(next) => updateSettings({ reopenOnExit: next })}
              />
              <SwitchRow
                title="Show snapshots in pickers"
                checked={settings.showSnapshots}
                onChange={(next) => updateSettings({ showSnapshots: next })}
              />
            </div>
          </Card>

          <div className="stack">
            <Card className="pad">
              <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                <div className="tile-icon">
                  <MessageCircle size={15} />
                </div>
                <div className="grow">
                  <strong className="small">Discord presence</strong>
                  <p className="tiny dim" style={{ marginTop: 4, lineHeight: 1.65 }}>
                    Presence is built into the launcher: it starts automatically, follows the
                    version, loader and game session, and retries whenever Discord opens after
                    FLERIX. Nothing here needs configuring.{
                      DISCORD_APPLICATION_ID
                        ? ' This build carries its Discord application ID in code.'
                        : ' This build has no Discord application ID compiled in yet, so Discord cannot show it.'
                    }
                  </p>
                </div>
              </div>
            </Card>
            <Card className="pad">
              <strong className="small">Where state lives</strong>
              <p className="tiny dim" style={{ marginTop: 5, lineHeight: 1.65 }}>
                Accounts, skins, mods, layouts, modpacks and session history are stored in this
                installation's local storage. Microsoft tokens are the only secret, and the host
                encrypts them before touching disk.
              </p>
            </Card>
            <Card className="pad">
              <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                <div className="tile-icon">
                  <RotateCcw size={15} />
                </div>
                <div className="grow">
                  <strong className="small">Reset</strong>
                  <p className="tiny dim" style={{ marginTop: 4, lineHeight: 1.65 }}>
                    Reset clears accounts, skins, mods, layouts, modpacks, installed records and
                    session history from this installation. Downloaded game files are not touched.
                  </p>
                  <button
                    type="button"
                    className="btn danger sm"
                    style={{ marginTop: 10 }}
                    onClick={() => setResetOpen(true)}
                  >
                    <RotateCcw size={12} /> Reset client
                  </button>
                </div>
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'appearance' ? (
        <div className="grid split-grid">
          <Card>
            <CardHead
              title="Theme"
              sub="The FLX monochrome theme: black surfaces with silver and white highlights"
              right={<Badge tone="violet">FLX Dark</Badge>}
            />
            <div className="card-body">
              <p className="tiny dim" style={{ lineHeight: 1.6 }}>
                FLX CLIENT uses one theme across every page: black and charcoal surfaces, silver
                borders and bright white accents. It is always on.
              </p>
              <div style={{ marginTop: 8 }}>
                <SwitchRow
                  title="Motion and transitions"
                  description="Turn off for a still interface with no page or hover animation."
                  checked={settings.animations}
                  onChange={(next) => updateSettings({ animations: next })}
                />
              </div>
            </div>
          </Card>

          <Card className="pad">
            <strong className="small">Typography</strong>
            <p className="tiny dim" style={{ marginTop: 6, lineHeight: 1.7 }}>
              Space Grotesk for display, Inter for body copy and JetBrains Mono for figures and
              identifiers. All three are loaded from Google Fonts when the machine is online, with
              system fallbacks otherwise.
            </p>
            <div className="row" style={{ gap: 8, marginTop: 12 }}>
              <Badge tone="violet">Space Grotesk</Badge>
              <Badge>Inter</Badge>
              <Badge tone="ice">JetBrains Mono</Badge>
            </div>
          </Card>
        </div>
      ) : null}

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset this client?"
        description="Accounts, skins, mods, layouts, modpacks and session history in this installation are cleared. Downloaded game files stay on disk."
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => setResetOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                resetAll();
                setResetOpen(false);
                notify('info', 'Client reset', 'Every local record was cleared and the defaults restored.');
              }}
            >
              <RotateCcw size={14} /> Reset everything
            </button>
          </>
        }
      >
        <p className="small" style={{ color: 'var(--muted)', lineHeight: 1.65 }}>
          This cannot be undone. Export any modpack or HUD layout you want to keep first — both
          export as plain JSON files.
        </p>
      </Modal>
    </>
  );
}
