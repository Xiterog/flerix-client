import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathExists } from './paths';

/** Network helpers: JSON, streaming downloads, hash verification. */

export async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'FLERIX-CLIENT/1.2.3', Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }
  return (await response.json()) as T;
}

export async function sha1OfFile(file: string): Promise<string> {
  const handle = await fs.open(file, 'r');
  try {
    const hash = createHash('sha1');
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

export interface DownloadOptions {
  url: string;
  destination: string;
  sha1?: string | null;
  size?: number | null;
  verify: boolean;
  onProgress?: (received: number, total: number) => void;
}

/**
 * Downloads a file to disk. When a hash is supplied and verification is on,
 * an existing file is reused only if its hash still matches.
 */
export async function downloadFile(options: DownloadOptions): Promise<void> {
  const { url, destination, sha1, size, verify, onProgress } = options;

  if (await pathExists(destination)) {
    if (!verify || !sha1) {
      onProgress?.(size ?? 0, size ?? 0);
      return;
    }
    if ((await sha1OfFile(destination)) === sha1) {
      onProgress?.(size ?? 0, size ?? 0);
      return;
    }
    await fs.rm(destination, { force: true });
  }

  await fs.mkdir(path.dirname(destination), { recursive: true });
  const response = await fetch(url, {
    headers: { 'User-Agent': 'FLERIX-CLIENT/1.1.6' },
  });
  if (!response.ok || !response.body) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }

  const total = Number(response.headers.get('content-length')) || size || 0;
  let received = 0;

  const source = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
  const transformed = source.on('data', (chunk: Buffer) => {
    received += chunk.length;
    onProgress?.(received, total);
  });

  const temp = `${destination}.part`;
  await pipeline(transformed, createWriteStream(temp));
  await fs.rename(temp, destination);

  if (verify && sha1) {
    const actual = await sha1OfFile(destination);
    if (actual !== sha1) {
      await fs.rm(destination, { force: true });
      throw new Error(`Checksum mismatch for ${path.basename(destination)}`);
    }
  }
}
