#!/usr/bin/env node
/**
 * Turns the FLX CLIENT installer page art into the 24-bit BMP files that
 * flerix.nsi embeds.
 *
 * The five pages (welcome, terms, options, install, done) are drawn once as
 * HTML in installer/pages.html (840 x 540, Leaf-style dark green theme, the
 * blurred FLX CLIENT key art as the backdrop) and rendered to
 * installer/pages/<name>.png. This script decodes those PNGs and writes:
 *
 *   build/installer/bg_welcome.bmp ... bg_done.bmp   full-window page art
 *   build/installer/chk_on.bmp, chk_off.bmp          checkbox states
 *
 * Every visible element (text, buttons, panels) is part of the page art, so
 * the wizard looks the same on every Windows version. NSIS only adds the
 * live controls and the invisible click targets on top.
 *
 * Plain maths and zlib only: no image tooling is needed, so the output is the
 * same on every build machine.
 */
import { inflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const sourceDir = path.join(root, 'installer', 'pages');
const outDir = path.join(root, 'build', 'installer');
mkdirSync(outDir, { recursive: true });

export const W = 840;
export const H = 540;
export const SIDEBAR_W = 264;

/** Palette shared with installer/pages.html, flerix.nsi and the launcher. */
export const PALETTE = {
  accent: [60, 223, 101], // 3CDF65
  field: [12, 17, 15], // 0C110F
  darkBtnBorder: [40, 55, 47], // 28372F
  white: [255, 255, 255],
};

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));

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
      if (colorType !== 2 && colorType !== 6) throw new Error('Only RGB/RGBA PNG is supported');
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

/** Writes a 24-bit bottom-up BMP with 4-byte aligned rows. */
function writeBmp(file, width, height, pixels) {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowSize * height;
  const buffer = Buffer.alloc(54 + pixelBytes);
  buffer.write('BM', 0, 'ascii');
  buffer.writeUInt32LE(buffer.length, 2);
  buffer.writeUInt32LE(54, 10);
  buffer.writeUInt32LE(40, 14);
  buffer.writeInt32LE(width, 18);
  buffer.writeInt32LE(height, 22);
  buffer.writeUInt16LE(1, 26);
  buffer.writeUInt16LE(24, 28);
  buffer.writeUInt32LE(0, 30);
  buffer.writeUInt32LE(pixelBytes, 34);
  buffer.writeInt32LE(2835, 38);
  buffer.writeInt32LE(2835, 42);
  for (let y = 0; y < height; y++) {
    const srcRow = height - 1 - y;
    let to = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const i = (srcRow * width + x) * 3;
      buffer[to++] = pixels[i + 2];
      buffer[to++] = pixels[i + 1];
      buffer[to++] = pixels[i];
    }
  }
  writeFileSync(file, buffer);
}

/** Small anti-aliased canvas for the 18 x 18 checkbox bitmaps. */
class MiniCanvas {
  constructor(size) {
    this.w = size;
    this.h = size;
    this.data = new Uint8Array(size * size * 3);
    this.fillRect(0, 0, size, size, [11, 15, 12]);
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
    for (let py = Math.floor(y); py < Math.ceil(y + h); py++) {
      for (let px = Math.floor(x); px < Math.ceil(x + w); px++) this.blend(px, py, color, coverage);
    }
  }
  roundedRect(x, y, w, h, r, fill, border = null, borderW = 1) {
    const radius = Math.min(r, w / 2, h / 2);
    const cx = x + w / 2;
    const cy = y + h / 2;
    for (let py = Math.floor(y - 1); py < Math.ceil(y + h + 1); py++) {
      for (let px = Math.floor(x - 1); px < Math.ceil(x + w + 1); px++) {
        const dx = Math.abs(px + 0.5 - cx) - (w / 2 - radius);
        const dy = Math.abs(py + 0.5 - cy) - (h / 2 - radius);
        const dist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;
        const cover = clamp(0.5 - dist);
        if (cover <= 0) continue;
        if (border && borderW > 0 && dist > -borderW) {
          const inner = clamp(0.5 - (dist + borderW));
          if (inner > 0) this.blend(px, py, fill, cover * (0.35 + 0.65 * (1 - inner)));
          this.blend(px, py, border, cover * clamp(inner * 2));
        } else {
          this.blend(px, py, fill, cover);
        }
      }
    }
  }
  line(x1, y1, x2, y2, thickness, color) {
    const half = thickness / 2;
    const vx = x2 - x1;
    const vy = y2 - y1;
    const len2 = vx * vx + vy * vy || 1;
    for (let py = Math.floor(Math.min(y1, y2) - half - 1); py <= Math.ceil(Math.max(y1, y2) + half + 1); py++) {
      for (let px = Math.floor(Math.min(x1, x2) - half - 1); px <= Math.ceil(Math.max(x1, x2) + half + 1); px++) {
        const wx = px + 0.5 - x1;
        const wy = py + 0.5 - y1;
        const t = clamp((wx * vx + wy * vy) / len2);
        const dist = Math.hypot(wx - vx * t, wy - vy * t) - half;
        this.blend(px, py, color, clamp(0.5 - dist));
      }
    }
  }
}

function buildCheckbox(checked) {
  const canvas = new MiniCanvas(18);
  if (checked) {
    canvas.roundedRect(0, 0, 18, 18, 5, PALETTE.accent);
    canvas.line(4.6, 9.2, 7.8, 12.5, 2.1, PALETTE.white);
    canvas.line(7.8, 12.5, 13.3, 5.8, 2.1, PALETTE.white);
  } else {
    canvas.roundedRect(0, 0, 18, 18, 5, PALETTE.field, PALETTE.darkBtnBorder, 1.4);
  }
  return canvas;
}

const pageFiles = [
  ['welcome', 'bg_welcome.bmp'],
  ['terms', 'bg_terms.bmp'],
  ['options', 'bg_options.bmp'],
  ['install', 'bg_install.bmp'],
  ['done', 'bg_done.bmp'],
];

for (const [name, outName] of pageFiles) {
  const source = path.join(sourceDir, `${name}.png`);
  const image = decodePng(readFileSync(source));
  if (image.width !== W || image.height !== H) {
    throw new Error(`${name}.png must be ${W} x ${H}, got ${image.width} x ${image.height}`);
  }
  writeBmp(path.join(outDir, outName), image.width, image.height, image.pixels);
}

for (const [name, canvas] of [
  ['chk_on.bmp', buildCheckbox(true)],
  ['chk_off.bmp', buildCheckbox(false)],
]) {
  writeBmp(path.join(outDir, name), canvas.w, canvas.h, canvas.data);
}

console.log(`setup UI bitmaps written to ${path.relative(root, outDir)}`);
console.log(`  window ${W} x ${H} · sidebar ${SIDEBAR_W}px · #3cdf65 accent · pages from installer/pages`);
