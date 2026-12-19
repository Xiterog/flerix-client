import { uid } from '../lib/format';
import type { HudElementId, HudElementState, HudLayout } from './types';

/** The HUD modules FLERIX can place, grouped the way the editor lists them. */
export interface HudElementMeta {
  id: HudElementId;
  label: string;
  group: 'Movement' | 'Combat' | 'Information';
  hint: string;
}

export const HUD_ELEMENTS: HudElementMeta[] = [
  { id: 'keystrokes', label: 'Keystrokes', group: 'Movement', hint: 'WASD, space and shift states' },
  { id: 'sprint', label: 'Sprint state', group: 'Movement', hint: 'Sprint indicator' },
  { id: 'sneak', label: 'Sneak state', group: 'Movement', hint: 'Sneak indicator' },
  { id: 'zoom', label: 'Zoom level', group: 'Movement', hint: 'Current zoom multiplier' },
  { id: 'perspective', label: 'Perspective', group: 'Movement', hint: 'First / third person' },
  { id: 'cps', label: 'CPS', group: 'Combat', hint: 'Clicks per second' },
  { id: 'combo', label: 'Combo', group: 'Combat', hint: 'Consecutive hits' },
  { id: 'reach', label: 'Reach', group: 'Combat', hint: 'Last measured hit distance' },
  { id: 'crosshair', label: 'Crosshair', group: 'Combat', hint: 'Dot, cross or circle' },
  { id: 'blockOverlay', label: 'Block overlay', group: 'Combat', hint: 'Outline on the target block' },
  { id: 'armor', label: 'Armor status', group: 'Combat', hint: 'Durability of worn armour' },
  { id: 'potions', label: 'Potion effects', group: 'Combat', hint: 'Active effects with timers' },
  { id: 'fps', label: 'FPS', group: 'Information', hint: 'Frames per second' },
  { id: 'ping', label: 'Ping', group: 'Information', hint: 'Server latency' },
  { id: 'coords', label: 'Coordinates', group: 'Information', hint: 'X / Y / Z and dimension' },
  { id: 'direction', label: 'Direction', group: 'Information', hint: 'Facing and axis' },
];

export const HUD_GROUPS = ['Movement', 'Combat', 'Information'] as const;

export const HUD_COLORS = [
  '#ffffff',
  '#fbf3e1',
  '#f1e5c7',
  '#e8d6ab',
  '#d7c194',
  '#c2ab7c',
  '#a8905f',
  '#7d8ca6',
];

const P = (id: HudElementId, x: number, y: number, enabled = false): HudElementState => ({
  id,
  enabled,
  x,
  y,
  scale: 1,
  color: '#ffffff',
});

export const DEFAULT_HUD_ELEMENTS: HudElementState[] = [
  P('keystrokes', 6.5, 72, true),
  P('cps', 6.5, 62, true),
  P('fps', 6, 7.5, true),
  P('ping', 6, 13.5, true),
  P('armor', 50, 74.5),
  P('potions', 88, 11, true),
  P('coords', 50, 92, true),
  P('direction', 50, 86),
  P('combo', 50, 21),
  P('reach', 50, 27),
  P('crosshair', 50, 50, true),
  P('blockOverlay', 50, 58),
  P('sprint', 72, 92),
  P('sneak', 28, 92),
  P('perspective', 92, 92),
  P('zoom', 8, 92),
];

export interface HudPreset {
  id: string;
  name: string;
  detail: string;
  changes: Array<Pick<HudElementState, 'id'> & Partial<HudElementState>>;
}

export const HUD_PRESETS: HudPreset[] = [
  {
    id: 'minimal',
    name: 'PvP minimal',
    detail: 'Keystrokes, CPS and the crosshair, nothing else competing for the eye.',
    changes: [
      { id: 'keystrokes', enabled: true, x: 6.5, y: 72 },
      { id: 'cps', enabled: true, x: 6.5, y: 62 },
      { id: 'crosshair', enabled: true },
      { id: 'fps', enabled: false },
      { id: 'ping', enabled: false },
      { id: 'potions', enabled: false },
      { id: 'coords', enabled: false },
      { id: 'armor', enabled: false },
    ],
  },
  {
    id: 'duelist',
    name: 'Duelist',
    detail: 'Combat readouts around the crosshair plus armour and effects on the corners.',
    changes: [
      { id: 'keystrokes', enabled: true, x: 6.5, y: 72 },
      { id: 'cps', enabled: true, x: 6.5, y: 62 },
      { id: 'combo', enabled: true, x: 50, y: 21 },
      { id: 'reach', enabled: true, x: 50, y: 27 },
      { id: 'armor', enabled: true, x: 50, y: 74.5 },
      { id: 'potions', enabled: true, x: 88, y: 11 },
      { id: 'crosshair', enabled: true },
      { id: 'fps', enabled: true, x: 6, y: 7.5 },
      { id: 'ping', enabled: true, x: 6, y: 13.5 },
    ],
  },
  {
    id: 'analyst',
    name: 'Analyst',
    detail: 'Every information module on, laid out so nothing overlaps.',
    changes: [
      { id: 'fps', enabled: true, x: 6, y: 7.5 },
      { id: 'ping', enabled: true, x: 6, y: 13.5 },
      { id: 'coords', enabled: true, x: 50, y: 92 },
      { id: 'direction', enabled: true, x: 50, y: 86 },
      { id: 'keystrokes', enabled: true, x: 6.5, y: 72 },
      { id: 'cps', enabled: true, x: 6.5, y: 62 },
      { id: 'crosshair', enabled: true },
      { id: 'blockOverlay', enabled: true },
      { id: 'combo', enabled: false },
      { id: 'reach', enabled: false },
    ],
  },
];

export function createLayout(name: string, elements = DEFAULT_HUD_ELEMENTS): HudLayout {
  return {
    id: uid('hud'),
    name,
    elements: elements.map((element) => ({ ...element })),
    updatedAt: new Date().toISOString(),
  };
}

/** Merges a preset's changes onto a layout without touching untouched modules. */
export function applyPreset(layout: HudLayout, preset: HudPreset): HudLayout {
  const elements = layout.elements.map((element) => {
    const change = preset.changes.find((entry) => entry.id === element.id);
    return change ? { ...element, ...change } : element;
  });
  return { ...layout, elements, updatedAt: new Date().toISOString() };
}

export function layoutToJson(layout: HudLayout): string {
  return JSON.stringify(
    {
      flerix: 'hud-layout',
      version: 1,
      name: layout.name,
      elements: layout.elements,
    },
    null,
    2,
  );
}

export function layoutFromJson(raw: string): HudLayout | null {
  try {
    const parsed = JSON.parse(raw) as { name?: unknown; elements?: unknown };
    if (!Array.isArray(parsed.elements)) return null;
    const valid = new Set<HudElementId>(HUD_ELEMENTS.map((element) => element.id));
    const elements = parsed.elements.flatMap((candidate) => {
      if (!candidate || typeof candidate !== 'object') return [];
      const entry = candidate as Partial<HudElementState>;
      if (typeof entry.id !== 'string' || !valid.has(entry.id as HudElementId)) return [];
      const base = DEFAULT_HUD_ELEMENTS.find((element) => element.id === entry.id);
      if (!base) return [];
      return [
        {
          id: entry.id as HudElementId,
          enabled: typeof entry.enabled === 'boolean' ? entry.enabled : base.enabled,
          x: typeof entry.x === 'number' ? Math.max(0, Math.min(100, entry.x)) : base.x,
          y: typeof entry.y === 'number' ? Math.max(0, Math.min(100, entry.y)) : base.y,
          scale: typeof entry.scale === 'number' ? Math.max(0.6, Math.min(2, entry.scale)) : base.scale,
          color: typeof entry.color === 'string' ? entry.color : base.color,
        },
      ];
    });
    if (!elements.length) return null;
    return {
      id: uid('hud'),
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Imported layout',
      elements,
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function toggleSprintHint(enabled: boolean): string {
  return enabled ? 'Sprint indicator shown' : 'Sprint indicator hidden';
}
