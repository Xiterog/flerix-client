import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Gauge,
  LoaderCircle,
  MemoryStick,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  Badge,
  Card,
  CardHead,
  PageHeader,
  Segmented,
  Slider,
  SwitchRow,
  useCopy,
} from '../components/ui';
import { buildJvmPlan, describeHeap } from '../core/jvm';
import { checkLoaderSupport, LOADER_LABEL } from '../core/mods';
import { getProfile, OPTIMIZATION_MODS, PERFORMANCE_PROFILES } from '../core/performance';
import { formatMb, pluralize } from '../lib/format';
import { useResource } from '../lib/hooks';
import { useApp } from '../state/app';
import { useModInstaller } from '../state/useModInstaller';

export default function Performance() {
  const { state, settings, updateSettings, notify } = useApp();
  const installer = useModInstaller();
  const [copy, copied] = useCopy();

  const profile = getProfile(settings.selectedProfile);
  const jvm = buildJvmPlan({
    ramMb: settings.ramMb,
    preset: settings.autoBoost ? 'pvp' : settings.jvmPreset,
    customFlags: settings.customFlags,
  });

  const support = useResource(
    () => checkLoaderSupport(OPTIMIZATION_MODS.map((mod) => mod.slug), settings.selectedLoader),
    [settings.selectedLoader],
  );

  const enabledSlugs = useMemo(
    () => new Set(state.mods.filter((mod) => mod.enabled).map((mod) => mod.slug)),
    [state.mods],
  );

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
    notify('ok', `${next.name} profile applied`, `${next.settings.length} options queued for the next launch.`);
  };

  return (
    <>
      <PageHeader
        kicker="Performance"
        title="Performance"
        sub="Real video options, real JVM flags and real optimisation mods. FLERIX never publishes frame rates it cannot measure on your machine."
        actions={
          <>
            <span className="status-pill">
              <span className="dot" />
              {`${settings.renderDistance} chunks · ${formatMb(jvm.xmxMb)}`}
            </span>
            <Link to="/mods" className="btn ghost sm">
              <Download size={13} /> Mod library
            </Link>
          </>
        }
      />

      <Card style={{ marginBottom: 18 }}>
        <SwitchRow
          title="Automatic boost on launch"
          description={
            settings.autoBoost
              ? 'Active: every launch gets the low-pause PvP JVM plan, even if another preset is selected.'
              : 'Off: the launch uses the JVM preset selected in Settings.'
          }
          checked={settings.autoBoost}
          onChange={(next) => {
            updateSettings({ autoBoost: next });
            notify(
              next ? 'ok' : 'info',
              next ? 'Automatic boost enabled' : 'Automatic boost disabled',
              next
                ? 'Low-pause garbage collection and a larger young generation for every launch.'
                : 'Launches use the preset selected in Settings again.',
            );
          }}
        />
      </Card>

      <div className="grid auto-260" style={{ marginBottom: 18 }}>
        {PERFORMANCE_PROFILES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={`tile${settings.selectedProfile === entry.id ? ' on' : ''}`}
            onClick={() => applyProfile(entry.id)}
            aria-pressed={settings.selectedProfile === entry.id}
          >
            <div className="row" style={{ gap: 8 }}>
              <div className="tile-icon">
                <Gauge size={15} />
              </div>
              <div style={{ minWidth: 0 }}>
                <strong>{entry.name}</strong>
                <span style={{ display: 'block', marginTop: 2 }}>{entry.tagline}</span>
              </div>
            </div>
            <div className="row wrap" style={{ gap: 5, marginTop: 2 }}>
              <Badge>{`${entry.renderDistance} render`}</Badge>
              <Badge>{`${entry.simulationDistance} sim`}</Badge>
              <Badge tone="violet">{formatMb(entry.ramMb)}</Badge>
            </div>
            <span style={{ fontSize: 11.3 }}>{entry.detail}</span>
          </button>
        ))}
      </div>

      <div
        className="grid"
        style={{ gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr)', alignItems: 'start' }}
      >
        <div className="stack">
          <Card>
            <CardHead
              title="Video settings"
              sub="Written to options.txt before every launch"
              right={<Badge tone="violet">{profile.name}</Badge>}
            />
            <div className="card-body">
              <div className="grid cols-2" style={{ gap: 16 }}>
                <Slider
                  label="Render distance"
                  value={settings.renderDistance}
                  min={2}
                  max={32}
                  step={1}
                  onChange={(value) => updateSettings({ renderDistance: value })}
                  format={(value) => `${value} chunks`}
                />
                <Slider
                  label="Simulation distance"
                  value={settings.simulationDistance}
                  min={2}
                  max={32}
                  step={1}
                  onChange={(value) => updateSettings({ simulationDistance: value })}
                  format={(value) => `${value} chunks`}
                />
                <Slider
                  label="Frame rate cap"
                  value={settings.maxFps}
                  min={30}
                  max={500}
                  step={10}
                  onChange={(value) => updateSettings({ maxFps: value })}
                  format={(value) => `${value} fps`}
                  hint="A cap above your refresh rate only adds heat."
                />
                <Slider
                  label="Mipmap levels"
                  value={settings.mipmapLevels}
                  min={0}
                  max={4}
                  step={1}
                  onChange={(value) => updateSettings({ mipmapLevels: value })}
                />
              </div>

              <div className="grid cols-2" style={{ gap: 16, marginTop: 16 }}>
                <div className="field">
                  <span className="field-label">Graphics</span>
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
                <div className="field">
                  <span className="field-label">Entity distance</span>
                  <div className="row" style={{ gap: 8 }}>
                    <Badge>affects entity shadows</Badge>
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 6 }}>
                <SwitchRow
                  title="Entity shadows"
                  description="Off removes the per-entity shadow pass, which matters most in crowded fights."
                  checked={settings.entityShadows}
                  onChange={(next) => updateSettings({ entityShadows: next })}
                />
                <SwitchRow
                  title="View bobbing"
                  description="Off keeps the camera level while walking — the competitive default."
                  checked={settings.bobView}
                  onChange={(next) => updateSettings({ bobView: next })}
                />
              </div>
            </div>
          </Card>

          <Card>
            <CardHead
              title={
                <>
                  <Sparkles size={15} style={{ color: 'var(--violet-2)' }} /> Optimisation mods
                </>
              }
              sub={`Support read live from Modrinth for ${LOADER_LABEL[settings.selectedLoader]}`}
              right={
                <Badge tone="ice">
                  {`${OPTIMIZATION_MODS.filter((mod) => enabledSlugs.has(mod.slug)).length} / ${OPTIMIZATION_MODS.length}`}
                </Badge>
              }
            />
            <div className="card-body">
              {OPTIMIZATION_MODS.map((mod) => {
                const installed = enabledSlugs.has(mod.slug);
                const supported = support.data?.get(mod.slug);
                return (
                  <div key={mod.slug} className="mod-row">
                    <div className="mod-main">
                      <strong>
                        {mod.title}
                        <span className="tiny dim">{mod.role}</span>
                        {supported === false ? (
                          <Badge tone="warn">no {settings.selectedLoader} build</Badge>
                        ) : null}
                      </strong>
                      <p>{mod.detail}</p>
                    </div>
                    {installed ? (
                      <span className="row" style={{ gap: 6, flexShrink: 0 }}>
                        <CheckCircle2 size={14} style={{ color: 'var(--ok)' }} />
                        <Badge tone="ok">Active</Badge>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn subtle sm"
                        style={{ flexShrink: 0 }}
                        disabled={
                          installer.busy !== null ||
                          settings.selectedLoader === 'vanilla' ||
                          support.loading
                        }
                        onClick={() => void installer.install(mod.slug)}
                      >
                        {installer.busy === mod.slug ? (
                          <LoaderCircle size={12} className="spin" />
                        ) : (
                          <Download size={12} />
                        )}
                        Add
                      </button>
                    )}
                  </div>
                );
              })}
              <p className="tiny dim" style={{ marginTop: 12, lineHeight: 1.55 }}>
                Loader support is not hardcoded: it comes from each project's published loader list.
                Extras skipped by the author for your loader are reported instead of installed.
              </p>
            </div>
          </Card>
        </div>

        <div className="stack">
          <Card>
            <CardHead
              title={
                <>
                  <MemoryStick size={15} style={{ color: 'var(--violet-2)' }} /> Memory &amp; JVM
                </>
              }
              sub={`${describeHeap(jvm.xmxMb)} max heap · ${describeHeap(jvm.xmsMb)} initial`}
            />
            <div className="card-body">
              <Slider
                label="Allocated heap"
                value={settings.ramMb}
                min={1024}
                max={16384}
                step={256}
                onChange={(value) => updateSettings({ ramMb: value, autoRam: false })}
                format={(value) => formatMb(value)}
              />
              <div className="field" style={{ marginTop: 14 }}>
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
                  <label className="field-label" htmlFor="custom-flags">
                    Custom flags
                  </label>
                  <textarea
                    id="custom-flags"
                    className="input"
                    placeholder="-XX:+UseG1GC -XX:MaxGCPauseMillis=50"
                    value={settings.customFlags}
                    onChange={(event) => updateSettings({ customFlags: event.target.value })}
                    spellCheck={false}
                  />
                  <span className="field-hint">
                    Passed through exactly as typed, after the heap bounds.
                  </span>
                </div>
              ) : null}

              <div className="codeblock" style={{ marginTop: 12 }}>
                {jvm.flags.join(' ')}
              </div>
              <div className="row" style={{ gap: 8, marginTop: 10 }}>
                <button type="button" className="btn ghost sm" onClick={() => copy(jvm.stringified)}>
                  <Copy size={12} /> {copied ? 'Copied' : 'Copy flags'}
                </button>
              </div>
              <ul className="tiny dim" style={{ marginTop: 10, paddingLeft: 16, lineHeight: 1.6 }}>
                {jvm.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          </Card>

          <Card>
            <CardHead
              title={
                <>
                  <Cpu size={15} style={{ color: 'var(--violet-2)' }} /> Startup &amp; loading
                </>
              }
              sub={`${state.installed.length} installed version${
                state.installed.length === 1 ? '' : 's'
              }`}
            />
            <div className="card-body">
              <SwitchRow
                title="Verify every download"
                description="Checks the published SHA-1 of each library, jar and asset before it is used."
                checked={settings.verifyDownloads}
                onChange={(next) => updateSettings({ verifyDownloads: next })}
              />
              <Slider
                label="Parallel downloads"
                value={settings.downloadConcurrency}
                min={1}
                max={16}
                step={1}
                onChange={(value) => updateSettings({ downloadConcurrency: value })}
                format={(value) => `${value} at once`}
                hint="More parallel requests can finish installs sooner on fast connections."
              />
              <p className="tiny dim" style={{ marginTop: 12, lineHeight: 1.55 }}>
                Reusing an installed version never re-downloads verified files, which is the largest
                honest win for launch time.
              </p>
            </div>
          </Card>

          <Card className="pad">
            <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <div className="tile-icon">
                <ShieldCheck size={15} />
              </div>
              <div className="grow">
                <strong className="small">No invented numbers</strong>
                <p className="tiny dim" style={{ marginTop: 4, lineHeight: 1.6 }}>
                  FLERIX will not show a guessed FPS gain. Every profile changes real settings and
                  real mods; the result depends on your hardware, your world and your server.
                </p>
                <Link
                  to="/hud"
                  className="btn ghost sm"
                  style={{ marginTop: 10 }}
                >
                  Tune the HUD <ArrowRight size={12} />
                </Link>
              </div>
            </div>
          </Card>

          <Card className="pad">
            <strong className="small">
              {pluralize(state.mods.filter((mod) => mod.enabled).length, 'mod')} enabled
            </strong>
            <p className="tiny dim" style={{ marginTop: 6, lineHeight: 1.6 }}>
              Enabled mods must match {LOADER_LABEL[settings.selectedLoader]}. The pre-flight check on
              the Play page flags any mismatch before a launch.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
