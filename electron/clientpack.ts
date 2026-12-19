import { deflateSync } from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';
import { APP_VERSION } from '../src/core/version';

/**
 * The FLERIX menu pack.
 *
 * A launcher cannot change the game's title screen by itself, but Minecraft
 * loads the title logo, the edition line and the splash list from a resource
 * pack. This module builds that pack on disk, enables it in the instance
 * options.txt and leaves the files in place, so the menu shows FLERIX instead
 * of the plain Minecraft wordmark.
 */

const PACK_FILE = 'flerix-client.zip';

/* ------------------------------ PNG ------------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Encodes an RGBA pixel buffer as a PNG. */
function encodePng(width: number, height: number, pixels: Uint8Array): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    Buffer.from(pixels.buffer, pixels.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1,
    );
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

type Rgb = [number, number, number];

const CREAM: Rgb = [244, 234, 211];
const SAND: Rgb = [215, 193, 148];
const NAVY: Rgb = [11, 27, 43];

/** 5x7 block glyphs, enough for FLERIX CLIENT. */
const GLYPHS: Record<string, string[]> = {
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
};

const GLYPH_WIDTH = 5;
const GLYPH_HEIGHT = 7;
const GLYPH_GAP = 1;

function textWidth(text: string, scale: number): number {
  return (text.length * GLYPH_WIDTH + Math.max(0, text.length - 1) * GLYPH_GAP) * scale;
}

function drawText(
  pixels: Uint8Array,
  width: number,
  height: number,
  text: string,
  scale: number,
  color: Rgb,
  originX: number,
  originY: number,
): void {
  let cursor = originX;
  for (const char of text.toUpperCase()) {
    const glyph = GLYPHS[char];
    if (glyph) {
      for (let row = 0; row < GLYPH_HEIGHT; row += 1) {
        for (let column = 0; column < GLYPH_WIDTH; column += 1) {
          if (glyph[row][column] !== '1') continue;
          const left = cursor + column * scale;
          const top = originY + row * scale;
          for (let y = top; y < top + scale && y < height; y += 1) {
            if (y < 0 || left < 0) continue;
            for (let x = left; x < left + scale && x < width; x += 1) {
              const offset = (y * width + x) * 4;
              pixels[offset] = color[0];
              pixels[offset + 1] = color[1];
              pixels[offset + 2] = color[2];
              pixels[offset + 3] = 255;
            }
          }
        }
      }
    }
    cursor += (GLYPH_WIDTH + GLYPH_GAP) * scale;
  }
}

function wordmark(
  width: number,
  height: number,
  text: string,
  scale: number,
  color: Rgb,
  shadowOffset: number,
): Buffer {
  const pixels = new Uint8Array(width * height * 4);
  const left = Math.round((width - textWidth(text, scale)) / 2);
  const top = Math.round((height - GLYPH_HEIGHT * scale) / 2);
  drawText(pixels, width, height, text, scale, NAVY, left + shadowOffset, top + shadowOffset);
  drawText(pixels, width, height, text, scale, color, left, top);
  return encodePng(width, height, pixels);
}

/* ------------------------------ ZIP ------------------------------- */

function dosDateTime(): { time: number; date: number } {
  const now = new Date();
  return {
    time: (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2),
    date: ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(),
  };
}

/** Writes a ZIP with stored entries. Minecraft reads it like any other pack. */
function buildZip(files: Array<{ name: string; data: Buffer }>): Buffer {
  const { time, date } = dosDateTime();
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, file.data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + file.data.length;
  }

  const centralBuffer = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralBuffer, end]);
}

/* --------------------------- pack contents ------------------------ */

const SPLASHES = [
  'FLERIX CLIENT',
  `FLX v${APP_VERSION}`,
  'Launcher by FLERIX',
  'Real files, real flags',
  'Your hardware sets the frames',
  'Built for PvP',
  'Play. Tune. Repeat.',
];

/** The resource pack format the game expects for this Minecraft version. */
export function packFormatFor(versionId: string): number {
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(versionId.trim());
  if (!match) return 15;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3] ?? 0);
  // Year-based versions (26.1 and newer) follow the same release order.
  if (major > 1) {
    if (major < 26) return 104;
    if (minor === 1) return 84;
    if (minor === 2) return 88;
    if (minor === 3) return 97;
    if (minor >= 4) return 104;
    return 84;
  }
  if (minor > 21) return 75;
  if (minor === 21) {
    if (patch >= 11) return 75;
    if (patch >= 9) return 69; // 1.21.9 - 1.21.10
    if (patch >= 7) return 64; // 1.21.7 - 1.21.8
    if (patch === 6) return 63;
    if (patch === 5) return 55;
    if (patch === 4) return 46;
    if (patch >= 2) return 42; // 1.21.2 - 1.21.3
    return 34;
  }
  if (minor === 20) {
    if (patch >= 5) return 32;
    if (patch >= 3) return 22;
    if (patch === 2) return 18;
    return 15;
  }
  if (minor === 19) {
    if (patch >= 4) return 13;
    if (patch === 3) return 12;
    return 9;
  }
  if (minor === 18) return 8;
  if (minor === 17) return 7;
  if (minor === 16) return patch >= 2 ? 6 : 5;
  if (minor === 15) return 5;
  if (minor >= 13) return 4;
  if (minor >= 11) return 3;
  if (minor >= 9) return 2;
  return 1;
}

/**
 * Builds pack.mcmeta for the launching version. Minecraft 1.21.9 (resource
 * format 65) replaced pack_format/supported_formats with min_format and
 * max_format, and rejects a pack that uses only the old fields. Older versions
 * still read pack_format, so each launch writes the fields its game accepts.
 */
function packMetaFor(versionId: string): string {
  const format = packFormatFor(versionId);
  const description = 'FLERIX CLIENT menu branding';
  const pack =
    format >= 65
      ? { description, min_format: format, max_format: format }
      : {
          description,
          pack_format: format,
          supported_formats: { min_inclusive: format, max_inclusive: 64 },
        };
  return JSON.stringify({ pack }, null, 2);
}

/**
 * Minecraft assigns offline players one of 18 default skins from their UUID
 * (wide and slim variants of alex, ari, efe, kai, makena, noor, steve, sunny
 * and zuri), so overriding only Steve would still leave many offline players
 * with the wrong skin. Older versions use steve.png and alex.png directly.
 */
const DEFAULT_SKIN_NAMES = ['alex', 'ari', 'efe', 'kai', 'makena', 'noor', 'steve', 'sunny', 'zuri'];
const DEFAULT_SKIN_TEXTURES = [
  ...['wide', 'slim'].flatMap((build) =>
    DEFAULT_SKIN_NAMES.map((name) => `assets/minecraft/textures/entity/player/${build}/${name}.png`),
  ),
  'assets/minecraft/textures/entity/steve.png',
  'assets/minecraft/textures/entity/alex.png',
];

export interface SkinOverride {
  dataUrl: string;
  model: 'classic' | 'slim';
}

function decodeSkinPng(dataUrl: string): Buffer | null {
  const match = /^data:image\/png;base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  try {
    const buffer = Buffer.from(match[1], 'base64');
    return buffer.length > 0 ? buffer : null;
  } catch {
    return null;
  }
}

export function clientPackBytes(versionId: string, skin: SkinOverride | null = null): Buffer {
  const meta = Buffer.from(packMetaFor(versionId), 'utf8');

  const files = [
    { name: 'pack.mcmeta', data: meta },
    { name: 'pack.png', data: wordmark(64, 64, 'F', 6, CREAM, 1) },
    { name: 'assets/minecraft/textures/gui/title/minecraft.png', data: wordmark(1024, 256, 'FLERIX', 28, CREAM, 8) },
    { name: 'assets/minecraft/textures/gui/title/edition.png', data: wordmark(512, 64, `CLIENT V${APP_VERSION}`, 6, SAND, 3) },
    { name: 'assets/minecraft/texts/splashes.txt', data: Buffer.from(`${SPLASHES.join('\n')}\n`, 'utf8') },
  ];

  // The active skin replaces the default player textures, so offline profiles
  // show it instead of whichever default skin the game picked for their UUID.
  const skinBytes = skin ? decodeSkinPng(skin.dataUrl) : null;
  if (skinBytes) {
    for (const name of DEFAULT_SKIN_TEXTURES) files.push({ name, data: skinBytes });
  }

  return buildZip(files);
}

/* --------------------------- options.txt -------------------------- */

/**
 * Adds the pack to the instance resource pack list without removing anything
 * the player already enabled. A broken list is replaced with a sane default.
 */
export async function applyClientPack(
  instanceDir: string,
  versionId: string,
  skin: SkinOverride | null = null,
): Promise<{ file: string; packFormat: number; skinApplied: boolean }> {
  const packsDir = path.join(instanceDir, 'resourcepacks');
  await fs.mkdir(packsDir, { recursive: true });
  const file = path.join(packsDir, PACK_FILE);
  const skinApplied = Boolean(skin && decodeSkinPng(skin.dataUrl));
  await fs.writeFile(file, clientPackBytes(versionId, skin));

  const optionsFile = path.join(instanceDir, 'options.txt');
  let lines: string[] = [];
  try {
    lines = (await fs.readFile(optionsFile, 'utf8')).split(/\r?\n/);
  } catch {
    lines = [];
  }

  const entry = `file/${PACK_FILE}`;
  const packsIndex = lines.findIndex((line) => line.startsWith('resourcePacks:'));
  let packs: string[] = ['vanilla'];
  if (packsIndex >= 0) {
    try {
      const parsed = JSON.parse(lines[packsIndex].slice('resourcePacks:'.length));
      if (Array.isArray(parsed)) packs = parsed.filter((item): item is string => typeof item === 'string');
    } catch {
      packs = ['vanilla'];
    }
  }
  if (!packs.includes('vanilla')) packs.unshift('vanilla');
  if (!packs.includes(entry)) packs.push(entry);
  const line = `resourcePacks:${JSON.stringify(packs)}`;

  if (packsIndex >= 0) lines[packsIndex] = line;
  else lines.push(line);

  const incompatibleIndex = lines.findIndex((line) => line.startsWith('incompatibleResourcePacks:'));
  if (incompatibleIndex >= 0) {
    try {
      const parsed = JSON.parse(lines[incompatibleIndex].slice('incompatibleResourcePacks:'.length));
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter((item) => item !== entry);
        lines[incompatibleIndex] = `incompatibleResourcePacks:${JSON.stringify(cleaned)}`;
      }
    } catch {
      lines[incompatibleIndex] = 'incompatibleResourcePacks:[]';
    }
  }

  const content = lines.filter((line, index) => line.length > 0 || index < lines.length - 1).join('\n');
  await fs.writeFile(optionsFile, `${content.replace(/\s+$/, '')}\n`, 'utf8');

  return { file, packFormat: packFormatFor(versionId), skinApplied };
}

export { PACK_FILE };
