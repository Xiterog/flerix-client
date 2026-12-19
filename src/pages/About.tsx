import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Boxes,
  Cpu,
  Fingerprint,
  Info,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Badge, Card, CardHead, PageHeader } from '../components/ui';
import { isDesktop, openExternal } from '../lib/bridge';
import { useApp } from '../state/app';

const DATA_SOURCES = [
  {
    name: 'Mojang piston meta',
    purpose: 'Every Minecraft version, its Java requirement and its download manifest.',
    href: 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json',
  },
  {
    name: 'Mojang launcher content',
    purpose: 'Patch notes and release news shown on the home dashboard.',
    href: 'https://launchercontent.mojang.com/v2/javaPatchNotes.json',
  },
  {
    name: 'Modrinth',
    purpose: 'Mod search, versions, loaders, dependencies and downloads.',
    href: 'https://api.modrinth.com/v2',
  },
  {
    name: 'Fabric meta',
    purpose: 'Loader builds published for each Minecraft version.',
    href: 'https://meta.fabricmc.net/v2',
  },
];

const FOUNDATIONS = [
  { name: 'Electron', purpose: 'Windows host: windows, IPC, encrypted secret storage.' },
  { name: 'React', purpose: 'The interface, state and routing.' },
  { name: 'Vite', purpose: 'Renderer build and development server.' },
  { name: 'TypeScript', purpose: 'Strict typing across the renderer and the host.' },
  { name: 'Lucide', purpose: 'Icon set used across the navigation and controls.' },
];

export default function About() {
  const { state } = useApp();

  return (
    <>
      <PageHeader
        kicker="About"
        title="FLERIX CLIENT"
        sub="A premium Minecraft: Java Edition launcher and PvP client for Windows. Play better. Play faster."
        actions={
          <span className="status-pill">
            <span className="dot" />
            1.0.6
          </span>
        }
      />

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', alignItems: 'start' }}>
        <div className="stack">
          <Card glow>
            <CardHead
              title="What this build is"
              sub="And what it deliberately is not"
              right={<Badge tone="violet">{isDesktop ? 'Windows host' : 'Web build'}</Badge>}
            />
            <div className="card-body">
              <p className="small" style={{ color: 'var(--text-2)', lineHeight: 1.7 }}>
                FLERIX CLIENT is a complete Windows launcher: it reads Mojang's real version index,
                downloads and verifies client jars, libraries, natives and assets, resolves Fabric
                and Forge profiles, writes Minecraft's own <span className="mono">options.txt</span>,
                and starts the game with a real, tuned JVM command line.
              </p>
              <p className="small" style={{ color: 'var(--muted)', lineHeight: 1.7, marginTop: 10 }}>
                It also browses Modrinth for mods and resolves dependencies against the version and
                loader you selected. Nothing on these pages shows invented numbers: no fake FPS
                counter, no simulated ping, no fabricated download.
              </p>
              <div className="grid cols-2" style={{ gap: 10, marginTop: 14 }}>
                {[
                  { icon: Layers, title: 'Real versions', body: 'Read live from Mojang meta' },
                  { icon: Boxes, title: 'Real mods', body: 'Modrinth files and dependencies' },
                  { icon: Cpu, title: 'Real JVM flags', body: 'Heap bounds and GC presets' },
                  { icon: Fingerprint, title: 'Real accounts', body: 'Microsoft OAuth and offline UUIDs' },
                ].map((entry) => (
                  <div
                    key={entry.title}
                    className="row"
                    style={{
                      gap: 10,
                      padding: 11,
                      borderRadius: 12,
                      border: '1px solid var(--line)',
                      background: 'rgba(255,255,255,0.022)',
                    }}
                  >
                    <entry.icon size={15} style={{ color: 'var(--violet-2)', flexShrink: 0 }} />
                    <div>
                      <strong className="tiny" style={{ display: 'block', fontWeight: 600 }}>
                        {entry.title}
                      </strong>
                      <span className="tiny dim">{entry.body}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="Live data sources" sub="Every network call the client makes" />
            <div className="card-body">
              <div className="list">
                {DATA_SOURCES.map((source) => (
                  <div key={source.name} className="list-row">
                    <div className="row-main">
                      <strong>{source.name}</strong>
                      <span>{source.purpose}</span>
                    </div>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => void openExternal(source.href)}
                    >
                      <ArrowUpRight size={12} /> Open
                    </button>
                  </div>
                ))}
              </div>
              <p className="tiny dim" style={{ marginTop: 12, lineHeight: 1.6 }}>
                Metadata responses are cached briefly in memory. There is no telemetry, no analytics
                and no account service of our own: nothing is uploaded anywhere.
              </p>
            </div>
          </Card>

          <Card>
            <CardHead title="Built with" sub="Open-source foundations" />
            <div className="card-body">
              <div className="grid auto-260" style={{ gap: 10 }}>
                {FOUNDATIONS.map((entry) => (
                  <div
                    key={entry.name}
                    style={{
                      padding: 11,
                      borderRadius: 12,
                      border: '1px solid var(--line)',
                      background: 'rgba(255,255,255,0.02)',
                    }}
                  >
                    <strong className="small">{entry.name}</strong>
                    <p className="tiny dim" style={{ marginTop: 3, lineHeight: 1.5 }}>
                      {entry.purpose}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>

        <div className="stack">
          <Card>
            <CardHead
              title={
                <>
                  <Info size={15} style={{ color: 'var(--violet-2)' }} /> This installation
                </>
              }
              sub="Local, inspectable state"
            />
            <div className="card-body">
              <div className="list">
                <div className="list-row">
                  <div className="row-main">
                    <strong>Accounts</strong>
                    <span>Stored locally; Microsoft tokens are encrypted by the host</span>
                  </div>
                  <Badge>{state.accounts.length}</Badge>
                </div>
                <div className="list-row">
                  <div className="row-main">
                    <strong>Skins</strong>
                    <span>Original starter skins plus your uploads</span>
                  </div>
                  <Badge>{state.skins.length}</Badge>
                </div>
                <div className="list-row">
                  <div className="row-main">
                    <strong>Mods</strong>
                    <span>Modrinth projects tracked in this profile</span>
                  </div>
                  <Badge>{state.mods.length}</Badge>
                </div>
                <div className="list-row">
                  <div className="row-main">
                    <strong>Modpacks</strong>
                    <span>Saved and importable packs</span>
                  </div>
                  <Badge>{state.modpacks.length}</Badge>
                </div>
                <div className="list-row">
                  <div className="row-main">
                    <strong>HUD layouts</strong>
                    <span>Exported as JSON for the overlay module</span>
                  </div>
                  <Badge>{state.hudLayouts.length}</Badge>
                </div>
                <div className="list-row">
                  <div className="row-main">
                    <strong>Sessions</strong>
                    <span>Real measured launch durations</span>
                  </div>
                  <Badge>{state.sessions.length}</Badge>
                </div>
              </div>
            </div>
          </Card>

          <Card className="pad">
            <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <div className="tile-icon">
                <ShieldCheck size={15} />
              </div>
              <div className="grow">
                <strong className="small">Licensing and fair play</strong>
                <p className="tiny dim" style={{ marginTop: 5, lineHeight: 1.65 }}>
                  FLERIX does not bypass authentication, does not modify game files that grant an
                  unfair advantage on servers that forbid it, and respects every mod's licence.
                  Running mods on servers is your responsibility and theirs.
                </p>
              </div>
            </div>
          </Card>

          <Card className="pad">
            <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <div className="tile-icon">
                <Sparkles size={15} />
              </div>
              <div className="grow">
                <strong className="small">Not affiliated with Mojang</strong>
                <p className="tiny dim" style={{ marginTop: 5, lineHeight: 1.65 }}>
                  FLERIX CLIENT is an independent project. Minecraft is a trademark of Mojang
                  Studios. No Mojang or Microsoft branding, assets or artwork are used or copied.
                </p>
              </div>
            </div>
          </Card>

          <Card className="pad">
            <strong className="small">Requirements</strong>
            <p className="tiny dim" style={{ marginTop: 6, lineHeight: 1.7 }}>
              Windows 10 or 11, 64-bit. FLERIX detects the Java runtimes on the machine —
              JAVA_HOME, the registry, Mojang's runtime folder and its own — and shows the version
              each Minecraft release requires, so a mismatch is visible before a launch. Nothing here
              is a promise about frame rate.
            </p>
            <Link to="/settings" className="btn ghost sm" style={{ marginTop: 10 }}>
              Open settings
            </Link>
          </Card>
        </div>
      </div>
    </>
  );
}
