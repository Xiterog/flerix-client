#!/usr/bin/env node
/**
 * Draws the NSIS setup screen backgrounds and small state bitmaps into
 * build/installer. All text is drawn by NSIS with the Windows UI font, so only
 * shapes, the FLX mark, sidebar dots and the decorative block figure live here.
 *
 * Plain maths and zlib only: no image tooling is needed, so the output is the
 * same on every build machine.
 */
import { inflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'build', 'installer');
mkdirSync(outDir, { recursive: true });

export const W = 840;
export const H = 540;
export const SIDEBAR_W = 272;

/** Palette shared with flerix.nsi and the launcher: near-black, green accent. */
export const PALETTE = {
  main: [9, 13, 11],             // 090D0B launcher void
  sidebar: [12, 17, 14],         // 0C110E launcher background
  divider: [30, 42, 36],         // 1E2A24
  accent: [60, 223, 101],        // 3CDF65 launcher green
  accentEdge: [115, 232, 144],   // 73E890
  dotPending: [46, 58, 52],      // 2E3A34
  card: [18, 26, 21],            // 121A15
  row: [22, 30, 25],             // 161E19
  border: [30, 43, 36],          // 1E2B24
  field: [12, 17, 15],           // 0C110F
  darkBtn: [18, 26, 22],         // 121A16
  darkBtnBorder: [40, 55, 47],   // 28372F
  track: [24, 34, 28],           // 18221C
  checkAccent: [60, 223, 101],   // 3CDF65
  checkEdge: [26, 36, 31],       // 1A241F
  white: [255, 255, 255],
};

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const hex = (color) => `#${color.map((c) => c.toString(16).padStart(2, '0')).join('')}`;

class Canvas {
  constructor(width, height, fill) {
    this.w = width;
    this.h = height;
    this.data = new Uint8Array(width * height * 3);
    if (fill) this.fillRect(0, 0, width, height, fill);
  }

  blend(x, y, color, coverage = 1) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || coverage <= 0) return;
    const i = (y * this.w + x) * 3;
    const a = clamp(coverage);
    this.data[i] = Math.round(this.data[i] * (1 - a) + color[0] * a);
    this.data[i + 1] = Math.round(this.data[i + 1] * (1 - a) + color[1] * a);
    this.data[i + 2] = Math.round(this.data[i + 2] * (1 - a) + color[2] * a);
  }

  fillRect(x, y, w, h, color, coverage = 1) {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.ceil(x + w));
    const y1 = Math.min(this.h, Math.ceil(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) this.blend(px, py, color, coverage);
    }
  }

  roundedRect(x, y, w, h, r, fill, border = null, borderW = 1) {
    const radius = Math.min(r, w / 2, h / 2);
    const hw = w / 2;
    const hh = h / 2;
    const cx = x + hw;
    const cy = y + hh;
    const x0 = Math.max(0, Math.floor(x - 1));
    const y0 = Math.max(0, Math.floor(y - 1));
    const x1 = Math.min(this.w, Math.ceil(x + w + 1));
    const y1 = Math.min(this.h, Math.ceil(y + h + 1));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const dx = Math.abs(px + 0.5 - cx) - (hw - radius);
        const dy = Math.abs(py + 0.5 - cy) - (hh - radius);
        const dist =
          Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;
        const cover = clamp(0.5 - dist);
        if (cover > 0) {
          if (border && borderW > 0 && dist > -borderW) {
            // Border colour only on the rim; the inner fill stays flat so the
            // native button label can sit on it without a visible rectangle.
            const inner = clamp(0.5 - (dist + borderW));
            if (inner > 0) this.blend(px, py, fill, cover * (0.35 + 0.65 * (1 - inner)));
            this.blend(px, py, border, cover * clamp(inner * 2));
          } else {
            this.blend(px, py, fill, cover);
          }
        }
      }
    }
  }

  circle(cx, cy, r, color) {
    for (let py = Math.floor(cy - r - 1); py <= Math.ceil(cy + r + 1); py++) {
      for (let px = Math.floor(cx - r - 1); px <= Math.ceil(cx + r + 1); px++) {
        const dist = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - r;
        this.blend(px, py, color, clamp(0.5 - dist));
      }
    }
  }

  ring(cx, cy, r, thickness, color) {
    const mid = r + thickness / 2;
    for (let py = Math.floor(cy - mid - 1); py <= Math.ceil(cy + mid + 1); py++) {
      for (let px = Math.floor(cx - mid - 1); px <= Math.ceil(cx + mid + 1); px++) {
        const dist = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
        const edge = Math.abs(dist - mid) - thickness / 2;
        this.blend(px, py, color, clamp(0.5 - edge));
      }
    }
  }

  line(x1, y1, x2, y2, thickness, color) {
    const half = thickness / 2;
    const minX = Math.floor(Math.min(x1, x2) - half - 1);
    const maxX = Math.ceil(Math.max(x1, x2) + half + 1);
    const minY = Math.floor(Math.min(y1, y2) - half - 1);
    const maxY = Math.ceil(Math.max(y1, y2) + half + 1);
    const vx = x2 - x1;
    const vy = y2 - y1;
    const len2 = vx * vx + vy * vy || 1;
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const wx = px + 0.5 - x1;
        const wy = py + 0.5 - y1;
        const t = clamp((wx * vx + wy * vy) / len2);
        const dist = Math.hypot(wx - vx * t, wy - vy * t) - half;
        this.blend(px, py, color, clamp(0.5 - dist));
      }
    }
  }

  /** Screen blend, used for the white FLX eagle mark on dark surfaces. */
  screen(x, y, color, coverage = 1) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || coverage <= 0) return;
    const i = (y * this.w + x) * 3;
    const a = clamp(coverage);
    for (let c = 0; c < 3; c++) {
      const src = color[c];
      const dst = this.data[i + c];
      const out = 255 - ((255 - dst) * (255 - src)) / 255;
      this.data[i + c] = Math.round(dst * (1 - a) + out * a);
    }
  }

  toBmp() {
    const rowSize = Math.ceil((this.w * 3) / 4) * 4;
    const pixelBytes = rowSize * this.h;
    const buffer = Buffer.alloc(54 + pixelBytes);
    buffer.write('BM', 0, 'ascii');
    buffer.writeUInt32LE(buffer.length, 2);
    buffer.writeUInt32LE(54, 10);
    buffer.writeUInt32LE(40, 14);
    buffer.writeInt32LE(this.w, 18);
    buffer.writeInt32LE(this.h, 22);
    buffer.writeUInt16LE(1, 26);
    buffer.writeUInt16LE(24, 28);
    buffer.writeUInt32LE(0, 30);
    buffer.writeUInt32LE(pixelBytes, 34);
    buffer.writeInt32LE(2835, 38);
    buffer.writeInt32LE(2835, 42);
    for (let y = 0; y < this.h; y++) {
      const srcRow = this.h - 1 - y;
      let to = 54 + y * rowSize;
      for (let x = 0; x < this.w; x++) {
        const i = (srcRow * this.w + x) * 3;
        buffer[to++] = this.data[i + 2];
        buffer[to++] = this.data[i + 1];
        buffer[to++] = this.data[i];
      }
    }
    return buffer;
  }
}

/** Minimal 8-bit RGB/RGBA PNG decoder (no interlacing). */
function decodePng(buffer) {
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error('Only 8-bit PNG is supported');
      colorType = data[9];
      if (data[12] !== 0) throw new Error('Interlaced PNG is not supported');
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') break;
    offset += 12 + length;
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(width * height * 3);
  const prev = Buffer.alloc(stride);
  const line = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const start = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i++) {
      const x = raw[start + i];
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let value = x;
      if (filter === 1) value = x + a;
      else if (filter === 2) value = x + b;
      else if (filter === 3) value = x + ((a + b) >> 1);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      line[i] = value & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const to = (y * width + x) * 3;
      pixels[to] = line[x * channels];
      pixels[to + 1] = line[x * channels + 1];
      pixels[to + 2] = line[x * channels + 2];
    }
    line.copy(prev);
  }
  return { width, height, pixels };
}

const eagle = decodePng(readFileSync(path.join(root, 'public', 'images', 'eagle-mark.png')));

/**
 * Draws the eagle mark (cropped inside its rounded square) at a target size
 * with screen blending, so only the white bird and glow show on dark ink.
 */
function drawEagle(canvas, x, y, size, strength = 0.85) {
  const margin = 0.1;
  const sx = eagle.width * margin;
  const sy = eagle.height * margin;
  const sw = eagle.width * (1 - 2 * margin);
  const sh = eagle.height * (1 - 2 * margin);
  const scaleX = sw / size;
  const scaleY = sh / size;
  for (let py = 0; py < size; py++) {
    const y0 = Math.floor(sy + py * scaleY);
    const y1 = Math.max(y0 + 1, Math.floor(sy + (py + 1) * scaleY));
    for (let px = 0; px < size; px++) {
      const x0 = Math.floor(sx + px * scaleX);
      const x1 = Math.max(x0 + 1, Math.floor(sx + (px + 1) * scaleX));
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let yy = y0; yy < y1 && yy < eagle.height; yy++) {
        for (let xx = x0; xx < x1 && xx < eagle.width; xx++) {
          const i = (yy * eagle.width + xx) * 3;
          r += eagle.pixels[i];
          g += eagle.pixels[i + 1];
          b += eagle.pixels[i + 2];
          count += 1;
        }
      }
      if (!count) continue;
      // Screen only the bright parts; the source's black background vanishes.
      const color = [r / count, g / count, b / count];
      const luma = (color[0] + color[1] + color[2]) / 3;
      if (luma < 14) continue;
      const boost = Math.min(1, (luma - 14) / 60);
      canvas.screen(x + px, y + py, color, strength * boost);
    }
  }
}

function drawSidebar(canvas, activeIndex) {
  canvas.fillRect(0, 0, SIDEBAR_W, H, PALETTE.sidebar);
  canvas.fillRect(SIDEBAR_W - 1, 0, 1, H, PALETTE.divider);
  drawEagle(canvas, 26, 26, 24, 0.95);

  const stepY = [176, 210, 244, 278, 312];
  stepY.forEach((cy, index) => {
    const color = index <= activeIndex ? PALETTE.accent : PALETTE.dotPending;
    canvas.circle(34, cy, index === activeIndex ? 4.6 : 4, color);
    if (index === activeIndex) {
      canvas.ring(34, cy, 7.5, 1, [40, 62, 50]);
    }
  });
}

/**
 * A subdued block figure in the lower right corner, like a player standing
 * in the dark behind the setup pages. Dark ink only, so text stays readable.
 */
function drawFigure(canvas) {
  const hair = [26, 36, 30];
  const hairLight = [36, 48, 40];
  const hairDark = [18, 25, 21];
  const skin = [78, 72, 68];
  const skinDark = [56, 52, 50];
  const shirt = [26, 38, 31];
  const shirtDark = [19, 28, 23];
  const shirtLight = [36, 50, 41];
  const pants = [17, 24, 20];

  // head and hair
  canvas.fillRect(724, 388, 84, 68, hair);
  canvas.fillRect(732, 380, 60, 12, hairLight);
  canvas.fillRect(724, 388, 12, 68, hairDark);
  canvas.fillRect(796, 388, 12, 68, hairDark);
  canvas.fillRect(740, 396, 8, 44, hairLight);
  canvas.fillRect(772, 404, 8, 40, hairLight);
  canvas.fillRect(724, 452, 46, 16, skin);
  canvas.fillRect(770, 452, 38, 16, skinDark);
  // neck
  canvas.fillRect(748, 464, 36, 14, skinDark);
  // torso and shoulder
  canvas.fillRect(688, 474, 112, 66, shirt);
  canvas.fillRect(688, 474, 112, 10, shirtDark);
  canvas.fillRect(780, 484, 32, 56, shirtLight);
  canvas.fillRect(708, 492, 56, 10, shirtDark);
  // arm reaching forward
  canvas.fillRect(648, 486, 44, 34, shirtDark);
  canvas.fillRect(628, 514, 52, 26, skin);
  canvas.fillRect(616, 524, 18, 16, skinDark);
  // legs
  canvas.fillRect(700, 520, 104, 20, pants);
}

function pageBase(activeIndex) {
  const canvas = new Canvas(W, H, PALETTE.main);
  drawFigure(canvas);
  drawSidebar(canvas, activeIndex);
  return canvas;
}

function accentButton(canvas, x, y, w, h) {
  canvas.roundedRect(x, y, w, h, 10, PALETTE.accent, PALETTE.accentEdge, 1);
}

function darkButton(canvas, x, y, w, h) {
  canvas.roundedRect(x, y, w, h, 10, PALETTE.darkBtn, PALETTE.darkBtnBorder, 1);
}

function buildWelcome() {
  const canvas = pageBase(0);
  accentButton(canvas, 708, 480, 100, 40);
  return canvas;
}

function buildTerms() {
  const canvas = pageBase(1);
  // Link card with two rows
  canvas.roundedRect(332, 204, 476, 118, 12, PALETTE.card, PALETTE.border, 1);
  canvas.roundedRect(344, 216, 452, 44, 9, PALETTE.row, PALETTE.border, 1);
  canvas.roundedRect(344, 268, 452, 44, 9, PALETTE.row, PALETTE.border, 1);
  // Small green external-link arrows at the right of both rows.
  for (const cy of [238, 290]) {
    canvas.line(764, cy + 6, 776, cy - 6, 1.7, PALETTE.accent);
    canvas.line(768, cy - 6, 776, cy - 6, 1.7, PALETTE.accent);
    canvas.line(776, cy - 6, 776, cy + 2, 1.7, PALETTE.accent);
  }
  // Checkbox sits at 332,344 (bitmap drawn by NSIS), then Back and Next.
  accentButton(canvas, 708, 480, 100, 40);
  return canvas;
}

function buildOptions() {
  const canvas = pageBase(2);
  // Install folder field and Browse button
  canvas.roundedRect(332, 190, 392, 42, 9, PALETTE.field, PALETTE.border, 1);
  darkButton(canvas, 736, 190, 72, 42);
  // Checkboxes sit at 332,254 and 332,292 (bitmaps drawn by NSIS).
  accentButton(canvas, 708, 480, 100, 40);
  return canvas;
}

function buildInstall() {
  const canvas = pageBase(3);
  drawEagle(canvas, 332, 152, 30, 0.95);
  // Progress track; the native progress bar is drawn over this at 332,258.
  canvas.roundedRect(332, 258, 450, 6, 3, PALETTE.track);
  darkButton(canvas, 712, 480, 96, 40);
  return canvas;
}

function buildDone() {
  const canvas = pageBase(4);
  // Green check ring
  const cx = 360;
  const cy = 170;
  canvas.circle(cx, cy, 26, [15, 24, 19]);
  canvas.ring(cx, cy, 23.5, 2.6, PALETTE.accent);
  canvas.line(347.5, 171, 357, 180.5, 3.4, PALETTE.accent);
  canvas.line(357, 180.5, 373, 160.5, 3.4, PALETTE.accent);
  accentButton(canvas, 332, 302, 212, 42);
  darkButton(canvas, 712, 480, 96, 40);
  return canvas;
}

function buildCheckbox(checked) {
  const canvas = new Canvas(18, 18);
  if (checked) {
    canvas.roundedRect(0, 0, 18, 18, 4, PALETTE.checkAccent);
    canvas.line(4.5, 9.2, 7.8, 12.6, 2.1, PALETTE.white);
    canvas.line(7.8, 12.6, 13.4, 5.6, 2.1, PALETTE.white);
  } else {
    canvas.roundedRect(0, 0, 18, 18, 4, PALETTE.field, PALETTE.darkBtnBorder, 1.4);
  }
  return canvas;
}

const pages = [
  ['bg_welcome.bmp', buildWelcome()],
  ['bg_terms.bmp', buildTerms()],
  ['bg_options.bmp', buildOptions()],
  ['bg_install.bmp', buildInstall()],
  ['bg_done.bmp', buildDone()],
  ['chk_on.bmp', buildCheckbox(true)],
  ['chk_off.bmp', buildCheckbox(false)],
];

for (const [name, canvas] of pages) {
  writeFileSync(path.join(outDir, name), canvas.toBmp());
}

console.log(`setup UI bitmaps written to ${path.relative(root, outDir)}`);
console.log(`  window ${W} x ${H} · sidebar ${SIDEBAR_W}px · ${hex(PALETTE.accent)} accent`);
