import fs from 'node:fs/promises';
import path from 'node:path';
import { readZipEntries } from './zip';

/**
 * Reads the Java class-file version of the mods in an instance.
 *
 * A mod compiled for a newer Java than the runtime crashes the whole game with
 * `UnsupportedClassVersionError`, and Minecraft itself only declares its own
 * requirement (1.20.1 asks for Java 17 even though Veinminer 2.0.7 needs 21).
 * Scanning the jars before launch turns that crash into a checked requirement.
 */

export interface ModJavaRequirement {
  /** Highest class-file major version found, or null when no class was read. */
  major: number | null;
  /** Display names of the mods that need that major version. */
  mods: string[];
}

const MAX_DEPTH = 2;

function classMajor(data: Buffer): number | null {
  if (data.length < 8 || data.readUInt32BE(0) !== 0xcafebabe) return null;
  const major = data.readUInt16BE(6);
  return major >= 45 && major <= 120 ? major : null;
}

function modName(buffer: Buffer, fallback: string): string {
  try {
    const entries = readZipEntries(buffer);
    const meta = entries.find((entry) => entry.name === 'fabric.mod.json');
    if (!meta) return fallback;
    const parsed = JSON.parse(meta.data.toString('utf8')) as { name?: unknown; id?: unknown };
    if (typeof parsed.name === 'string' && parsed.name.trim()) {
      return parsed.name.trim();
    }
    if (typeof parsed.id === 'string' && parsed.id.trim()) return parsed.id.trim();
  } catch {
    // A jar without readable metadata still counts by file name.
  }
  return fallback;
}

function scanJar(buffer: Buffer, depth: number): number | null {
  let highest: number | null = null;
  let entries;
  try {
    entries = readZipEntries(buffer);
  } catch {
    return null;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('META-INF/versions/')) continue;
    if (entry.name.endsWith('.class')) {
      const major = classMajor(entry.data);
      if (major !== null && (highest === null || major > highest)) highest = major;
      continue;
    }
    if (depth < MAX_DEPTH && entry.name.toLowerCase().endsWith('.jar')) {
      const nested = scanJar(entry.data, depth + 1);
      if (nested !== null && (highest === null || nested > highest)) highest = nested;
    }
  }

  return highest;
}

/** Highest Java class-file version any enabled mod needs, with their names. */
export async function requiredJavaForMods(modsDir: string): Promise<ModJavaRequirement> {
  let files: string[] = [];
  try {
    const entries = await fs.readdir(modsDir, { withFileTypes: true });
    files = entries
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.jar'))
      .map((entry) => entry.name);
  } catch {
    return { major: null, mods: [] };
  }

  const perMod: Array<{ name: string; major: number }> = [];
  for (const file of files) {
    try {
      const buffer = await fs.readFile(path.join(modsDir, file));
      const major = scanJar(buffer, 0);
      if (major !== null) {
        perMod.push({ name: modName(buffer, file.replace(/\.jar$/i, '')), major });
      }
    } catch {
      // An unreadable jar is reported by Fabric Loader, not by this scan.
    }
  }

  if (!perMod.length) return { major: null, mods: [] };
  const highest = Math.max(...perMod.map((entry) => entry.major));
  return {
    major: highest,
    mods: perMod
      .filter((entry) => entry.major === highest)
      .map((entry) => entry.name)
      .sort((left, right) => left.localeCompare(right)),
  };
}

/** The Java feature version a class-file major version belongs to. */
export function javaVersionOfClassMajor(major: number): number {
  if (major <= 48) return 8;
  return major - 44;
}
