import { useRef, useState } from 'react';
import { Download, Shirt, Trash2, Upload } from 'lucide-react';
import { SkinHead, SkinViewer } from '../components/SkinViewer';
import { Badge, Card, CardHead, Empty, PageHeader, Segmented } from '../components/ui';
import { makeUploadedSkin, validateSkinFile } from '../core/skins';
import { saveDataUrlFile } from '../lib/bridge';
import { formatDate, timeAgo } from '../lib/format';
import { useApp } from '../state/app';

export default function SkinManager() {
  const {
    skins,
    activeSkin,
    setActiveSkin,
    addSkin,
    removeSkin,
    updateSkin,
    notify,
  } = useApp();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const validation = await validateSkinFile(file);
      if (!validation.ok || !validation.dataUrl) {
        notify('bad', 'That texture cannot be used', validation.error ?? 'Unknown image error.');
        return;
      }
      const asset = makeUploadedSkin(file.name, validation.dataUrl);
      addSkin(asset);
      notify(
        'ok',
        `${asset.name} added`,
        `${validation.width}×${validation.height} texture normalised to 64×64 and set as active.`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        kicker="Skin manager"
        title="Skins"
        sub="Upload a Minecraft skin texture, keep a local library and preview every skin in real 3D before you wear it."
        actions={
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Choose a skin file"
              style={{ display: 'none' }}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (file) await upload(file);
                event.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn primary"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
            >
              <Upload size={14} /> {busy ? 'Reading texture…' : 'Upload skin'}
            </button>
          </>
        }
      />

      <div
        className="grid"
        style={{ gridTemplateColumns: 'minmax(0, 0.95fr) minmax(0, 1.15fr)', alignItems: 'start' }}
      >
        <Card glow style={{ position: 'sticky', top: 0 }}>
          <CardHead
            title={activeSkin?.name ?? 'No skin'}
            sub={
              activeSkin
                ? `${activeSkin.source === 'builtin' ? 'Original starter skin' : 'Uploaded texture'} · ${activeSkin.model === 'classic' ? 'Classic' : 'Slim'} arms`
                : 'Upload a texture to begin'
            }
            right={<Badge tone="violet">3D preview</Badge>}
          />
          <div style={{ padding: '4px 10px 0' }}>
            <SkinViewer
              skinUrl={activeSkin?.dataUrl ?? null}
              model={activeSkin?.model ?? 'classic'}
              label="Drag to rotate"
              initialYaw={16}
              initialPitch={6}
            />
          </div>
          <div className="card-body">
            <Segmented
              ariaLabel="Skin model"
              value={activeSkin?.model ?? 'classic'}
              options={[
                { value: 'classic', label: 'Classic' },
                { value: 'slim', label: 'Slim' },
              ]}
              onChange={(next) => {
                if (!activeSkin) return;
                updateSkin(activeSkin.id, { model: next });
              }}
            />
            <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
              <button
                type="button"
                className="btn ghost sm"
                disabled={!activeSkin}
                onClick={async () => {
                  if (!activeSkin) return;
                  const result = await saveDataUrlFile(
                    `${activeSkin.name.replace(/[^\w.-]+/g, '-').toLowerCase()}.png`,
                    activeSkin.dataUrl,
                  );
                  notify(
                    result.ok ? 'ok' : 'bad',
                    result.ok ? 'Skin exported' : 'Export failed',
                    result.ok ? result.detail : result.error,
                  );
                }}
              >
                <Download size={13} /> Save PNG
              </button>
              {activeSkin && activeSkin.source !== 'builtin' ? (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    removeSkin(activeSkin.id);
                    notify('info', `${activeSkin.name} removed`, 'The texture was removed from this library.');
                  }}
                >
                  <Trash2 size={13} /> Delete
                </button>
              ) : (
                <span className="tiny dim">Starter skins are always available.</span>
              )}
              <span className="grow" />
              {activeSkin ? (
                <span className="tiny dim">Added {timeAgo(activeSkin.addedAt)}</span>
              ) : null}
            </div>
          </div>
        </Card>

        <div className="stack">
          <Card>
            <CardHead
              title={
                <>
                  <Shirt size={15} style={{ color: 'var(--violet-2)' }} /> Library
                </>
              }
              sub={`${skins.length} skins · ${skins.filter((skin) => skin.source === 'builtin').length} original starters`}
            />
            <div className="card-body">
              {skins.length === 0 ? (
                <Empty icon={<Shirt size={18} />} title="No skins yet">
                  Upload a 64×64 PNG, or restore the starter skins.
                </Empty>
              ) : (
                <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(138px, 1fr))', gap: 12 }}>
                  {skins.map((skin) => (
                    <button
                      key={skin.id}
                      type="button"
                      className={`skin-tile${skin.id === activeSkin?.id ? ' on' : ''}`}
                      onClick={() => setActiveSkin(skin.id)}
                      aria-pressed={skin.id === activeSkin?.id}
                    >
                      <div
                        className="st-canvas"
                        style={{
                          display: 'grid',
                          placeItems: 'center',
                          aspectRatio: '1',
                          padding: 10,
                        }}
                      >
                        <SkinHead skinUrl={skin.dataUrl} size={96} alt={skin.name} />
                      </div>
                      <div className="st-meta">
                        <strong>{skin.name}</strong>
                        <Badge>{skin.model === 'slim' ? 'Slim' : 'Classic'}</Badge>
                        {skin.source === 'builtin' ? (
                          <Badge tone="violet">Flerix</Badge>
                        ) : (
                          <Badge>Upload</Badge>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card className="pad">
            <strong className="small">Texture rules</strong>
            <p className="tiny dim" style={{ marginTop: 6, lineHeight: 1.6 }}>
              Skins must be 64×64 (or legacy 64×32, which the client expands). Files are read
              locally with the browser image decoder and normalised to a PNG texture — nothing is
              uploaded anywhere. Maximum 2 MB. Classic and Slim (Alex) share the atlas; Slim simply
              uses 3-pixel arms, and the model can be switched on the preview card or per tile.
            </p>
          </Card>

          <Card className="pad">
            <strong className="small">How skins are applied</strong>
            <p className="tiny dim" style={{ marginTop: 6, lineHeight: 1.6 }}>
              The active texture is packed into the FLERIX resource pack when the game starts. It
              replaces Minecraft's default player textures, so offline profiles show your skin
              instead of the default Steve or Alex skin. On online servers the skin stored on your
              Microsoft profile is used. The arm shape stays the game's default, because a resource
              pack cannot change the player model.
            </p>
            <p className="tiny" style={{ color: 'var(--faint)', marginTop: 8 }}>
              Active since {activeSkin ? formatDate(activeSkin.addedAt) : '—'}
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
