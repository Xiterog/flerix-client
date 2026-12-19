import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Download,
  LoaderCircle,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Badge, Card, CardHead, Empty, Toggle } from '../components/ui';
import { MarketplacePage } from '../components/MarketplacePage';
import { checkLoaderSupport, LOADER_LABEL, planModInstall } from '../core/mods';
import { OPTIMIZATION_MODS } from '../core/performance';
import { formatBytes } from '../lib/format';
import { useResource } from '../lib/hooks';
import { installMod, isDesktop, openExternal } from '../lib/bridge';
import { useApp } from '../state/app';
import type { ModEntry } from '../core/types';

export default function Mods() {
  const { state, settings, addMod, updateMod, removeMod, notify } = useApp();
  const [busy, setBusy] = useState<string | null>(null);

  const loader = settings.selectedLoader;
  const gameVersion = settings.selectedVersionId;

  const support = useResource(
    () => checkLoaderSupport(OPTIMIZATION_MODS.map((mod) => mod.slug), loader),
    [loader],
  );

  const installedSlugs = useMemo(
    () => new Set(state.mods.map((mod) => mod.slug)),
    [state.mods],
  );

  const addFromPlan = async (slug: string) => {
    if (busy) return;
    setBusy(slug);
    try {
      const plan = await planModInstall(
        slug,
        gameVersion || '1.21.8',
        loader === 'vanilla' ? 'fabric' : loader,
      );

      const installed: ModEntry[] = [];
      for (const step of plan.steps) {
        const result = await installMod({
          url: step.url,
          fileName: step.fileName,
          sha1: step.sha1,
          projectSlug: step.slug,
        });
        if (!result.ok) {
          notify('bad', `${step.title} could not be added`, result.error);
          return;
        }
        const entry: ModEntry = {
          projectId: step.projectId,
          slug: step.slug,
          title: step.title,
          description: step.description,
          author: '',
          iconUrl: step.iconUrl,
          categories: step.categories,
          downloads: step.downloads,
          versionId: step.versionId,
          versionNumber: step.versionNumber,
          fileName: step.fileName,
          url: step.url,
          sha1: step.sha1,
          sizeBytes: step.sizeBytes,
          enabled: true,
          loaders: step.loaders,
          gameVersions: step.gameVersions,
          installedAt: new Date().toISOString(),
        };
        addMod(entry);
        installed.push(entry);
      }

      notify(
        'ok',
        `${plan.rootTitle} added`,
        `${
          installed.length === 1 ? 'Single file' : `${installed.length} files including dependencies`
        } · ${
          isDesktop ? 'written to the instance mods folder' : 'downloaded through the browser'
        }`,
      );
      for (const warning of plan.warnings.slice(0, 2)) {
        notify('warn', 'Dependency note', warning);
      }
    } catch (error) {
      notify(
        'bad',
        'Could not add this mod',
        error instanceof Error ? error.message : 'Modrinth returned an unexpected response.',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <MarketplacePage kind="mod" />

      <div className="mkt-extra-grid">
        <Card>
          <CardHead
            title={
              <>
                <ShieldCheck size={15} style={{ color: 'var(--violet-2)' }} /> Installed mods
              </>
            }
            sub={`${state.mods.length} tracked · ${
              isDesktop ? 'written to the instance mods folder' : 'saved as browser downloads'
            }`}
          />
          <div className="card-body">
            {state.mods.length === 0 ? (
              <Empty icon={<Boxes size={18} />} title="No mods yet">
                Add something from the marketplace, or install the optimisation stack.
              </Empty>
            ) : (
              <div>
                {state.mods.map((mod) => (
                  <div key={mod.projectId} className="mod-row">
                    {mod.iconUrl ? (
                      <img className="mod-icon" src={mod.iconUrl} alt="" loading="lazy" />
                    ) : (
                      <div className="tile-icon" style={{ flexShrink: 0 }}>
                        <Boxes size={14} />
                      </div>
                    )}
                    <div className="mod-main">
                      <strong>
                        {mod.title}
                        <span className="mono tiny dim">{mod.versionNumber}</span>
                      </strong>
                      <p>{mod.description}</p>
                      <div className="row wrap" style={{ gap: 5, marginTop: 5 }}>
                        {mod.loaders.slice(0, 3).map((entry) => (
                          <Badge key={entry}>{entry}</Badge>
                        ))}
                        <span className="tiny dim">
                          {mod.fileName}
                          {mod.sizeBytes ? ` · ${formatBytes(mod.sizeBytes)}` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn ghost sm icon"
                        aria-label={`Open ${mod.title} on Modrinth`}
                        title="Open on Modrinth"
                        onClick={() =>
                          void openExternal(`https://modrinth.com/mod/${mod.slug}`)
                        }
                      >
                        <ArrowUpRight size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn ghost sm icon"
                        aria-label={`Remove ${mod.title}`}
                        title="Remove"
                        onClick={() => {
                          removeMod(mod.projectId);
                          notify(
                            'info',
                            `${mod.title} removed`,
                            'The entry was removed from this profile.',
                          );
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                      <Toggle
                        checked={mod.enabled}
                        onChange={(next) => updateMod(mod.projectId, { enabled: next })}
                        label={`Enable ${mod.title}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHead
            title="Optimisation stack"
            sub={`Support checked live for ${LOADER_LABEL[loader]}`}
          />
          <div className="card-body">
            {OPTIMIZATION_MODS.map((mod) => {
              const installed = installedSlugs.has(mod.slug);
              const supported = support.data?.get(mod.slug);
              return (
                <div key={mod.slug} className="mod-row">
                  <div className="mod-main">
                    <strong>
                      {mod.title}
                      {supported === false ? (
                        <Badge tone="warn">No {loader} build</Badge>
                      ) : null}
                      {installed ? <Badge tone="ok">Installed</Badge> : null}
                    </strong>
                    <p>
                      <span style={{ color: 'var(--text-2)' }}>{mod.role}. </span>
                      {mod.detail}
                    </p>
                  </div>
                  {installed ? (
                    <CheckCircle2 size={15} style={{ color: 'var(--ok)', flexShrink: 0 }} />
                  ) : (
                    <button
                      type="button"
                      className="btn ghost sm"
                      disabled={busy !== null || support.loading || loader === 'vanilla'}
                      onClick={() => void addFromPlan(mod.slug)}
                      title={
                        support.data?.get(mod.slug) === false
                          ? `No ${loader} build published`
                          : 'Add with dependencies'
                      }
                    >
                      {busy === mod.slug ? (
                        <LoaderCircle size={12} className="spin" />
                      ) : (
                        <Download size={12} />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
            <p className="tiny dim" style={{ marginTop: 12, lineHeight: 1.55 }}>
              Support is read from each project&apos;s real loader list on Modrinth, never guessed.
              Sodium and Lithium cover Fabric and NeoForge; Forge builds appear only where the
              author publishes them.
            </p>
          </div>
        </Card>
      </div>
    </>
  );
}
