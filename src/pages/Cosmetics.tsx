import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge as BadgeIcon,
  Ban,
  Cat,
  Check,
  CircleCheck,
  CircleDot,
  CloudUpload,
  Crown,
  Feather,
  Flame,
  FolderOpen,
  Glasses,
  HardHat,
  Info,
  Lock,
  LoaderCircle,
  Palette,
  Phone,
  RefreshCw,
  Sparkles,
  Trash2,
  VenetianMask,
} from 'lucide-react';
import { SkinViewer } from '../components/SkinViewer';
import { Badge } from '../components/ui';
import {
  BUNDLED_CAPES,
  COSMETIC_CATEGORIES,
  DEFAULT_CAPE_ID,
  FLX_CATALOG,
  bundledCapesToItems,
  customCapesToItems,
  customCosmeticsToItems,
  rarityTone,
  type CosmeticCategoryId,
  type CosmeticGlyph,
  type FlxCosmeticItem,
} from '../core/cosmetics';
import { clientModSupports, CLIENT_MOD_MINECRAFT_LABEL } from '../core/mods';
import {
  addCustomCosmeticArt,
  equipCosmeticCape,
  isDesktop,
  openLocalPath,
  readCosmetics,
  removeCustomCosmeticArt,
  setCosmeticEquipped,
  type CosmeticsState,
  type CosmeticsTarget,
} from '../lib/bridge';
import { useApp } from '../state/app';

type InventoryFilter = 'all' | 'equipped' | 'custom';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      const comma = result.indexOf(',');
      // Some Windows file pickers report an empty MIME type; the bytes are still
      // checked as a PNG on the host, so normalise the data URL prefix here.
      resolve(comma > 0 ? `data:image/png;base64,${result.slice(comma + 1)}` : result);
    };
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(file);
  });
}

function ItemGlyph({ glyph, size = 34 }: { glyph: CosmeticGlyph; size?: number }) {
  switch (glyph) {
    case 'cape':
      return <Sparkles size={size} />;
    case 'wings':
      return <Feather size={size} />;
    case 'crown':
      return <Crown size={size} />;
    case 'top-hat':
      return <HardHat size={size} />;
    case 'mask':
      return <VenetianMask size={size} />;
    case 'shades':
      return <Glasses size={size} />;
    case 'horns':
      return <Flame size={size} />;
    case 'halo':
      return <CircleDot size={size} />;
    case 'cat':
      return <Cat size={size} />;
    case 'phone':
      return <Phone size={size} />;
    case 'badge':
      return <BadgeIcon size={size} />;
    default:
      return <Lock size={size} />;
  }
}

function CategoryGlyph({ id }: { id: CosmeticCategoryId }) {
  switch (id) {
    case 'capes':
      return <Sparkles size={15} />;
    case 'u':
    case 'd':
    case 'k':
      return <CircleDot size={15} />;
    case 'head':
      return <Crown size={15} />;
    case 'phone':
      return <Phone size={15} />;
    case 'wings':
      return <Feather size={15} />;
    case 'hats':
      return <HardHat size={15} />;
    case 'masks':
      return <VenetianMask size={15} />;
    case 'back':
      return <BadgeIcon size={15} />;
    default:
      return <Cat size={15} />;
  }
}

export default function Cosmetics() {
  const { settings, activeSkin, activeAccount, notify } = useApp();
  const target = useMemo<CosmeticsTarget>(
    () => ({
      gameDir:
        settings.gameDirMode === 'custom' && settings.customGameDir
          ? settings.customGameDir
          : null,
      versionId: settings.selectedVersionId,
      loader: settings.selectedLoader,
    }),
    [
      settings.gameDirMode,
      settings.customGameDir,
      settings.selectedVersionId,
      settings.selectedLoader,
    ],
  );

  const [state, setState] = useState<CosmeticsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [category, setCategory] = useState<CosmeticCategoryId>('capes');
  const [filter, setFilter] = useState<InventoryFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void readCosmetics(target).then((result) => {
      if (cancelled) return;
      setLoading(false);
      if (result.ok) {
        setState(result.state);
        setLoadError(null);
      } else {
        setState(null);
        setLoadError(result.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [target, reloadKey]);

  const allItems = useMemo<FlxCosmeticItem[]>(() => {
    const customCapeItems = customCapesToItems(state?.customCapes ?? []);
    const known = new Set([
      ...FLX_CATALOG.map((item) => item.id),
      ...customCapeItems.map((item) => item.id),
    ]);
    // In the browser preview there is no instance folder, so the bundled capes
    // come from the shipped PNG files. On the desktop host they are already in
    // customCapes after the host copies them into config/flxclient/capes.
    const bundled = bundledCapesToItems().filter((item) => !known.has(item.id));
    return [
      ...FLX_CATALOG,
      ...bundled,
      ...customCapeItems,
      ...customCosmeticsToItems(state?.customCosmetics ?? []),
    ];
  }, [state]);

  const equippedCape = state?.equippedCape ?? DEFAULT_CAPE_ID;
  const equippedCosmetics = state?.equippedCosmetics ?? [];
  const categoryMeta = COSMETIC_CATEGORIES.find((entry) => entry.id === category) ?? COSMETIC_CATEGORIES[0];
  const categoryItems = allItems.filter((item) => item.category === category);

  const isEquipped = (item: FlxCosmeticItem): boolean =>
    item.type === 'cape' ? equippedCape === item.id : equippedCosmetics.includes(item.id);

  const filtered = categoryItems.filter((item) => {
    if (filter === 'equipped') return isEquipped(item);
    if (filter === 'custom') return !item.builtIn;
    return true;
  });

  const selected =
    filtered.find((item) => item.id === selectedId) ??
    categoryItems.find((item) => item.id === selectedId) ??
    categoryItems[0] ??
    null;

  const equippedCapeItem =
    allItems.find((item) => item.type === 'cape' && item.id === equippedCape) ??
    allItems.find((item) => item.id === DEFAULT_CAPE_ID) ??
    null;
  const previewCapeItem =
    selected?.type === 'cape' ? selected : equippedCapeItem;
  const previewCape =
    previewCapeItem == null
      ? null
      : previewCapeItem.dataUrl
        ? { imageUrl: previewCapeItem.dataUrl, color: previewCapeItem.color }
        : { color: previewCapeItem.color };

  const versionSupported = clientModSupports(target.versionId, target.loader);

  const refresh = () => setReloadKey((value) => value + 1);

  const toggleEquip = async (item: FlxCosmeticItem) => {
    if (!isDesktop) {
      notify(
        'warn',
        'Desktop host required',
        'Cosmetic files live in the game folder. Open the FLERIX Windows app to equip them.',
      );
      return;
    }
    if (item.type === 'cape' && item.id === DEFAULT_CAPE_ID && isEquipped(item)) return;
    setBusyId(item.id);
    const result =
      item.type === 'cape'
        ? await equipCosmeticCape(target, isEquipped(item) ? null : item.id)
        : await setCosmeticEquipped(target, item.id, !isEquipped(item));
    setBusyId(null);
    if (!result.ok) {
      notify('bad', 'Cosmetic not saved', result.error);
      return;
    }
    setState(result.state);
    const nowEquipped = item.type === 'cape'
      ? result.state.equippedCape === item.id
      : result.state.equippedCosmetics.includes(item.id);
    notify(
      'ok',
      nowEquipped ? `${item.name} equipped` : `${item.name} unequipped`,
      item.type === 'cape'
        ? 'The FLX mod reads this from cosmetics.json in the instance config folder.'
        : 'The FLX mod reads this from cosmetics.json in the instance config folder.',
    );
  };

  const uploadCape = async (file: File) => {
    if (!isDesktop) {
      notify('warn', 'Desktop host required', 'Importing a cape writes into the game config folder.');
      return;
    }
    const isPng = file.type === 'image/png' || /\.png$/i.test(file.name);
    if (!isPng) {
      notify('bad', 'Use a PNG file', 'Minecraft capes must be PNG images.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      notify('bad', 'File too large', 'Use a PNG up to 8 MB.');
      return;
    }
    setUploadBusy(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const result = await addCustomCosmeticArt(target, {
        type: 'cape',
        name: file.name,
        dataUrl,
      });
      if (!result.ok) {
        notify('bad', 'Cape not added', result.error);
        return;
      }
      let nextState = result.state;
      let equippedNow = false;
      if (result.item) {
        setCategory('capes');
        setFilter('all');
        setSelectedId(result.item.id);
        // Uploading should show the result right away, so equip the new cape.
        const equipped = await equipCosmeticCape(target, result.item.id);
        if (equipped.ok) {
          nextState = equipped.state;
          equippedNow = equipped.state.equippedCape === result.item.id;
        }
      }
      setState(nextState);
      notify(
        'ok',
        equippedNow ? 'Cape uploaded and equipped' : 'Custom cape saved',
        'It was written to config/flxclient/capes and is ready for the FLX mod.',
      );
    } catch (reason) {
      notify(
        'bad',
        'Cape not added',
        reason instanceof Error ? reason.message : 'The image could not be read.',
      );
    } finally {
      setUploadBusy(false);
    }
  };

  const removeArt = async (item: FlxCosmeticItem) => {
    if (!state || item.builtIn) return;
    setBusyId(item.id);
    const result = await removeCustomCosmeticArt(target, {
      type: item.type,
      id: item.id,
    });
    setBusyId(null);
    if (!result.ok) {
      notify('bad', 'Custom art not removed', result.error);
      return;
    }
    setState(result.state);
    if (selectedId === item.id) setSelectedId(null);
    notify('info', `${item.name} removed`, 'The PNG was deleted from the FLX config folder.');
  };

  const equippedCount = 1 + equippedCosmetics.length;

  return (
    <div className="oc-cos">
      <div className="oc-page-head">
        <div>
          <h1>Cosmetics</h1>
          <p>Build your look. FLX writes the real mod config so your items load with the game.</p>
        </div>
        <div className="oc-page-head-actions">
          <button type="button" className="oc-ghost-btn" onClick={refresh} disabled={loading}>
            {loading ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
            Refresh
          </button>
          <button
            type="button"
            className="oc-blue-btn"
            onClick={() => fileRef.current?.click()}
            disabled={!isDesktop || uploadBusy}
            title={
              !isDesktop
                ? 'Open the desktop app to import a cape into the game config'
                : 'Add a custom cape PNG from your PC'
            }
          >
            {uploadBusy ? <LoaderCircle size={14} className="spin" /> : <CloudUpload size={14} />}
            {uploadBusy ? 'Saving…' : 'Import cape PNG'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,.png"
            aria-label="Choose a custom cape PNG"
            style={{ display: 'none' }}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (file) await uploadCape(file);
              event.target.value = '';
            }}
          />
        </div>
      </div>

      {!isDesktop ? (
        <div className="oc-cos-notice">
          <Info size={15} />
          <div>
            <strong>Preview mode</strong>
            <span>
              The catalog and 3D preview work in the browser. Equipping items and saving custom capes
              need the FLERIX Windows desktop app, because they write to the game config folder.
            </span>
          </div>
        </div>
      ) : null}

      {isDesktop && loadError ? (
        <div className="oc-cos-notice bad">
          <Ban size={15} />
          <div>
            <strong>Cosmetic config unavailable</strong>
            <span>{loadError}</span>
          </div>
        </div>
      ) : null}

      {!versionSupported ? (
        <div className="oc-cos-notice">
          <Info size={15} />
          <div>
            <strong>
              {target.versionId} · {target.loader}
            </strong>
            <span>
              The bundled FLX cosmetic mod supports Fabric {CLIENT_MOD_MINECRAFT_LABEL} only. Items
              saved here load when you launch a Fabric 1.21–1.21.1 instance.
            </span>
          </div>
        </div>
      ) : null}

      <div className="oc-cos-layout">
        <aside className="oc-cos-cats" aria-label="Cosmetic categories">
          <div className="oc-cos-cats-title">
            <Palette size={15} /> Categories
          </div>
          <div className="oc-cos-cat-list">
            {COSMETIC_CATEGORIES.map((entry) => {
              const count = allItems.filter((item) => item.category === entry.id).length;
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`oc-cos-cat${category === entry.id ? ' on' : ''}${
                    count === 0 ? ' empty' : ''
                  }`}
                  onClick={() => {
                    setCategory(entry.id);
                    setSelectedId(null);
                  }}
                  aria-pressed={category === entry.id}
                >
                  <span className="oc-cos-cat-ico">
                    <CategoryGlyph id={entry.id} />
                  </span>
                  <span className="oc-cos-cat-copy">
                    <strong>{entry.label}</strong>
                    <small>{count === 1 ? '1 item' : `${count} items`}</small>
                  </span>
                  {count === 0 ? <Lock size={12} /> : <span className="oc-cos-count">{count}</span>}
                </button>
              );
            })}
          </div>
          <div className="oc-cos-inventory">
            <strong>Inventory</strong>
            <button
              type="button"
              className={filter === 'all' ? 'on' : ''}
              onClick={() => setFilter('all')}
            >
              All items <span>{allItems.length}</span>
            </button>
            <button
              type="button"
              className={filter === 'equipped' ? 'on' : ''}
              onClick={() => setFilter('equipped')}
            >
              Equipped <span>{equippedCount}</span>
            </button>
            <button
              type="button"
              className={filter === 'custom' ? 'on' : ''}
              onClick={() => setFilter('custom')}
            >
              Custom art{' '}
              <span>
                {(state?.customCapes.filter((art) => !BUNDLED_CAPES.some((cape) => cape.id === art.id)).length ?? 0)
                  + (state?.customCosmetics.length ?? 0)}
              </span>
            </button>
          </div>
        </aside>

        <section className="oc-cos-main" aria-label={`${categoryMeta.label} inventory`}>
          <div className="oc-cos-main-head">
            <div>
              <strong>{categoryMeta.label}</strong>
              <span>{categoryMeta.blurb}</span>
            </div>
            <Badge tone={categoryMeta.supported ? 'violet' : undefined}>
              {filtered.length} shown
            </Badge>
          </div>

          {filtered.length === 0 ? (
            <div className="oc-cos-empty">
              <span className="oc-cos-empty-ico">
                <Lock size={22} />
              </span>
              <strong>
                {categoryMeta.supported
                  ? 'Nothing in this filter'
                  : `${categoryMeta.label} is not in the bundled FLX mod yet`}
              </strong>
              <p>
                {categoryMeta.supported
                  ? 'Switch to All items, or pick another category or filter.'
                  : 'This category needs a newer FLX client mod with the matching item and renderer. FLX does not add placeholder items or fake equip buttons.'}
              </p>
            </div>
          ) : (
            <div className="oc-cos-grid">
              {filtered.map((item, index) => {
                const equipped = isEquipped(item);
                const active = selected?.id === item.id;
                const isDefaultCape =
                  item.type === 'cape' && item.id === DEFAULT_CAPE_ID;
                const working = busyId === item.id;
                return (
                  <article
                    key={item.id}
                    className={`oc-cos-card${active ? ' on' : ''}${equipped ? ' equipped' : ''}`}
                    style={{
                      ['--cos-color' as string]: item.color,
                      ['--stagger' as string]: `${Math.min(index, 8) * 0.035}s`,
                    }}
                  >
                    <button
                      type="button"
                      className="oc-cos-art"
                      onClick={() => setSelectedId(item.id)}
                      aria-label={`Preview ${item.name}`}
                      aria-pressed={active}
                    >
                      {item.dataUrl ? (
                        <img src={item.dataUrl} alt="" />
                      ) : (
                        <span className="oc-cos-art-glyph">
                          <ItemGlyph glyph={item.glyph} size={36} />
                        </span>
                      )}
                      <span className={`oc-cos-rarity ${rarityTone(item.rarity)}`}>
                        {item.rarity}
                      </span>
                      {!item.builtIn ? <span className="oc-cos-custom-tag">Custom</span> : null}
                      {equipped ? (
                        <span className="oc-cos-worn">
                          <Check size={11} /> Equipped
                        </span>
                      ) : null}
                    </button>
                    <div className="oc-cos-copy">
                      <strong>{item.name}</strong>
                      <p>{item.description}</p>
                    </div>
                    <div className="oc-cos-actions">
                      <button
                        type="button"
                        className={`oc-blue-btn sm${equipped ? ' outline' : ''}`}
                        onClick={() => void toggleEquip(item)}
                        disabled={working || !state || (isDefaultCape && equipped)}
                        title={
                          !state
                            ? 'Open the FLERIX desktop app to equip'
                            : isDefaultCape && equipped
                              ? `FLX uses ${equippedCapeItem?.name ?? 'FLX Original'} when no custom cape is selected`
                              : undefined
                        }
                      >
                        {working ? (
                          <LoaderCircle size={13} className="spin" />
                        ) : equipped ? (
                          <Check size={13} />
                        ) : null}
                        {equipped
                          ? isDefaultCape
                            ? 'Default cape'
                            : 'Unequip'
                          : 'Equip'}
                      </button>
                      {!item.builtIn ? (
                        <button
                          type="button"
                          className="oc-ghost-btn sm danger"
                          onClick={() => void removeArt(item)}
                          disabled={working}
                          aria-label={`Delete ${item.name}`}
                          title="Delete this custom PNG"
                        >
                          <Trash2 size={13} />
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className="oc-cos-config">
            <Info size={15} />
            <div className="grow">
              <strong>Saved to the game instance</strong>
              <span className="mono">
                {state?.configPath ?? 'config/flxclient/cosmetics.json'}
              </span>
              <p>
                {state
                  ? state.fromFile
                    ? 'The file exists and is read by the FLX mod on launch.'
                    : 'FLX will create cosmetics.json on the next equip. The mod reads it on launch.'
                  : 'Open the Windows desktop app to read and write this file.'}
                {versionSupported
                  ? ' Only FLX Original is a built-in cape now. Other capes are custom PNG files you import yourself, or uploaded skins that the mod reads as a cape.'
                  : ''}
              </p>
            </div>
            {state ? (
              <div className="oc-cos-config-actions">
                <button
                  type="button"
                  className="oc-ghost-btn sm"
                  onClick={() => void openLocalPath(state.capesDir)}
                >
                  <FolderOpen size={13} /> Capes folder
                </button>
              </div>
            ) : null}
          </div>
        </section>

        <aside className="oc-cos-preview" aria-label="Cosmetic preview">
          <div className="oc-preview-head">
            <div>
              <strong>{selected?.name ?? 'Character preview'}</strong>
              <span>
                {selected
                  ? `${selected.rarity} · ${selected.type === 'cape' ? 'Cape' : 'Cosmetic'}`
                  : previewCapeItem
                    ? `Wearing ${previewCapeItem.name}`
                    : 'No item selected'}
              </span>
            </div>
            <Badge tone="violet">3D preview</Badge>
          </div>
          <div className="oc-preview-stage">
            {selected && selected.type !== 'cape' ? (
              <span
                className="oc-cos-preview-float"
                style={{ color: selected.color }}
                aria-hidden="true"
              >
                <ItemGlyph glyph={selected.glyph} size={44} />
              </span>
            ) : null}
            <SkinViewer
              skinUrl={activeSkin?.dataUrl ?? null}
              model={activeSkin?.model ?? 'classic'}
              label="Drag to rotate"
              initialYaw={24}
              initialPitch={6}
              cape={previewCape}
            />
          </div>
          <div className="oc-cos-preview-body">
            {selected ? (
              <>
                <p className="oc-cos-preview-desc">{selected.description}</p>
                <div className="oc-cos-preview-tags">
                  <Badge>{selected.rarity}</Badge>
                  <Badge>{selected.builtIn ? 'FLX built-in' : 'Custom art'}</Badge>
                  {isEquipped(selected) ? <Badge tone="ok">Equipped</Badge> : null}
                </div>
                <button
                  type="button"
                  className="oc-blue-btn"
                  onClick={() => void toggleEquip(selected)}
                  disabled={
                    busyId !== null ||
                    !state ||
                    (selected.type === 'cape' &&
                      selected.id === DEFAULT_CAPE_ID &&
                      isEquipped(selected))
                  }
                >
                  {busyId === selected.id ? <LoaderCircle size={14} className="spin" /> : null}
                  {isEquipped(selected)
                    ? selected.type === 'cape' && selected.id === DEFAULT_CAPE_ID
                      ? 'Default cape'
                      : 'Unequip'
                    : 'Equip'}
                </button>
                {selected.type === 'cape' ? (
                  <p className="oc-cos-ok">
                    <CircleCheck size={13} /> Capes render on the player model in-game on Fabric
                    1.21–1.21.1. This is client-side: players without FLX do not see it.
                  </p>
                ) : (
                  <p className="oc-cos-limit">
                    <Info size={13} /> The bundled FLX 1.1.4 mod saves this item and draws it in its
                    in-game collection screen, but it does not render this accessory on the player
                    model yet. Only capes render on the player model in this mod version.
                  </p>
                )}
                <p className="oc-preview-hint">
                  Preview uses your active skin{previewCapeItem ? ` and ${previewCapeItem.name}` : ''}.
                  {activeAccount ? ` Account: ${activeAccount.name}.` : ''}
                </p>
              </>
            ) : (
              <p className="oc-preview-hint">Pick an item to preview its look.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
