import { uid } from '../lib/format';
import type { SkinAsset } from './types';

/* ------------------------------------------------------------------
   Skin atlas geometry (the modern 64x64 layout, 1.8+).
   ------------------------------------------------------------------ */

export const SKIN_SIZE = 64;

export type SkinFace = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export interface UvBox {
  ox: number;
  oy: number;
  w: number;
  h: number;
  d: number;
}

export type UvRect = { x: number; y: number; w: number; h: number };

export function uvRects(box: UvBox): Record<SkinFace, UvRect> {
  const { ox, oy, w, h, d } = box;
  return {
    top: { x: ox + d, y: oy, w, h: d },
    bottom: { x: ox + d + w, y: oy, w, h: d },
    right: { x: ox, y: oy + d, w: d, h },
    front: { x: ox + d, y: oy + d, w, h },
    left: { x: ox + d + w, y: oy + d, w: d, h },
    back: { x: ox + d + w + d, y: oy + d, w, h },
  };
}

export const SKIN_BOXES = {
  head: { ox: 0, oy: 0, w: 8, h: 8, d: 8 },
  headOverlay: { ox: 32, oy: 0, w: 8, h: 8, d: 8 },
  body: { ox: 16, oy: 16, w: 8, h: 12, d: 4 },
  bodyOverlay: { ox: 16, oy: 32, w: 8, h: 12, d: 4 },
  rightArm: { ox: 40, oy: 16, w: 4, h: 12, d: 4 },
  rightArmOverlay: { ox: 40, oy: 32, w: 4, h: 12, d: 4 },
  leftArm: { ox: 32, oy: 48, w: 4, h: 12, d: 4 },
  leftArmOverlay: { ox: 48, oy: 48, w: 4, h: 12, d: 4 },
  rightLeg: { ox: 0, oy: 16, w: 4, h: 12, d: 4 },
  rightLegOverlay: { ox: 0, oy: 32, w: 4, h: 12, d: 4 },
  leftLeg: { ox: 16, oy: 48, w: 4, h: 12, d: 4 },
  leftLegOverlay: { ox: 0, oy: 48, w: 4, h: 12, d: 4 },
} satisfies Record<string, UvBox>;

/* ------------------------------------------------------------------
   Colour helpers
   ------------------------------------------------------------------ */

function toRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function mix(hex: string, target: 'black' | 'white', amount: number): string {
  const [r, g, b] = toRgb(hex);
  const t = target === 'black' ? 0 : 255;
  const k = Math.max(0, Math.min(1, amount));
  const channel = (value: number) => Math.round(value + (t - value) * k);
  return `rgb(${channel(r)}, ${channel(g)}, ${channel(b)})`;
}

const dark = (hex: string, amount = 0.18) => mix(hex, 'black', amount);
const light = (hex: string, amount = 0.18) => mix(hex, 'white', amount);

/* ------------------------------------------------------------------
   Procedural, original starter skins.
   ------------------------------------------------------------------ */

export interface SkinPalette {
  skin: string;
  skinShade: string;
  hair: string;
  hairLight: string;
  top: string;
  topShade: string;
  topLight: string;
  pants: string;
  pantsShade: string;
  shoes: string;
  accent: string;
  eye: string;
}

export interface StarterSkin {
  id: string;
  name: string;
  palette: SkinPalette;
}

export const SKIN_PALETTES: StarterSkin[] = [
  {
    id: 'voidrunner',
    name: 'Voidrunner',
    palette: {
      skin: '#e8b992',
      skinShade: '#c99775',
      hair: '#231a33',
      hairLight: '#3d2e57',
      top: '#3a2a5e',
      topShade: '#2a1e47',
      topLight: '#54407f',
      pants: '#1b1726',
      pantsShade: '#131019',
      shoes: '#0d0b14',
      accent: '#a78bfa',
      eye: '#2a2140',
    },
  },
  {
    id: 'ashline',
    name: 'Ashline',
    palette: {
      skin: '#d9a982',
      skinShade: '#b98a67',
      hair: '#1d1b21',
      hairLight: '#35323c',
      top: '#26262c',
      topShade: '#1a1a20',
      topLight: '#3a3a44',
      pants: '#232228',
      pantsShade: '#17161b',
      shoes: '#111014',
      accent: '#7dd3fc',
      eye: '#1c1b22',
    },
  },
  {
    id: 'emberfall',
    name: 'Emberfall',
    palette: {
      skin: '#f2c9a6',
      skinShade: '#d3a682',
      hair: '#3b1d1d',
      hairLight: '#5c2c26',
      top: '#3d1620',
      topShade: '#2a0f16',
      topLight: '#5b2431',
      pants: '#241a20',
      pantsShade: '#191217',
      shoes: '#12100f',
      accent: '#fb7185',
      eye: '#301c1c',
    },
  },
];

/**
 * Paints one original 64x64 skin. Every pixel is drawn here, so the starter
 * skins ship with the client instead of being fetched from anywhere.
 */
export function paintSkin(palette: SkinPalette): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SKIN_SIZE;
  canvas.height = SKIN_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;

  const put = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  /* ---------------- head base ---------------- */
  const head = uvRects(SKIN_BOXES.head);
  // front
  let r = head.front;
  put(r.x, r.y, r.w, r.h, palette.skin);
  put(r.x + 1, r.y, 6, 3, palette.hair); // fringe band
  put(r.x, r.y + 3, 2, 1, palette.hair);
  put(r.x + 6, r.y + 3, 2, 1, palette.hair);
  put(r.x + 2, r.y, 3, 1, palette.hairLight);
  put(r.x + 1, r.y + 3, 2, 1, palette.hair); // brows
  put(r.x + 5, r.y + 3, 2, 1, palette.hair);
  put(r.x + 1, r.y + 4, 1, 1, '#f7f2ff'); // eye whites
  put(r.x + 6, r.y + 4, 1, 1, '#f7f2ff');
  put(r.x + 2, r.y + 4, 1, 1, palette.eye);
  put(r.x + 5, r.y + 4, 1, 1, palette.eye);
  put(r.x + 3, r.y + 5, 2, 1, palette.skinShade); // nose
  put(r.x + 3, r.y + 6, 2, 1, dark(palette.skinShade, 0.25)); // mouth
  put(r.x, r.y + 7, 8, 1, palette.skinShade); // jaw
  put(r.x, r.y, 1, 8, dark(palette.skin, 0.1)); // left edge shade
  put(r.x + 7, r.y, 1, 8, dark(palette.skin, 0.06));

  // back of head: hair
  r = head.back;
  put(r.x, r.y, r.w, r.h, palette.hair);
  put(r.x + 1, r.y + 1, 2, 4, palette.hairLight);
  put(r.x + 5, r.y + 2, 1, 3, light(palette.hair, 0.08));
  put(r.x, r.y + 7, 8, 1, palette.skinShade);

  // sides
  for (const key of ['left', 'right'] as const) {
    const side = head[key];
    put(side.x, side.y, side.w, side.h, palette.skin);
    put(side.x, side.y, side.w, 4, palette.hair);
    put(side.x + 1, side.y + 4, 2, 2, palette.skinShade); // ear
    put(side.x, side.y + 7, side.w, 1, palette.skinShade);
    put(side.x, side.y, 1, 8, dark(palette.skin, 0.1));
  }

  // top: full hair with a highlight
  r = head.top;
  put(r.x, r.y, r.w, r.h, palette.hair);
  put(r.x + 2, r.y + 2, 4, 2, palette.hairLight);

  // bottom: neck
  r = head.bottom;
  put(r.x, r.y, r.w, r.h, palette.skinShade);
  put(r.x + 2, r.y + 2, 4, 4, dark(palette.skinShade, 0.16));

  /* ---------------- head overlay (hood rim) ---------------- */
  const hat = uvRects(SKIN_BOXES.headOverlay);
  r = hat.front;
  put(r.x, r.y, 8, 1, light(palette.top, 0.22));
  put(r.x, r.y + 1, 1, 2, palette.topLight);
  put(r.x + 7, r.y + 1, 1, 2, palette.topLight);
  r = hat.back;
  put(r.x, r.y, 8, 2, palette.topLight);
  r = hat.top;
  put(r.x + 1, r.y + 1, 6, 6, light(palette.top, 0.1));

  /* ---------------- body base ---------------- */
  const body = uvRects(SKIN_BOXES.body);
  r = body.front;
  put(r.x, r.y, r.w, r.h, palette.top);
  put(r.x, r.y, 8, 2, palette.topShade); // collar
  put(r.x + 1, r.y + 1, 6, 1, palette.topLight);
  put(r.x + 4, r.y, 1, 8, light(palette.accent, 0.1)); // zip
  put(r.x + 2, r.y + 2, 1, 3, palette.accent); // drawstrings
  put(r.x + 5, r.y + 2, 1, 3, palette.accent);
  put(r.x + 1, r.y + 8, 3, 3, palette.topShade); // pocket
  put(r.x + 4, r.y + 8, 3, 3, palette.topShade);
  put(r.x, r.y + 11, 8, 1, palette.topShade); // hem
  put(r.x, r.y, 1, 12, dark(palette.top, 0.12));
  put(r.x + 7, r.y, 1, 12, dark(palette.top, 0.08));

  r = body.back;
  put(r.x, r.y, r.w, r.h, palette.top);
  put(r.x + 1, r.y, 6, 5, palette.topLight); // hood
  put(r.x + 2, r.y + 1, 4, 3, palette.topShade);
  put(r.x, r.y + 11, 8, 1, palette.topShade);
  put(r.x, r.y, 1, 12, dark(palette.top, 0.12));

  for (const key of ['left', 'right'] as const) {
    const side = body[key];
    put(side.x, side.y, side.w, side.h, palette.topShade);
    put(side.x, side.y, side.w, 2, dark(palette.topShade, 0.2));
    put(side.x, side.y, 1, 12, dark(palette.topShade, 0.12));
  }
  r = body.top;
  put(r.x, r.y, r.w, r.h, palette.topShade);
  put(r.x + 1, r.y + 1, 6, 2, palette.topLight);
  r = body.bottom;
  put(r.x, r.y, r.w, r.h, dark(palette.topShade, 0.3));

  /* ---------------- arms ---------------- */
  const armKeys = [
    { box: SKIN_BOXES.rightArm, overlay: SKIN_BOXES.rightArmOverlay },
    { box: SKIN_BOXES.leftArm, overlay: SKIN_BOXES.leftArmOverlay },
  ] as const;

  for (const { box, overlay } of armKeys) {
    const arm = uvRects(box);
    for (const key of ['front', 'back', 'left', 'right'] as const) {
      const face = arm[key];
      put(face.x, face.y, face.w, face.h, palette.top);
      put(face.x, face.y, face.w, 8, palette.top); // sleeve
      put(face.x, face.y + 7, face.w, 1, palette.topShade); // cuff
      put(face.x, face.y + 8, face.w, 4, palette.skin); // hand
      put(face.x, face.y + 11, face.w, 1, palette.skinShade);
      put(face.x, face.y, 1, 12, dark(key === 'front' ? palette.top : palette.topShade, 0.1));
    }
    const top = arm.top;
    put(top.x, top.y, top.w, top.h, palette.topLight);
    const bottom = arm.bottom;
    put(bottom.x, bottom.y, bottom.w, bottom.h, palette.skinShade);

    const coat = uvRects(overlay);
    put(coat.front.x, coat.front.y + 6, coat.front.w, 2, light(palette.accent, 0.35));
    put(coat.back.x, coat.back.y + 6, coat.back.w, 2, light(palette.accent, 0.2));
  }

  /* ---------------- legs ---------------- */
  const legKeys = [
    { box: SKIN_BOXES.rightLeg, overlay: SKIN_BOXES.rightLegOverlay },
    { box: SKIN_BOXES.leftLeg, overlay: SKIN_BOXES.leftLegOverlay },
  ] as const;

  for (const { box, overlay } of legKeys) {
    const leg = uvRects(box);
    for (const key of ['front', 'back', 'left', 'right'] as const) {
      const face = leg[key];
      put(face.x, face.y, face.w, face.h, palette.pants);
      put(face.x, face.y + 5, face.w, 1, palette.pantsShade); // knee
      put(face.x, face.y + 10, face.w, 2, palette.shoes); // shoe
      put(face.x, face.y, face.w, 1, palette.pantsShade);
      put(face.x, face.y, 1, 12, dark(palette.pants, 0.12));
    }
    const top = leg.top;
    put(top.x, top.y, top.w, top.h, palette.pantsShade);
    const bottom = leg.bottom;
    put(bottom.x, bottom.y, bottom.w, bottom.h, palette.shoes);

    const cuff = uvRects(overlay);
    put(cuff.front.x, cuff.front.y + 10, cuff.front.w, 2, light(palette.accent, 0.15));
  }

  return canvas;
}

export function createStarterSkins(): SkinAsset[] {
  return SKIN_PALETTES.map((entry) => {
    const canvas = paintSkin(entry.palette);
    const dataUrl = canvas.toDataURL('image/png');
    return {
      id: entry.id,
      name: entry.name,
      model: 'classic' as const,
      source: 'builtin' as const,
      dataUrl,
      addedAt: new Date().toISOString(),
    };
  });
}

export function skinPreviewUrl(asset: SkinAsset): string {
  return asset.dataUrl;
}

/* ------------------------------------------------------------------
   Uploads
   ------------------------------------------------------------------ */

export interface SkinValidation {
  ok: boolean;
  width: number;
  height: number;
  dataUrl: string | null;
  error: string | null;
}

/** Reads a PNG or JPEG and normalises it to a 64x64 texture. */
export async function validateSkinFile(file: File): Promise<SkinValidation> {
  const fail = (error: string): SkinValidation => ({
    ok: false,
    width: 0,
    height: 0,
    dataUrl: null,
    error,
  });

  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    return fail('Use a PNG skin texture (JPEG and WebP are converted).');
  }
  if (file.size > 2 * 1024 * 1024) {
    return fail('That file is larger than 2 MB.');
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return fail('That image could not be decoded.');
  }

  const ratio = bitmap.width / bitmap.height;
  const isModern = bitmap.width === bitmap.height && bitmap.width >= 64;
  const isLegacy = ratio === 2 && bitmap.width >= 128;

  if (!isModern && !isLegacy) {
    return fail('Minecraft skins are square 64x64 textures (legacy 2:1 textures also work).');
  }

  const canvas = document.createElement('canvas');
  canvas.width = SKIN_SIZE;
  canvas.height = SKIN_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return fail('The canvas API is unavailable.');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, SKIN_SIZE, SKIN_SIZE);

  if (isLegacy) {
    // Legacy 64x32 textures only define the top half of the modern atlas.
    ctx.drawImage(bitmap, 0, 0, 64, 32, 0, 0, 64, 32);
    const legs = ctx.getImageData(0, 16, 16, 16);
    ctx.putImageData(legs, 16, 48);
  } else {
    ctx.drawImage(bitmap, 0, 0, SKIN_SIZE, SKIN_SIZE);
  }

  const width = bitmap.width;
  const height = bitmap.height;
  bitmap.close();
  return {
    ok: true,
    width,
    height,
    dataUrl: canvas.toDataURL('image/png'),
    error: null,
  };
}

export function makeUploadedSkin(name: string, dataUrl: string): SkinAsset {
  return {
    id: uid('skin'),
    name: name.replace(/\.(png|jpe?g|webp)$/i, '').slice(0, 32) || 'Uploaded skin',
    model: 'classic',
    source: 'upload',
    dataUrl,
    addedAt: new Date().toISOString(),
  };
}
