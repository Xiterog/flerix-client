import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  CloudUpload,
  Download,
  ExternalLink,
  LoaderCircle,
  Palette,
  RefreshCw,
  Search,
  Shirt,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import { SkinHead, SkinViewer } from '../components/SkinViewer';
import { Badge, Empty } from '../components/ui';
import { makeUploadedSkin, validateSkinFile } from '../core/skins';
import { LOADER_LABEL } from '../core/mods';
import {
  applyMinecraftSkin,
  fetchMinecraftProfile,
  isDesktop,
  openExternal,
  saveDataUrlFile,
} from '../lib/bridge';
import { useDebounced } from '../lib/hooks';
import { formatDate, timeAgo } from '../lib/format';
import { useApp } from '../state/app';
import type { SkinAsset } from '../core/types';

type WardrobeTab = 'skins' | 'cosmetics';

interface CatalogSkin {
  id: string;
  name: string;
  by?: string | null;
  render?: string | null;
  picture?: string | null;
  png: string;
  arms?: 'classic' | 'slim' | string;
  category?: string | null;
  downloads?: number;
  likes?: number;
  page?: string | null;
}

interface CatalogResponse {
  skins?: CatalogSkin[];
  pages?: number;
  total?: number;
}

interface PreviewSkin {
  item: CatalogSkin;
  dataUrl: string;
  model: 'classic' | 'slim';
}

const CATALOG_URL = 'https://mosaicary.com/api/skins';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The skin image could not be read.'));
    reader.readAsDataURL(blob);
  });
}

function sourceLabel(skin: SkinAsset): string {
  if (skin.source === 'builtin') return 'FLX starter';
  if (skin.id.startsWith('community-')) return 'Community';
  if (skin.source === 'account') return 'Account';
  return 'Upload';
}

export default function Wardrobe() {
  const {
    skins,
    activeSkin,
    setActiveSkin,
    addSkin,
    removeSkin,
    updateSkin,
    activeAccount,
    markSkinApplied,
    settings,
    notify,
  } = useApp();

  const [tab] = useState<WardrobeTab>('skins');
  const [applyBusy, setApplyBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query, 420);
  const [sort, setSort] = useState<'popular' | 'new' | 'downloads'>('popular');
  const [arms, setArms] = useState<'all' | 'classic' | 'slim'>('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<CatalogSkin[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewSkin | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPage(1);
    setItems([]);
  }, [debouncedQuery, sort, arms]);

  useEffect(() => {
    if (tab !== 'skins') return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      size: '64',
      sort,
      per: '12',
      page: String(page),
    });
    if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
    if (arms !== 'all') params.set('arms', arms);
    setLoading(true);
    setError(null);
    fetch(`${CATALOG_URL}?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Skin catalogue returned ${response.status}.`);
        return (await response.json()) as CatalogResponse;
      })
      .then((data) => {
        const list = Array.isArray(data.skins) ? data.skins : [];
        setItems((current) => (page === 1 ? list : [...current, ...list]));
        setPages(Number(data.pages) || 1);
        setTotal(typeof data.total === 'number' ? data.total : null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : 'The skin catalogue could not be reached.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [tab, debouncedQuery, sort, arms, page, reloadKey]);

  const uploadedCount = useMemo(
    () => skins.filter((skin) => skin.source !== 'builtin').length,
    [skins],
  );

  const upload = async (file: File) => {
    setUploadBusy(true);
    try {
      const validation = await validateSkinFile(file);
      if (!validation.ok || !validation.dataUrl) {
        notify('bad', 'That texture cannot be used', validation.error ?? 'Unknown image error.');
        return;
      }
      const asset = makeUploadedSkin(file.name, validation.dataUrl);
      addSkin(asset);
      setPreview(null);
      notify(
        'ok',
        `${asset.name} added`,
        `${validation.width}×${validation.height} texture normalised to 64×64 and set as active.`,
      );
    } finally {
      setUploadBusy(false);
    }
  };

  const loadCatalogSkin = async (item: CatalogSkin): Promise<PreviewSkin> => {
    const response = await fetch(item.png);
    if (!response.ok) throw new Error(`The skin file returned ${response.status}.`);
    const blob = await response.blob();
    return {
      item,
      dataUrl: await blobToDataUrl(blob),
      model: item.arms === 'slim' ? 'slim' : 'classic',
    };
  };

  const previewCatalog = async (item: CatalogSkin) => {
    if (busyId) return;
    setBusyId(`preview:${item.id}`);
    try {
      const next = await loadCatalogSkin(item);
      setPreview(next);
    } catch (reason) {
      notify(
        'bad',
        'Skin preview failed',
        reason instanceof Error ? reason.message : 'The skin file could not be loaded.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const wearCatalog = async (item: CatalogSkin, known?: PreviewSkin) => {
    if (busyId) return;
    const existing = skins.find((skin) => skin.id === `community-${item.id}`);
    if (existing) {
      setActiveSkin(existing.id);
      setPreview(null);
      notify('ok', `${existing.name} applied`, `${existing.model === 'slim' ? 'Slim' : 'Classic'} model · now active.`);
      return;
    }
    setBusyId(`wear:${item.id}`);
    try {
      const loaded = known ?? (await loadCatalogSkin(item));
      const asset: SkinAsset = {
        id: `community-${item.id}`,
        name: (item.name || 'Community skin').slice(0, 40),
        model: loaded.model,
        source: 'account',
        dataUrl: loaded.dataUrl,
        addedAt: new Date().toISOString(),
      };
      addSkin(asset);
      setPreview(null);
      notify(
        'ok',
        `${asset.name} added`,
        `Saved to your library · ${loaded.model === 'slim' ? 'Slim' : 'Classic'} model · now active.`,
      );
    } catch (reason) {
      notify(
        'bad',
        'Could not add this skin',
        reason instanceof Error ? reason.message : 'The skin file could not be loaded.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const shown = preview ?? (activeSkin ? { dataUrl: activeSkin.dataUrl, model: activeSkin.model } : null);
  const shownName = preview ? preview.item.name || 'Community skin' : activeSkin?.name ?? 'No skin selected';
  const shownModel = preview ? preview.model : activeSkin?.model ?? 'classic';
  const shownSub = preview
    ? `Community skin${preview.item.by ? ` by ${preview.item.by}` : ''}`
    : activeSkin
      ? `${sourceLabel(activeSkin)} · ${activeSkin.model === 'slim' ? 'Slim (Alex)' : 'Classic (Steve)'}`
      : 'Pick a skin from the library or catalogue';

  const canUploadSkin = isDesktop && activeAccount?.kind === 'microsoft';
  const skinIsApplied = Boolean(
    activeAccount?.kind === 'microsoft' &&
      activeSkin &&
      activeAccount.appliedSkinId === activeSkin.id,
  );

  const applySkin = async () => {
    if (!activeSkin) return;
    if (!activeAccount) {
      notify('warn', 'No account selected', 'Choose an account on the Accounts page first.');
      return;
    }
    if (activeAccount.kind !== 'microsoft') {
      notify(
        'warn',
        'Microsoft account required',
        'Offline accounts have no Mojang profile. Their skin is used locally when FLX launches the game.',
      );
      return;
    }
    if (!isDesktop) {
      notify('warn', 'Desktop host required', 'Skin upload runs in the FLERIX Windows app.');
      return;
    }
    setApplyBusy(true);
    setApplyError(null);
    const result = await applyMinecraftSkin({
      accountId: activeAccount.id,
      accountKind: activeAccount.kind,
      dataUrl: activeSkin.dataUrl,
      model: activeSkin.model,
    });
    setApplyBusy(false);
    if (!result.ok) {
      setApplyError(result.error);
      notify('bad', 'Skin not applied', result.error);
      return;
    }
    markSkinApplied(activeAccount.id, activeSkin.id);
    notify(
      'ok',
      'Skin applied to Minecraft',
      `${result.profile.name} now uses ${activeSkin.name} (${result.profile.variant === 'slim' ? 'Slim' : 'Classic'}).`,
    );
  };

  const refreshFromAccount = async () => {
    if (!activeAccount) {
      notify('warn', 'No account selected', 'Choose an account on the Accounts page first.');
      return;
    }
    if (activeAccount.kind !== 'microsoft') {
      notify('warn', 'Microsoft account required', 'Offline accounts have no Mojang profile skin.');
      return;
    }
    if (!isDesktop) {
      notify('warn', 'Desktop host required', 'Profile skin loading runs in the FLERIX Windows app.');
      return;
    }
    setRefreshBusy(true);
    setApplyError(null);
    const result = await fetchMinecraftProfile({
      accountId: activeAccount.id,
      accountKind: activeAccount.kind,
    });
    setRefreshBusy(false);
    if (!result.ok) {
      setApplyError(result.error);
      notify('bad', 'Skin refresh failed', result.error);
      return;
    }
    if (!result.profile.skinDataUrl) {
      notify('warn', 'No skin on profile', `${result.profile.name} has no active skin on Mojang.`);
      return;
    }
    const accountSkinId = `account-${activeAccount.id}`;
    const existing = skins.find((skin) => skin.id === accountSkinId);
    const addedAt = new Date().toISOString();
    if (existing) {
      updateSkin(accountSkinId, {
        dataUrl: result.profile.skinDataUrl,
        model: result.profile.variant,
        name: `${result.profile.name} · Minecraft skin`,
        addedAt,
      });
      setActiveSkin(accountSkinId);
    } else {
      addSkin({
        id: accountSkinId,
        name: `${result.profile.name} · Minecraft skin`,
        model: result.profile.variant,
        source: 'account',
        dataUrl: result.profile.skinDataUrl,
        addedAt,
      });
    }
    markSkinApplied(activeAccount.id, accountSkinId);
    notify(
      'ok',
      'Skin loaded from Minecraft profile',
      `${result.profile.name} · ${result.profile.variant === 'slim' ? 'Slim (Alex)' : 'Classic (Steve)'} model.`,
    );
  };

  const download = async () => {
    if (!shown) return;
    const result = await saveDataUrlFile(
      `${shownName.replace(/[^\w.-]+/g, '-').toLowerCase()}.png`,
      shown.dataUrl,
    );
    notify(
      result.ok ? 'ok' : 'bad',
      result.ok ? 'Skin saved' : 'Could not save the skin',
      result.ok ? result.detail : result.error,
    );
  };

  return (
    <div className="oc-wardrobe">
      <div className="oc-page-head">
        <div>
          <h1>Wardrobe</h1>
          <p>Wear your own skins or pick a new look from the community catalogue.</p>
        </div>
        <div className="oc-page-head-actions">
          <div className="oc-inline-search wide">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search skins"
              aria-label="Search community skins"
              spellCheck={false}
              disabled={tab !== 'skins'}
            />
          </div>
          <button
            type="button"
            className="oc-ghost-btn"
            onClick={() => void openExternal('https://namemc.com/minecraft-skins')}
          >
            <ExternalLink size={14} /> NameMC
          </button>
          <button
            type="button"
            className="oc-blue-btn"
            onClick={() => fileRef.current?.click()}
            disabled={uploadBusy}
          >
            {uploadBusy ? <LoaderCircle size={14} className="spin" /> : <Upload size={14} />}
            {uploadBusy ? 'Reading…' : 'Upload skin'}
          </button>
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
        </div>
      </div>

      <div className="oc-wardrobe-tabs">
        <div className="oc-pill-tabs" role="tablist" aria-label="Wardrobe sections">
          <span role="tab" aria-selected className="oc-pill-tab on">
            <Shirt size={14} /> Skins
          </span>
          <Link to="/cosmetics" role="tab" aria-selected={false} className="oc-pill-tab">
            <Palette size={14} /> Cosmetics
          </Link>
        </div>
        {tab === 'skins' ? (
          <div className="oc-wardrobe-filters">
            <select
              className="oc-select"
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              aria-label="Sort community skins"
            >
              <option value="popular">Popular</option>
              <option value="new">Newest</option>
              <option value="downloads">Most downloaded</option>
            </select>
            <select
              className="oc-select"
              value={arms}
              onChange={(event) => setArms(event.target.value as typeof arms)}
              aria-label="Arm model"
            >
              <option value="all">All models</option>
              <option value="classic">Classic</option>
              <option value="slim">Slim</option>
            </select>
          </div>
        ) : null}
      </div>

      {tab === 'cosmetics' ? (
        <div className="oc-cosmetics-layout">
          <div className="oc-preview-card">
            <div className="oc-preview-head">
              <div>
                <strong>{activeSkin?.name ?? 'No skin selected'}</strong>
                <span>
                  {activeSkin
                    ? `${sourceLabel(activeSkin)} · ${activeSkin.model === 'slim' ? 'Slim' : 'Classic'} arms`
                    : 'Add a skin to preview it'}
                </span>
              </div>
              <Badge tone="violet">3D preview</Badge>
            </div>
            <div className="oc-preview-stage">
              <SkinViewer
                skinUrl={activeSkin?.dataUrl ?? null}
                model={activeSkin?.model ?? 'classic'}
                label="Drag to rotate"
                initialYaw={18}
                initialPitch={5}
              />
            </div>
            <div className="oc-preview-foot">
              <span className="tiny dim">Added {activeSkin ? formatDate(activeSkin.addedAt) : '—'}</span>
              <span className="grow" />
              <button type="button" className="oc-ghost-btn" disabled={!activeSkin} onClick={() => void download()}>
                <Download size={13} /> Save PNG
              </button>
            </div>
          </div>

          <div className="oc-cosmetics-cards">
            <div className="oc-glass-card">
              <h3>Cape</h3>
              <p>
                A cape belongs to your Minecraft account. FLX shows the cape your account owns and
                never invents one. Open your official profile to change it.
              </p>
              <button
                type="button"
                className="oc-ghost-btn"
                onClick={() => void openExternal('https://www.minecraft.net/en-us/msaprofile/mygames')}
              >
                <ExternalLink size={13} /> Open Minecraft profile
              </button>
            </div>
            <div className="oc-glass-card">
              <h3>Account identity</h3>
              <div className="oc-identity">
                <span className="oc-account-avatar">
                  {activeSkin ? (
                    <SkinHead skinUrl={activeSkin.dataUrl} size={34} alt="" />
                  ) : (
                    <UserRound size={15} />
                  )}
                </span>
                <div>
                  <strong>{activeAccount?.name ?? 'No account'}</strong>
                  <span className="mono">
                    {activeAccount?.uuid ?? 'Sign in to link an account'}
                  </span>
                </div>
              </div>
              <p className="tiny dim">Skins are packed into the instance resource pack at launch.</p>
            </div>
            <div className="oc-glass-card">
              <h3>Look and feel</h3>
              <div className="oc-badge-row">
                <Badge tone="violet">Deep blue</Badge>
                <Badge>{LOADER_LABEL[settings.selectedLoader]}</Badge>
                <Badge tone="ice">Dark theme</Badge>
              </div>
              <p>One theme across every page: dark navy glass, blue actions and soft light.</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="oc-wardrobe-layout">
          <section className="oc-wardrobe-main">
            <div className="oc-library-block">
              <div className="oc-block-head">
                <div>
                  <strong>My skins</strong>
                  <span>
                    {skins.length} saved · {skins.filter((skin) => skin.source === 'builtin').length} FLX starters ·{' '}
                    {uploadedCount} added
                  </span>
                </div>
                <button
                  type="button"
                  className="oc-ghost-btn sm"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploadBusy}
                >
                  <Upload size={13} /> Upload
                </button>
              </div>
              {skins.length === 0 ? (
                <Empty icon={<Shirt size={18} />} title="No skins yet">
                  Upload a 64×64 PNG or pick a community skin below.
                </Empty>
              ) : (
                <div className="oc-skin-grid">
                  {skins.map((skin, index) => {
                    const active = skin.id === activeSkin?.id && !preview;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        className={`oc-skin-tile${active ? ' on' : ''}`}
                        style={{ ['--stagger' as string]: `${Math.min(index, 8) * 0.04}s` }}
                        onClick={() => {
                          setPreview(null);
                          setActiveSkin(skin.id);
                        }}
                        aria-pressed={active}
                        title={`Wear ${skin.name}`}
                      >
                        <span className="oc-skin-face">
                          <SkinHead skinUrl={skin.dataUrl} size={72} alt={skin.name} />
                        </span>
                        <span className="oc-skin-tile-meta">
                          <strong>{skin.name}</strong>
                          <small>{skin.model === 'slim' ? 'Slim' : 'Classic'} · added {timeAgo(skin.addedAt)}</small>
                        </span>
                        <span className={`oc-skin-tag${skin.source === 'builtin' ? ' starter' : ''}`}>
                          {skin.source === 'builtin' ? 'FLX' : sourceLabel(skin)}
                        </span>
                        {active ? (
                          <span className="oc-skin-check">
                            <Check size={11} /> Wearing
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="oc-library-block">
              <div className="oc-block-head">
                <div>
                  <strong>Community skins</strong>
                  <span>
                    {total !== null ? `${total.toLocaleString('en-US')} skins` : 'Live catalogue'} · public
                    skins from Mosaicary
                  </span>
                </div>
                <span className="oc-catalog-page">
                  Page {page} / {pages}
                </span>
              </div>

              {error ? (
                <div className="oc-empty-panel">
                  <strong>Catalogue unavailable</strong>
                  <span>{error}</span>
                  <button type="button" className="oc-ghost-btn sm" onClick={() => setReloadKey((value) => value + 1)}>
                    Retry
                  </button>
                </div>
              ) : loading && items.length === 0 ? (
                <div className="oc-catalog-grid">
                  {Array.from({ length: 8 }).map((_, index) => (
                    <div key={index} className="oc-catalog-card skeleton" style={{ height: 188 }} />
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div className="oc-empty-panel">
                  <strong>No skins match</strong>
                  <span>Try a different word, model or sort order.</span>
                </div>
              ) : (
                <>
                  <div className="oc-catalog-grid">
                    {items.map((item, index) => {
                      const added = skins.some((skin) => skin.id === `community-${item.id}`);
                      const previewing = preview?.item.id === item.id;
                      const adding = busyId === `wear:${item.id}`;
                      const loadingPreview = busyId === `preview:${item.id}`;
                      return (
                        <article
                          key={item.id}
                          className={`oc-catalog-card${previewing ? ' on' : ''}`}
                          style={{ ['--stagger' as string]: `${(index % 8) * 0.035}s` }}
                        >
                          <button
                            type="button"
                            className="oc-catalog-art"
                            onClick={() => void previewCatalog(item)}
                            title="Preview this skin in 3D"
                          >
                            {item.render || item.picture ? (
                              <img src={item.render || item.picture || ''} alt={item.name} loading="lazy" />
                            ) : (
                              <Shirt size={34} />
                            )}
                            <span className="oc-catalog-model">{item.arms === 'slim' ? 'Slim' : 'Classic'}</span>
                            {loadingPreview ? (
                              <span className="oc-catalog-loading">
                                <LoaderCircle size={18} className="spin" />
                              </span>
                            ) : null}
                          </button>
                          <div className="oc-catalog-copy">
                            <strong title={item.name}>{item.name || 'Untitled skin'}</strong>
                            <small>
                              {item.by ? `by ${item.by}` : item.category || 'Community skin'}
                              {typeof item.downloads === 'number' ? ` · ${item.downloads} dl` : ''}
                            </small>
                          </div>
                          <div className="oc-catalog-actions">
                            <button
                              type="button"
                              className={`oc-catalog-wear${added ? ' added' : ''}`}
                              onClick={() =>
                                void wearCatalog(item, previewing && preview ? preview : undefined)
                              }
                              disabled={busyId !== null}
                            >
                              {adding ? (
                                <LoaderCircle size={13} className="spin" />
                              ) : added ? (
                                <Check size={13} />
                              ) : (
                                <Shirt size={13} />
                              )}
                              {added ? 'Wear' : 'Add & wear'}
                            </button>
                            {item.page ? (
                              <button
                                type="button"
                                className="oc-catalog-link"
                                onClick={() => void openExternal(item.page || '')}
                                aria-label={`Open ${item.name} page`}
                                title="Open skin page"
                              >
                                <ExternalLink size={13} />
                              </button>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  {page < pages ? (
                    <div className="oc-load-more">
                      <button
                        type="button"
                        className="oc-ghost-btn"
                        onClick={() => setPage((value) => value + 1)}
                        disabled={loading}
                      >
                        {loading ? <LoaderCircle size={14} className="spin" /> : null}
                        {loading ? 'Loading…' : 'Load more skins'}
                      </button>
                    </div>
                  ) : null}
                  <div className="oc-catalog-credit">
                    <button
                      type="button"
                      className="oc-catalog-link"
                      onClick={() => void openExternal('https://mosaicary.com/skins')}
                    >
                      <ExternalLink size={12} /> Catalogue by Mosaicary
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>

          <aside className="oc-preview-card" aria-label="Skin preview">
            <div className="oc-preview-head">
              <div>
                <strong>{shownName}</strong>
                <span>{shownSub}</span>
              </div>
              <Badge tone="violet">3D preview</Badge>
            </div>
            <div className="oc-preview-stage">
              {shown ? (
                <SkinViewer
                  skinUrl={shown.dataUrl}
                  model={shown.model}
                  label="Drag to rotate"
                  initialYaw={20}
                  initialPitch={5}
                />
              ) : (
                <div className="oc-preview-empty">No skin texture</div>
              )}
            </div>
            <div className="oc-preview-controls">
              <div className="oc-model-pick">
                <button
                  type="button"
                  className={`oc-model-btn${shownModel === 'classic' ? ' on' : ''}`}
                  onClick={() => {
                    if (preview) {
                      setPreview({ ...preview, model: 'classic' });
                    } else if (activeSkin) {
                      updateSkin(activeSkin.id, { model: 'classic' });
                    }
                  }}
                  disabled={!shown}
                >
                  Classic · Steve
                </button>
                <button
                  type="button"
                  className={`oc-model-btn${shownModel === 'slim' ? ' on' : ''}`}
                  onClick={() => {
                    if (preview) {
                      setPreview({ ...preview, model: 'slim' });
                    } else if (activeSkin) {
                      updateSkin(activeSkin.id, { model: 'slim' });
                    }
                  }}
                  disabled={!shown}
                >
                  Slim · Alex
                </button>
              </div>

              <div className="oc-skin-apply">
                <button
                  type="button"
                  className="oc-blue-btn grow"
                  onClick={() => void applySkin()}
                  disabled={!activeSkin || applyBusy || !isDesktop}
                  title={
                    !isDesktop
                      ? 'Open the FLERIX Windows app to upload a skin to Mojang'
                      : activeAccount?.kind !== 'microsoft'
                        ? 'Select an online Microsoft account to upload a skin'
                        : 'Upload this skin to your Minecraft profile'
                  }
                >
                  {applyBusy ? <LoaderCircle size={14} className="spin" /> : <CloudUpload size={14} />}
                  {applyBusy ? 'Applying…' : 'Apply skin'}
                </button>
                <button
                  type="button"
                  className="oc-ghost-btn"
                  onClick={() => void refreshFromAccount()}
                  disabled={refreshBusy || !isDesktop || activeAccount?.kind !== 'microsoft'}
                  title="Load the current skin from your Minecraft profile"
                >
                  {refreshBusy ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
                  Refresh
                </button>
              </div>
              <p className={`oc-preview-note${applyError ? ' bad' : ''}`}>
                {applyError
                  ? applyError
                  : activeAccount?.kind === 'microsoft'
                    ? skinIsApplied
                      ? `Applied to ${activeAccount.name} on Mojang.`
                      : canUploadSkin
                        ? `Applies ${activeSkin?.model === 'slim' ? 'Slim' : 'Classic'} model to ${activeAccount.name} on Mojang.`
                        : 'Open the Windows app to upload to Mojang.'
                    : 'Offline account: the selected skin is packed locally when the game starts. It cannot be uploaded to Mojang.'}
              </p>

              {preview ? (
                <>
                  <p className="oc-preview-note">
                    Preview only. Add this community skin to wear it and keep it in your library.
                  </p>
                  <div className="oc-preview-actions">
                    <button
                      type="button"
                      className="oc-blue-btn grow"
                      onClick={() => void wearCatalog(preview.item, preview)}
                      disabled={busyId !== null}
                    >
                      {busyId === `wear:${preview.item.id}` ? (
                        <LoaderCircle size={14} className="spin" />
                      ) : (
                        <Shirt size={14} />
                      )}
                      Add &amp; wear
                    </button>
                    <button type="button" className="oc-ghost-btn" onClick={() => setPreview(null)}>
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <div className="oc-preview-actions">
                  <button
                    type="button"
                    className="oc-ghost-btn grow"
                    disabled={!activeSkin}
                    onClick={() => void download()}
                  >
                    <Download size={13} /> Save PNG
                  </button>
                  {activeSkin && activeSkin.source !== 'builtin' ? (
                    <button
                      type="button"
                      className="oc-ghost-btn danger"
                      onClick={() => {
                        removeSkin(activeSkin.id);
                        notify('info', `${activeSkin.name} removed`, 'The texture was removed from your library.');
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  ) : null}
                </div>
              )}
              <p className="oc-preview-hint">
                Your FLX starter skins stay in the library. Community skins are downloaded from their
                public catalogue and stored on this PC. Apply skin uploads to your online Microsoft
                profile; offline accounts use the local FLX pack when the game starts.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

