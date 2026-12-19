import { useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Download,
  FileJson,
  LayoutGrid,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { HudCanvas } from '../components/HudCanvas';
import {
  Badge,
  Card,
  CardHead,
  Empty,
  Modal,
  PageHeader,
  Slider,
  Toggle,
  useCopy,
} from '../components/ui';
import {
  applyPreset,
  createLayout,
  HUD_COLORS,
  HUD_ELEMENTS,
  HUD_GROUPS,
  HUD_PRESETS,
  layoutFromJson,
  layoutToJson,
} from '../core/hud';
import { saveTextFile } from '../lib/bridge';
import type { HudElementId } from '../core/types';
import { useApp } from '../state/app';

export default function HudEditor() {
  const {
    state,
    activeHud,
    updateHudElement,
    replaceHudElements,
    saveHud,
    setActiveHud,
    deleteHud,
    notify,
  } = useApp();
  const [copy, copied] = useCopy();
  const [selectedId, setSelectedId] = useState<HudElementId | null>('keystrokes');
  const [importOpen, setImportOpen] = useState(false);
  const [raw, setRaw] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [layoutName, setLayoutName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const elements = activeHud?.elements ?? [];
  const selected = useMemo(
    () => elements.find((element) => element.id === selectedId) ?? null,
    [elements, selectedId],
  );
  const enabledCount = elements.filter((element) => element.enabled).length;

  const setElement = (
    id: HudElementId,
    patch: Partial<(typeof elements)[number]>,
  ) => {
    updateHudElement(id, patch);
  };

  const doImport = (text: string) => {
    const layout = layoutFromJson(text);
    if (!layout) {
      setImportError('That JSON is not a FLERIX HUD layout.');
      return;
    }
    saveHud(layout);
    setImportOpen(false);
    setRaw('');
    setImportError(null);
    notify('ok', `${layout.name} imported`, `${layout.elements.filter((entry) => entry.enabled).length} modules enabled.`);
  };

  return (
    <>
      <PageHeader
        kicker="Overlay"
        title="HUD editor"
        sub="Drag every module where your eyes expect it, tune scale and colour, then keep several layouts for different games."
        actions={
          <>
            <button
              type="button"
              className="btn ghost sm"
              onClick={async () => {
                if (!activeHud) return;
                const result = await saveTextFile(
                  `${activeHud.name.replace(/[^\w.-]+/g, '-').toLowerCase()}.flui.json`,
                  layoutToJson(activeHud),
                );
                notify(
                  result.ok ? 'ok' : 'bad',
                  result.ok ? 'Layout exported' : 'Export failed',
                  result.ok ? result.detail : result.error,
                );
              }}
              disabled={!activeHud}
            >
              <Download size={13} /> Export
            </button>
            <button type="button" className="btn ghost sm" onClick={() => setImportOpen(true)}>
              <Upload size={13} /> Import
            </button>
            <button
              type="button"
              className="btn primary sm"
              onClick={() => {
                setLayoutName(`${activeHud?.name ?? 'Layout'} copy`);
                setSaveOpen(true);
              }}
            >
              <Save size={13} /> Save as
            </button>
          </>
        }
      />

      <div className="hud-layout">
        <div className="stack">
          <Card className="pad" style={{ padding: 12 }}>
            <HudCanvas
              elements={elements}
              selectedId={selectedId}
              onSelect={(id) => setSelectedId(id)}
              onChange={(id, patch) => setElement(id, patch)}
            />
            <div className="row wrap" style={{ gap: 8, marginTop: 12, padding: '0 4px 2px' }}>
              <Badge tone="violet">{activeHud?.name ?? 'Default'}</Badge>
              <Badge>{`${enabledCount} modules`}</Badge>
              <Badge tone="ice">drag to place</Badge>
              <span className="grow" />
              <span className="tiny dim">
                Keystrokes react to W A S D, space and shift while this page is focused.
              </span>
            </div>
          </Card>

          <Card className="pad">
            <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <div className="tile-icon">
                <Crosshair size={15} />
              </div>
              <div className="grow">
                <strong className="small">How layouts are applied</strong>
                <p className="tiny dim" style={{ marginTop: 4, lineHeight: 1.6 }}>
                  A layout is written to <span className="mono">config/flerix/hud.json</span> for the
                  selected instance when the game launches. Live game values are never invented: this
                  stage is a layout preview, and the overlay renderer is not bundled with this build.
                </p>
              </div>
            </div>
          </Card>
        </div>

        <div className="stack">
          <Card>
            <CardHead
              title="Modules"
              sub={`${enabledCount} of ${HUD_ELEMENTS.length} visible`}
              right={
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    if (!activeHud) return;
                    const fresh = createLayout(activeHud.name);
                    replaceHudElements(fresh.elements);
                    notify('info', 'Layout reset', 'Every module returned to its default place.');
                  }}
                >
                  <RotateCcw size={12} /> Reset
                </button>
              }
            />
            <div className="card-body" style={{ paddingTop: 8 }}>
              {HUD_GROUPS.map((group) => (
                <div key={group} style={{ marginBottom: 10 }}>
                  <div className="nav-label" style={{ padding: '4px 2px 6px' }}>
                    {group}
                  </div>
                  {HUD_ELEMENTS.filter((entry) => entry.group === group).map((meta) => {
                    const element = elements.find((entry) => entry.id === meta.id);
                    if (!element) return null;
                    return (
                      <div
                        key={meta.id}
                        className={`hud-elem-pick${selectedId === meta.id ? ' on' : ''}`}
                      >
                        <button
                          type="button"
                          className="grow"
                          style={{ textAlign: 'left' }}
                          onClick={() => setSelectedId(meta.id)}
                          title={meta.hint}
                        >
                          {meta.label}
                        </button>
                        <span className="sw">
                          <Toggle
                            checked={element.enabled}
                            onChange={(next) => setElement(meta.id, { enabled: next })}
                            label={`Show ${meta.label}`}
                          />
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHead
              title="Selected module"
              sub={selected ? HUD_ELEMENTS.find((entry) => entry.id === selected.id)?.hint : 'Pick a module'}
            />
            <div className="card-body">
              {!selected ? (
                <Empty icon={<Crosshair size={17} />} title="Nothing selected">
                  Choose a module above, or drag one on the stage.
                </Empty>
              ) : (
                <div className="stack" style={{ gap: 14 }}>
                  <Slider
                    label="Scale"
                    value={selected.scale}
                    min={0.6}
                    max={2}
                    step={0.05}
                    onChange={(value) => setElement(selected.id, { scale: value })}
                    format={(value) => `${value.toFixed(2)}×`}
                  />
                  <div className="hud-fields">
                    <Slider
                      label="X"
                      value={selected.x}
                      min={0}
                      max={100}
                      step={0.5}
                      onChange={(value) => setElement(selected.id, { x: value })}
                      format={(value) => `${value}%`}
                    />
                    <Slider
                      label="Y"
                      value={selected.y}
                      min={0}
                      max={100}
                      step={0.5}
                      onChange={(value) => setElement(selected.id, { y: value })}
                      format={(value) => `${value}%`}
                    />
                  </div>
                  <div className="field">
                    <span className="field-label">Colour</span>
                    <div className="swatches">
                      {HUD_COLORS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          className={`swatch${selected.color === color ? ' on' : ''}`}
                          style={{ background: color }}
                          onClick={() => setElement(selected.id, { color })}
                          aria-label={`Set colour ${color}`}
                          aria-pressed={selected.color === color}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => {
                        const meta = HUD_ELEMENTS.find((entry) => entry.id === selected.id);
                        setElement(selected.id, { x: 50, y: 50 });
                        notify('info', `${meta?.label ?? 'Module'} centred`);
                      }}
                    >
                      Centre
                    </button>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => setElement(selected.id, { scale: 1, color: '#ffffff' })}
                    >
                      Reset style
                    </button>
                    <span className="grow" />
                    <button
                      type="button"
                      className="btn ghost sm icon"
                      aria-label="Copy module JSON"
                      title="Copy this module as JSON"
                      onClick={() =>
                        copy(
                          JSON.stringify(
                            {
                              id: selected.id,
                              enabled: selected.enabled,
                              x: selected.x,
                              y: selected.y,
                              scale: selected.scale,
                              color: selected.color,
                            },
                            null,
                            2,
                          ),
                        )
                      }
                    >
                      <FileJson size={13} />
                    </button>
                  </div>
                  {copied ? (
                    <p className="tiny" style={{ color: 'var(--ok)' }}>
                      Module JSON copied.
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHead title="Presets" sub="Start from a known-good arrangement" />
            <div className="card-body" style={{ display: 'grid', gap: 8 }}>
              {HUD_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="tile"
                  style={{ padding: 12 }}
                  onClick={() => {
                    if (!activeHud) return;
                    saveHud(applyPreset(activeHud, preset));
                    notify('ok', `${preset.name} applied`, preset.detail);
                  }}
                >
                  <strong>{preset.name}</strong>
                  <span>{preset.detail}</span>
                </button>
              ))}
            </div>
          </Card>

          <Card>
            <CardHead
              title={
                <>
                  <LayoutGrid size={15} style={{ color: 'var(--violet-2)' }} /> Layouts
                </>
              }
              sub={`${state.hudLayouts.length} saved`}
              right={
                <button
                  type="button"
                  className="btn ghost sm icon"
                  aria-label="Delete this layout"
                  title="Delete layout"
                  disabled={state.hudLayouts.length <= 1}
                  onClick={() => {
                    if (!activeHud) return;
                    deleteHud(activeHud.id);
                    notify('info', `${activeHud.name} deleted`);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              }
            />
            <div className="card-body">
              <div className="stack" style={{ gap: 7 }}>
                {state.hudLayouts.map((layout) => (
                  <button
                    key={layout.id}
                    type="button"
                    className={`hud-elem-pick${layout.id === activeHud?.id ? ' on' : ''}`}
                    onClick={() => setActiveHud(layout.id)}
                  >
                    <span className="grow" style={{ textAlign: 'left' }}>
                      {layout.name}
                    </span>
                    <span className="tiny dim">
                      {layout.elements.filter((entry) => entry.enabled).length} on
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn ghost sm"
                style={{ marginTop: 10, width: '100%' }}
                onClick={() => {
                  setLayoutName(`Layout ${state.hudLayouts.length + 1}`);
                  setSaveOpen(true);
                }}
              >
                <Plus size={13} /> New layout
              </button>
            </div>
          </Card>
        </div>
      </div>

      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save layout as"
        description="Creates a new layout from the current module positions."
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => setSaveOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                if (!activeHud) return;
                const layout = createLayout(layoutName || 'Untitled layout', activeHud.elements);
                saveHud(layout);
                setSaveOpen(false);
                notify('ok', `${layout.name} saved`, 'It is now the active layout.');
              }}
            >
              <Save size={14} /> Save
            </button>
          </>
        }
      >
        <div className="field">
          <label className="field-label" htmlFor="layout-name">
            Layout name
          </label>
          <input
            id="layout-name"
            className="input"
            value={layoutName}
            onChange={(event) => setLayoutName(event.target.value)}
            maxLength={40}
            placeholder="Duels"
          />
        </div>
      </Modal>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import a layout"
        description="Accepts a FLERIX HUD export, either from this installation or a shared one."
        footer={
          <>
            <button type="button" className="btn ghost" onClick={() => setImportOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={!raw.trim()}
              onClick={() => doImport(raw)}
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
            aria-label="Choose a layout file"
            style={{ display: 'none' }}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (file) doImport(await file.text());
              event.target.value = '';
            }}
          />
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn ghost sm" onClick={() => fileRef.current?.click()}>
              <FileJson size={13} /> Choose file
            </button>
            <span className="tiny dim">or paste the JSON below</span>
          </div>
          <textarea
            className="input"
            placeholder='{ "flerix": "hud-layout", "elements": [ … ] }'
            value={raw}
            onChange={(event) => {
              setRaw(event.target.value);
              setImportError(null);
            }}
            style={{ minHeight: 160 }}
            spellCheck={false}
          />
          {importError ? (
            <p className="tiny" style={{ color: 'var(--bad)' }}>
              {importError}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
