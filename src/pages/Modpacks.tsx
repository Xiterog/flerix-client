import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  CheckCircle2,
  FileJson,
  PackageOpen,
  Plus,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { Badge, Card, CardHead, Empty, Modal } from '../components/ui';
import { MarketplacePage } from '../components/MarketplacePage';
import {
  createModpack,
  downloadedModpack,
  downloadedModpackId,
  exportModpack,
  importModpack,
} from '../core/modpacks';
import { LOADER_LABEL } from '../core/mods';
import { formatBytes, formatDate, formatMb, pluralize } from '../lib/format';
import { isDesktop, saveTextFile, scanModpacks } from '../lib/bridge';
import { useApp } from '../state/app';

export default function Modpacks() {
  const {
    state,
    settings,
    saveModpack,
    deleteModpack,
    applyModpack,
    notify,
  } = useApp();

  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [raw, setRaw] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Older builds installed Modrinth packs without saving a Modpacks entry.
  // Read the instance folders once so those packs appear in the list too.
  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;
    const gameDir =
      settings.gameDirMode === 'custom' && settings.customGameDir
        ? settings.customGameDir
        : null;
    scanModpacks({ gameDir })
      .then((scanned) => {
        if (cancelled) return;
        const known = new Set(state.modpacks.map((pack) => pack.id));
        for (const item of scanned) {
          const id = item.projectId
            ? downloadedModpackId(item.projectId)
            : `recovered_${item.instanceId.replace(/[^\w-]/g, '_')}`;
          if (known.has(id)) continue;
          known.add(id);
          const pack = downloadedModpack({
            projectId: item.projectId ?? `recovered_${item.instanceId}`,
            slug: item.slug ?? 'modpack',
            name: item.name ?? `${item.gameVersion} ${LOADER_LABEL[item.loader]} modpack`,
            description: item.description ?? 'Recovered from mods already installed on this PC.',
            gameVersion: item.gameVersion,
            loader: item.loader,
            ramMb: settings.ramMb,
            versionNumber: item.versionNumber ?? '',
            iconUrl: item.iconUrl,
            mods: item.mods,
          });
          pack.id = id;
          pack.createdAt = item.installedAt;
          saveModpack(pack);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Run once when the page opens; a scan is only needed for missing entries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enabledMods = useMemo(
    () => state.mods.filter((mod) => mod.enabled),
    [state.mods],
  );
  const modBytes = state.mods.reduce((total, mod) => total + (mod.sizeBytes ?? 0), 0);

  const create = () => {
    if (!enabledMods.length) {
      notify('warn', 'Nothing to save', 'Enable at least one mod before creating a modpack.');
      return;
    }
    const pack = createModpack({
      name: name || `${settings.selectedVersionId} ${LOADER_LABEL[settings.selectedLoader]}`,
      description,
      gameVersion: settings.selectedVersionId,
      loader: settings.selectedLoader,
      ramMb: settings.ramMb,
      mods: enabledMods,
    });
    saveModpack(pack);
    setCreateOpen(false);
    setName('');
    setDescription('');
    notify('ok', `${pack.name} created`, `${pluralize(pack.mods.length, 'mod')} · ${pack.gameVersion}`);
  };

  const runImport = (text: string) => {
    const result = importModpack(text);
    if (!result.pack) {
      setImportError(result.error);
      return;
    }
    saveModpack(result.pack);
    setImportOpen(false);
    setRaw('');
    setImportError(null);
    notify(
      'ok',
      `${result.pack.name} imported`,
      `${pluralize(result.pack.mods.length, 'mod')}${
        result.skipped ? ` · ${result.skipped} entries skipped` : ''
      }`,
    );
  };

  return (
    <>
      <MarketplacePage kind="modpack" />

      <Card style={{ marginBottom: 18 }}>
        <CardHead
          title="Current build"
          sub={`${settings.selectedVersionId || 'No version'} · ${LOADER_LABEL[settings.selectedLoader]} · ${formatMb(settings.ramMb)}`}
          right={<Badge tone="violet">{pluralize(enabledMods.length, 'mod')} enabled</Badge>}
        />
        <div className="card-body">
          <div className="row wrap" style={{ gap: 8 }}>
            <Badge>{`${state.mods.length} in library`}</Badge>
            <Badge>{formatBytes(modBytes)} total</Badge>
            <Badge tone="ice">{pluralize(state.modpacks.length, 'modpack')} saved</Badge>
            <span className="grow" />
            <button
              type="button"
              className="btn subtle sm"
              onClick={() => setCreateOpen(true)}
              disabled={!enabledMods.length}
            >
              <Plus size={13} /> Save this build
            </button>
          </div>
          {enabledMods.length ? (
            <div className="row wrap" style={{ gap: 6, marginTop: 12 }}>
              {enabledMods.slice(0, 12).map((mod) => (
                <span key={mod.projectId} className="chip">
                  {mod.title}
                </span>
              ))}
              {enabledMods.length > 12 ? (
                <span className="chip">+{enabledMods.length - 12}</span>
              ) : null}
            </div>
          ) : (
            <p className="tiny dim" style={{ marginTop: 10 }}>
              Enable mods on the Mods page, then save them here as a pack.
            </p>
          )}
        </div>
      </Card>

      {state.modpacks.length === 0 ? (
        <Card className="pad">
          <Empty
            icon={<PackageOpen size={18} />}
            title="No modpacks saved"
            action={
              <button
                type="button"
                className="btn subtle sm"
                onClick={() => setCreateOpen(true)}
              >
                Create the first one
              </button>
            }
          >
            A modpack records the enabled mods, the Minecraft version, the loader and the heap.
          </Empty>
        </Card>
      ) : (
        <div className="grid auto-340">
          {state.modpacks.map((pack) => (
            <Card key={pack.id} hoverable>
              <CardHead
                icon={
                  <span className="pack-mark" aria-hidden="true">
                    {pack.name.trim().slice(0, 1).toUpperCase() || 'M'}
                  </span>
                }
                title={pack.name}
                sub={
                  <span className="mono">
                    {pack.gameVersion} · {LOADER_LABEL[pack.loader]} · {formatMb(pack.ramMb)}
                  </span>
                }
                right={
                  <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                    {pack.source === 'modrinth' ? <Badge tone="ice">Downloaded</Badge> : null}
                    <Badge>{pluralize(pack.mods.length, 'mod')}</Badge>
                  </div>
                }
              />
              <div className="card-body">
                <p
                  className="tiny dim"
                  style={{
                    minHeight: 34,
                    lineHeight: 1.55,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {pack.description || 'No description.'}
                  {pack.versionNumber ? ` · ${pack.versionNumber}` : ''}
                </p>
                <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
                  {pack.mods.slice(0, 4).map((mod) => (
                    <span key={mod.projectId} className="chip">
                      {mod.title}
                    </span>
                  ))}
                  {pack.mods.length > 4 ? <span className="chip">+{pack.mods.length - 4}</span> : null}
                </div>
                <p className="tiny" style={{ color: 'var(--faint)', marginTop: 10 }}>
                  {pack.source === 'modrinth' ? 'Downloaded' : 'Saved'} {formatDate(pack.createdAt)}
                </p>
                <div className="row wrap" style={{ gap: 7, marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn subtle sm"
                    onClick={() => {
                      const applied = applyModpack(pack.id);
                      notify(
                        'ok',
                        `${pack.name} applied`,
                        `${pluralize(applied, 'mod')} merged · version and loader switched`,
                      );
                    }}
                  >
                    <CheckCircle2 size={13} /> Apply
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={async () => {
                      const result = await saveTextFile(
                        `${pack.name.replace(/[^\w.-]+/g, '-').toLowerCase()}.flerix.json`,
                        exportModpack(pack),
                      );
                      notify(
                        result.ok ? 'ok' : 'bad',
                        result.ok ? 'Modpack exported' : 'Export failed',
                        result.ok ? result.detail : result.error,
                      );
                    }}
                  >
                    <ArrowDownToLine size={13} /> Export
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm icon"
                    aria-label={`Delete ${pack.name}`}
                    title="Delete"
                    onClick={() => {
                      deleteModpack(pack.id);
                      notify('info', `${pack.name} deleted`);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New modpack"
        description={`Saves ${pluralize(enabledMods.length, 'enabled mod')} with ${settings.selectedVersionId} and ${LOADER_LABEL[settings.selectedLoader]}.`}
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn primary" onClick={create}>
              <Plus size={14} /> Create
            </button>
          </>
        }
      >
        <div className="stack" style={{ gap: 14 }}>
          <div className="field">
            <label className="field-label" htmlFor="pack-name">
              Name
            </label>
            <input
              id="pack-name"
              className="input"
              placeholder={`${settings.selectedVersionId} ${LOADER_LABEL[settings.selectedLoader]}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="pack-description">
              Description
            </label>
            <textarea
              id="pack-description"
              className="input"
              placeholder="What is this pack for?"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={240}
              style={{ fontFamily: 'var(--font-body)', fontSize: 13 }}
            />
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            <Badge tone="violet">{settings.selectedVersionId}</Badge>
            <Badge>{LOADER_LABEL[settings.selectedLoader]}</Badge>
            <Badge>{formatMb(settings.ramMb)}</Badge>
            <Badge tone="ok">{pluralize(enabledMods.length, 'mod')}</Badge>
          </div>
        </div>
      </Modal>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import a modpack"
        description="Reads a FLERIX .flerix.json export, validates every entry and adds it to the library."
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => setImportOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={!raw.trim()}
              onClick={() => runImport(raw)}
            >
              <Upload size={14} /> Import
            </button>
          </>
        }
      >
        <div className="stack" style={{ gap: 12 }}>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            aria-label="Choose a modpack file"
            style={{ display: 'none' }}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const text = await file.text();
              setRaw(text);
              runImport(text);
              event.target.value = '';
            }}
          />
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => fileRef.current?.click()}
            >
              <FileJson size={13} /> Choose file
            </button>
            <span className="tiny dim">or paste the JSON below</span>
          </div>
          <div className="field">
            <textarea
              className="input"
              placeholder='{ "flerix": "flerix-modpack", … }'
              value={raw}
              onChange={(event) => {
                setRaw(event.target.value);
                setImportError(null);
              }}
              style={{ minHeight: 180 }}
              spellCheck={false}
            />
          </div>
          {importError ? (
            <div className="row" style={{ gap: 8, color: 'var(--bad)' }}>
              <TriangleAlert size={14} />
              <span className="tiny">{importError}</span>
            </div>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
