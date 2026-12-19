import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

const MOD_FILE = 'FLX-Client-1.21.1-1.1.4.jar';
const SUPPORTED_MINECRAFT = ['1.21', '1.21.1'];
export const CLIENT_MOD_MINECRAFT_LABEL = '1.21–1.21.1';

const CANDIDATES = [
  path.join(process.resourcesPath ?? '', 'mods', MOD_FILE),
  path.join(__dirname, '..', 'resources', 'mods', MOD_FILE),
];

/** The client mod is a Fabric mod for Minecraft 1.21 and 1.21.1 only. */
export function clientModSupports(versionId: string, loader: string): boolean {
  return loader === 'fabric' && SUPPORTED_MINECRAFT.includes(versionId.trim());
}

function bundledPath(): string | null {
  for (const candidate of CANDIDATES) {
    try {
      if (fsSync.statSync(candidate).isFile()) return candidate;
    } catch {
      // Try the next location.
    }
  }
  return null;
}

export { MOD_FILE };

export async function ensureClientMod(instanceModsDir: string): Promise<{ source: string; target: string; bundled: boolean } | null> {
  const source = bundledPath();
  if (!source) return null;

  await fs.mkdir(instanceModsDir, { recursive: true });
  const target = path.join(instanceModsDir, MOD_FILE);
  await fs.copyFile(source, target);
  const bundled = true;
  return { source, target, bundled };
}
