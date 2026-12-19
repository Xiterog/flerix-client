import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { downloadFile, fetchJson } from './http';
import { extractZip } from './zip';

/**
 * Downloads a Java runtime when no installed Java can run the selected mods.
 *
 * Eclipse Temurin publishes a small Windows JRE zip per feature release. The
 * archive is fetched to <gameDir>/runtimes, verified by SHA-256 and unpacked
 * once, so later launches reuse it.
 */

interface AdoptiumAsset {
  binary?: {
    package?: {
      link?: string;
      checksum?: string;
      name?: string;
    };
  };
}

async function sha256OfFile(file: string): Promise<string> {
  const handle = await fs.open(file, 'r');
  try {
    const hash = createHash('sha256');
    const buffer = Buffer.allocUnsafe(1024 * 256);
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
    }
    return hash.digest('hex');
  } finally {
    await handle.close();
  }
}

async function findJavaExe(root: string): Promise<string | null> {
  const direct = path.join(root, 'bin', 'java.exe');
  try {
    await fs.access(direct);
    return direct;
  } catch {
    // The archive root is one folder down.
  }
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(root, entry.name, 'bin', 'java.exe');
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Keep looking.
    }
  }
  return null;
}

export interface RuntimeResult {
  path: string | null;
  error?: string;
}

/** Makes sure a Java <major> runtime is on disk, downloading Temurin once. */
export async function ensureJavaRuntime(
  major: number,
  gameDir: string,
  log: (text: string) => void,
): Promise<RuntimeResult> {
  if (process.platform !== 'win32') {
    return { path: null, error: 'Automatic Java download is only implemented for Windows.' };
  }
  if (major < 17) {
    return { path: null, error: `Java ${major} is too old to download automatically.` };
  }

  const root = path.join(gameDir, 'runtimes', `temurin-${major}`);
  const existing = await findJavaExe(root);
  if (existing) return { path: existing };

  try {
    log(`No installed Java fits this launch, so FLERIX is fetching Java ${major}.`);
    const url =
      `https://api.adoptium.net/v3/assets/latest/${major}/hotspot` +
      '?architecture=x64&image_type=jre&os=windows&vendor=eclipse';
    const assets = await fetchJson<AdoptiumAsset[]>(url);
    const pkg = assets[0]?.binary?.package;
    if (!pkg?.link || !pkg.checksum) {
      return { path: null, error: `No Java ${major} build was published by Temurin.` };
    }

    await fs.mkdir(root, { recursive: true });
    const archive = path.join(root, pkg.name ?? `temurin-${major}.zip`);
    let lastPercent = -1;
    await downloadFile({
      url: pkg.link,
      destination: archive,
      verify: false,
      onProgress: (received, total) => {
        if (!total) return;
        const percent = Math.floor((received / total) * 100);
        if (percent >= lastPercent + 10) {
          lastPercent = percent;
          log(`Java ${major} download: ${percent}%`);
        }
      },
    });

    const digest = await sha256OfFile(archive);
    if (digest.toLowerCase() !== pkg.checksum.toLowerCase()) {
      await fs.rm(archive, { force: true });
      return { path: null, error: `The Java ${major} download failed its SHA-256 check.` };
    }

    log(`Unpacking Java ${major}.`);
    const buffer = await fs.readFile(archive);
    await extractZip(buffer, root);
    await fs.rm(archive, { force: true });

    const java = await findJavaExe(root);
    if (!java) {
      return { path: null, error: `The Java ${major} archive did not contain bin/java.exe.` };
    }
    return { path: java };
  } catch (error) {
    return {
      path: null,
      error: error instanceof Error ? error.message : 'The Java download failed.',
    };
  }
}
