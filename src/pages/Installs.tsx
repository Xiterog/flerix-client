import { Download, TriangleAlert } from 'lucide-react';
import { Badge, Card, CardHead, Empty, PageHeader } from '../components/ui';
import { LOADER_LABEL } from '../core/mods';
import { isDesktop } from '../lib/bridge';
import { useApp } from '../state/app';
import { useInstalls } from '../state/installs';

export default function Installs() {
  const { state } = useApp();
  const { jobs, clearJob } = useInstalls();

  const active = Object.entries(jobs);
  const installed = state.installed;

  return (
    <>
      <PageHeader
        kicker="Install progress"
        title="Installs"
        sub="Watch every Minecraft version download as it happens. Progress is tracked here even if you leave the Versions page."
        actions={
          <span className="status-pill">
            <span className="dot" />
            {`${installed.length} installed`}
          </span>
        }
      />

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)', alignItems: 'start' }}>
        <Card>
          <CardHead
            title="Active installs"
            sub={active.length ? `${active.length} running` : 'Nothing downloading right now'}
          />
          <div className="card-body">
            {active.length === 0 ? (
              <Empty icon={<Download size={18} />} title="No active installs">
                Start one from the Versions page.
              </Empty>
            ) : (
              <div className="stack" style={{ gap: 14 }}>
                {active.map(([versionId, job]) => (
                  <div key={versionId} className="stack" style={{ gap: 6 }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <strong className="mono" style={{ fontSize: 12.5 }}>
                        {versionId}
                      </strong>
                      <span className="tiny dim">
                        {job.done
                          ? job.error
                            ? 'Failed'
                            : 'Done'
                          : job.total > 0
                            ? `${Math.round((job.current / job.total) * 100)}%`
                            : 'Working'}
                      </span>
                    </div>
                    <div className="meter">
                      <div
                        className={`meter-fill${job.error ? ' bad' : ''}`}
                        style={{
                          width: `${job.total > 0 ? (job.current / job.total) * 100 : 12}%`,
                        }}
                      />
                    </div>
                    <p className="tiny dim" style={{ margin: 0 }}>
                      {job.stage}
                      {job.detail ? ` · ${job.detail}` : ''}
                      {job.error ? ` — ${job.error}` : ''}
                    </p>
                    {job.done ? (
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={() => clearJob(versionId)}
                      >
                        Dismiss
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHead title="Installed" sub={`${installed.length} on disk`} />
          <div className="card-body">
            {installed.length === 0 ? (
              <Empty icon={<Download size={18} />} title="Nothing installed yet">
                Install a version to give it its own folder, libraries and assets.
              </Empty>
            ) : (
              <div className="list">
                {installed.map((entry) => (
                  <div key={entry.id} className="list-row">
                    <div className="row-main">
                      <strong className="mono" style={{ fontSize: 12.5 }}>
                        {entry.versionId}
                      </strong>
                      <span>
                        {LOADER_LABEL[entry.loader]} · installed{' '}
                        {new Date(entry.installedAt).toLocaleDateString()}
                      </span>
                    </div>
                    {entry.versionId === state.settings.selectedVersionId ? (
                      <Badge tone="violet">Selected</Badge>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      {!isDesktop ? (
        <Card className="pad" style={{ marginTop: 18 }}>
          <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
            <TriangleAlert size={16} style={{ color: 'var(--bad)', flex: 'none', marginTop: 2 }} />
            <div>
              <strong className="small">The Windows host is required</strong>
              <p className="tiny dim" style={{ marginTop: 4, lineHeight: 1.6 }}>
                Installing a version downloads libraries, natives and assets to disk, which this
                browser panel cannot do. Open FLERIX CLIENT on Windows to install.
              </p>
            </div>
          </div>
        </Card>
      ) : null}
    </>
  );
}