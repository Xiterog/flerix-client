import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { instanceDir, resolveGameDir } from './paths';
import { BUNDLED_CAPES, FLX_CATALOG } from '../src/core/cosmetics';
import type { LoaderId } from '../src/core/types';

/**
 * FLX client cosmetics.
 *
 * The bundled FLX mod reads `config/flxclient/cosmetics.json` and custom PNG
 * art from `config/flxclient/capes/` and `config/flxclient/cosmetics/` inside
 * the game instance directory. Writing the same files is how the launcher
 * equips items for the real in-game mod.
 */

export const DEFAULT_CAPE_ID = 'flx_original';

export interface CosmeticsTarget {
  gameDir: string | null;
  versionId: string;
  loader: LoaderId;
}

export interface CustomArtItem {
  id: string;
  name: string;
  description: string;
  fileName: string;
  dataUrl: string;
  type: 'cape' | 'cosmetic';
}

export interface CosmeticsState {
  equippedCape: string;
  equippedCosmetics: string[];
  customCapes: CustomArtItem[];
  customCosmetics: CustomArtItem[];
  configPath: string;
  capesDir: string;
  cosmeticsDir: string;
  fromFile: boolean;
}

export type CosmeticsResult =
  | { ok: true; state: CosmeticsState; item?: CustomArtItem }
  | { ok: false; error: string };

/** Mirrors CustomArtLibrary.key() in the FLX mod so item IDs match. */
export function modKey(raw: string): string {
  let key = '';
  for (const char of raw.toLowerCase()) {
    key += /[a-z0-9_-]/.test(char) ? char : '_';
  }
  while (key.startsWith('_')) key = key.slice(1);
  while (key.endsWith('_')) key = key.slice(0, -1);
  return key;
}

function humanLabel(key: string): string {
  const words = key
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return words.join(' ') || 'Untitled';
}

function instanceRoot(target: CosmeticsTarget): string {
  const gameDir = resolveGameDir(target.gameDir);
  const versionId = target.versionId.trim();
  if (!/^[A-Za-z0-9._-]+$/.test(versionId)) {
    throw new Error('The selected Minecraft version is not valid.');
  }
  const loader = target.loader;
  if (!['vanilla', 'fabric', 'forge', 'neoforge'].includes(loader)) {
    throw new Error('The selected loader is not valid.');
  }
  return path.join(instanceDir(gameDir, versionId, loader), 'config', 'flxclient');
}

function directories(root: string) {
  return {
    configPath: path.join(root, 'cosmetics.json'),
    capesDir: path.join(root, 'capes'),
    cosmeticsDir: path.join(root, 'cosmetics'),
  };
}

interface StoredConfig {
  cape: string;
  cosmetics: string[];
  fromFile: boolean;
}

async function readStored(configPath: string): Promise<StoredConfig> {
  try {
    const parsed = JSON.parse(await fs.readFile(configPath, 'utf8')) as {
      cape?: unknown;
      cosmetics?: unknown;
    };
    const cape =
      typeof parsed.cape === 'string' && parsed.cape.trim()
        ? parsed.cape.trim()
        : DEFAULT_CAPE_ID;
    const cosmetics = Array.isArray(parsed.cosmetics)
      ? parsed.cosmetics
          .filter((entry): entry is string => typeof entry === 'string' && entry.length <= 80)
          .filter((entry, index, list) => list.indexOf(entry) === index)
      : [];
    return { cape, cosmetics, fromFile: true };
  } catch {
    return { cape: DEFAULT_CAPE_ID, cosmetics: [], fromFile: false };
  }
}

async function writeStored(
  configPath: string,
  cape: string,
  cosmetics: string[],
): Promise<void> {
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  const payload = JSON.stringify(
    { version: 1, cape, cosmetics: [...new Set(cosmetics)] },
    null,
    2,
  );
  const temp = `${configPath}.tmp`;
  await fs.writeFile(temp, `${payload}\n`, 'utf8');
  try {
    await fs.rename(temp, configPath);
  } catch {
    await fs.rm(configPath, { force: true });
    await fs.rename(temp, configPath);
  }
}

async function readArtDirectory(
  directory: string,
  type: 'cape' | 'cosmetic',
): Promise<CustomArtItem[]> {
  let entries: string[];
  try {
    entries = await fs.readdir(directory);
  } catch {
    return [];
  }
  const items: CustomArtItem[] = [];
  for (const fileName of entries.sort((left, right) => left.localeCompare(right))) {
    if (!fileName.toLowerCase().endsWith('.png')) continue;
    const fullPath = path.join(directory, fileName);
    try {
      const stat = await fs.stat(fullPath);
      if (!stat.isFile() || stat.size === 0 || stat.size > 2 * 1024 * 1024) continue;
      const buffer = await fs.readFile(fullPath);
      if (buffer.length < 24 || buffer.readUInt32BE(0) !== 0x89504e47) continue;
      const key = modKey(fileName.slice(0, -4));
      if (!key) continue;
      const name = humanLabel(key);
      items.push({
        id: `custom_${type}_${key}`,
        name,
        description: `From your ${type === 'cape' ? 'capes' : 'cosmetics'} folder.`,
        fileName,
        dataUrl: `data:image/png;base64,${buffer.toString('base64')}`,
        type,
      });
    } catch {
      // Skip a file that cannot be read; the mod does the same.
    }
  }
  return items;
}

/** Locates the bundled cape PNGs inside the web bundle (dist/capes). */
function bundledCapesDir(): string | null {
  const candidates = [
    path.join(__dirname, '..', 'dist', 'capes'),
    path.join(process.cwd(), 'dist', 'capes'),
    path.join(process.resourcesPath ?? '', 'app.asar', 'dist', 'capes'),
  ];
  for (const candidate of candidates) {
    try {
      if (fsSync.statSync(candidate).isDirectory()) return candidate;
    } catch {
      // Try the next location.
    }
  }
  return null;
}

/**
 * Copies the launcher's bundled capes into the instance art folder. The mod
 * scans that folder for `*.png` and turns each file into a `custom_cape_<key>`
 * item, so a copied file is immediately wearable without a user upload.
 */
export async function ensureBundledCapes(capesDir: string): Promise<void> {
  const source = bundledCapesDir();
  if (!source) return;
  try {
    await fs.mkdir(capesDir, { recursive: true });
  } catch {
    return;
  }
  for (const cape of BUNDLED_CAPES) {
    const from = path.join(source, cape.fileName);
    const to = path.join(capesDir, cape.fileName);
    try {
      const sourceStat = await fs.stat(from);
      if (!sourceStat.isFile()) continue;
      let same = false;
      try {
        const targetStat = await fs.stat(to);
        if (targetStat.isFile() && targetStat.size === sourceStat.size) {
          const [sourceBytes, targetBytes] = await Promise.all([fs.readFile(from), fs.readFile(to)]);
          same = sourceBytes.equals(targetBytes);
        }
      } catch {
        same = false;
      }
      if (!same) await fs.copyFile(from, to);
    } catch {
      // A missing bundled file or a locked target must not stop the launcher.
    }
  }
}

/** Copies the bundled capes into a Minecraft instance's FLX config folder. */
export async function syncBundledCapes(instanceDirPath: string): Promise<void> {
  await ensureBundledCapes(path.join(instanceDirPath, 'config', 'flxclient', 'capes'));
}

async function readState(target: CosmeticsTarget): Promise<CosmeticsState> {
  const root = instanceRoot(target);
  const dirs = directories(root);
  const stored = await readStored(dirs.configPath);
  await ensureBundledCapes(dirs.capesDir);
  const [customCapes, customCosmetics] = await Promise.all([
    readArtDirectory(dirs.capesDir, 'cape'),
    readArtDirectory(dirs.cosmeticsDir, 'cosmetic'),
  ]);
  // Only capes that exist as PNG files (plus the "no cape" sentinel) can be
  // equipped. A missing cape in an old config falls back to no cape.
  const knownCapeIds = new Set([
    DEFAULT_CAPE_ID,
    ...FLX_CATALOG.filter((item) => item.type === 'cape').map((item) => item.id),
    ...customCapes.map((cape) => cape.id),
  ]);
  let equippedCape = stored.cape;
  if (!knownCapeIds.has(equippedCape)) {
    equippedCape = DEFAULT_CAPE_ID;
    if (stored.fromFile) {
      try {
        await writeStored(dirs.configPath, equippedCape, stored.cosmetics);
      } catch {
        // Keep the read result even if the repair write fails.
      }
    }
  }
  return {
    equippedCape,
    equippedCosmetics: stored.cosmetics,
    customCapes,
    customCosmetics,
    configPath: dirs.configPath,
    capesDir: dirs.capesDir,
    cosmeticsDir: dirs.cosmeticsDir,
    fromFile: stored.fromFile,
  };
}

export async function getCosmeticsState(target: CosmeticsTarget): Promise<CosmeticsResult> {
  try {
    return { ok: true, state: await readState(target) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The cosmetic config could not be read.',
    };
  }
}

function validId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,80}$/.test(id);
}

export async function equipCape(
  target: CosmeticsTarget,
  id: string | null,
): Promise<CosmeticsResult> {
  try {
    const root = instanceRoot(target);
    const dirs = directories(root);
    const stored = await readStored(dirs.configPath);
    const next = id && validId(id) ? id : DEFAULT_CAPE_ID;
    await writeStored(dirs.configPath, next, stored.cosmetics);
    return { ok: true, state: await readState(target) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The cape could not be saved.',
    };
  }
}

export async function setCosmeticEquipped(
  target: CosmeticsTarget,
  id: string,
  equipped: boolean,
): Promise<CosmeticsResult> {
  if (!validId(id)) return { ok: false, error: 'That cosmetic ID is not valid.' };
  try {
    const root = instanceRoot(target);
    const dirs = directories(root);
    const stored = await readStored(dirs.configPath);
    const next = new Set(stored.cosmetics);
    if (equipped) next.add(id);
    else next.delete(id);
    await writeStored(dirs.configPath, stored.cape, [...next]);
    return { ok: true, state: await readState(target) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The cosmetic could not be saved.',
    };
  }
}

function decodePng(dataUrl: string): { ok: true; buffer: Buffer } | { ok: false; error: string } {
  const match = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return { ok: false, error: 'Use a PNG image.' };
  let buffer: Buffer;
  try {
    buffer = Buffer.from(match[1], 'base64');
  } catch {
    return { ok: false, error: 'The PNG image could not be read.' };
  }
  if (buffer.length < 24 || buffer.readUInt32BE(0) !== 0x89504e47) {
    return { ok: false, error: 'That file is not a valid PNG image.' };
  }
  if (buffer.length > 8 * 1024 * 1024) {
    return { ok: false, error: 'The image is larger than 8 MB.' };
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width < 2 || height < 2 || width > 2048 || height > 2048) {
    return { ok: false, error: 'Use an image from 2×2 up to 2048×2048 pixels.' };
  }
  return { ok: true, buffer };
}

export async function addCustomArt(
  target: CosmeticsTarget,
  request: { type: 'cape' | 'cosmetic'; name: string; dataUrl: string },
): Promise<CosmeticsResult> {
  const decoded = decodePng(request.dataUrl);
  if (!decoded.ok) return decoded;
  if (request.type !== 'cape' && request.type !== 'cosmetic') {
    return { ok: false, error: 'Unknown cosmetic type.' };
  }
  try {
    const root = instanceRoot(target);
    const dirs = directories(root);
    const directory = request.type === 'cape' ? dirs.capesDir : dirs.cosmeticsDir;
    await fs.mkdir(directory, { recursive: true });
    const base = modKey(request.name.replace(/\.png$/i, '')) || 'art';
    let key = base;
    let suffix = 2;
    for (;;) {
      try {
        await fs.access(path.join(directory, `${key}.png`));
        key = `${base}_${suffix}`;
        suffix += 1;
      } catch {
        break;
      }
    }
    const fileName = `${key}.png`;
    await fs.writeFile(path.join(directory, fileName), decoded.buffer);
    const state = await readState(target);
    const list = request.type === 'cape' ? state.customCapes : state.customCosmetics;
    const item = list.find((entry) => entry.fileName === fileName);
    return { ok: true, state, item };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The custom art could not be saved.',
    };
  }
}

export async function removeCustomArt(
  target: CosmeticsTarget,
  request: { type: 'cape' | 'cosmetic'; id: string },
): Promise<CosmeticsResult> {
  const prefix = request.type === 'cape' ? 'custom_cape_' : 'custom_cosmetic_';
  if (!request.id.startsWith(prefix)) {
    return { ok: false, error: 'Only custom art can be removed.' };
  }
  const key = modKey(request.id.slice(prefix.length));
  if (!key) return { ok: false, error: 'That custom item ID is not valid.' };
  try {
    const root = instanceRoot(target);
    const dirs = directories(root);
    const directory = request.type === 'cape' ? dirs.capesDir : dirs.cosmeticsDir;
    await fs.rm(path.join(directory, `${key}.png`), { force: true });
    const stored = await readStored(dirs.configPath);
    if (request.type === 'cape') {
      const cape = stored.cape === request.id ? DEFAULT_CAPE_ID : stored.cape;
      await writeStored(dirs.configPath, cape, stored.cosmetics);
    } else {
      const cosmetics = stored.cosmetics.filter((entry) => entry !== request.id);
      await writeStored(dirs.configPath, stored.cape, cosmetics);
    }
    return { ok: true, state: await readState(target) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The custom art could not be removed.',
    };
  }
}
