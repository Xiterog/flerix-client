import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import type { LoaderId } from '../src/core/types';

/** Every path the host writes to, derived from the launcher's game directory. */

export function defaultGameDir(): string {
  const appData = process.env.APPDATA ?? app.getPath('appData');
  return path.join(appData, '.flerix');
}

export function resolveGameDir(custom: string | null): string {
  const trimmed = custom?.trim();
  return trimmed ? path.resolve(trimmed) : defaultGameDir();
}

export function sharedRoot(gameDir: string): string {
  return path.join(gameDir, 'shared');
}

export function versionsRoot(gameDir: string): string {
  return path.join(sharedRoot(gameDir), 'versions');
}

export function librariesRoot(gameDir: string): string {
  return path.join(sharedRoot(gameDir), 'libraries');
}

export function assetsRoot(gameDir: string): string {
  return path.join(sharedRoot(gameDir), 'assets');
}

export function instanceDir(gameDir: string, versionId: string, loader: LoaderId): string {
  return path.join(gameDir, 'instances', `${versionId}-${loader}`);
}

export function instanceModsDir(gameDir: string, versionId: string, loader: LoaderId): string {
  return path.join(instanceDir(gameDir, versionId, loader), 'mods');
}

export function logsDir(gameDir: string): string {
  return path.join(gameDir, 'logs');
}

/** The vanilla launcher layout, used because Forge's installer expects it. */
export function launcherLayoutRoot(gameDir: string): string {
  return path.join(gameDir, 'launcher');
}

export async function ensureDir(directory: string): Promise<void> {
  await fs.mkdir(directory, { recursive: true });
}

export async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

/** Turns `group:artifact:version[:classifier][@ext]` into a libraries path. */
export function libraryPathFromName(name: string): string {
  const [coordinates, extension = 'jar'] = name.split('@');
  const parts = coordinates.split(':');
  const [group, artifact, version, classifier] = parts;
  if (!group || !artifact || !version) return name.replace(/[:@]/g, '_');
  const file = classifier
    ? `${artifact}-${version}-${classifier}.${extension}`
    : `${artifact}-${version}.${extension}`;
  return path.join(...group.split('.'), artifact, version, file);
}

export function mavenPathToLocal(gameDir: string, mavenRelativePath: string): string {
  return path.join(librariesRoot(gameDir), ...mavenRelativePath.split('/'));
}
