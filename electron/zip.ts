import { inflateRawSync } from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Minimal ZIP reader: enough for the natives archives Minecraft ships, shader
 * and resource pack downloads and Modrinth `.mrpack` files.
 */

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;

function findEndOfCentralDirectory(buffer: Buffer): number {
  const min = Math.max(0, buffer.length - 66_000);
  for (let offset = buffer.length - 22; offset >= min; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) return offset;
  }
  throw new Error('The archive has no end-of-central-directory record.');
}

export interface ZipEntry {
  name: string;
  data: Buffer;
}

/** Reads every regular file in the archive into memory, preserving paths. */
function readEntries(buffer: Buffer): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(buffer);
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);

  const entries: ZipEntry[] = [];
  let pointer = centralOffset;

  for (let index = 0; index < entryCount; index += 1) {
    if (pointer + 46 > buffer.length) break;
    if (buffer.readUInt32LE(pointer) !== CENTRAL_SIGNATURE) break;

    const method = buffer.readUInt16LE(pointer + 10);
    const compressedSize = buffer.readUInt32LE(pointer + 20);
    const nameLength = buffer.readUInt16LE(pointer + 28);
    const extraLength = buffer.readUInt16LE(pointer + 30);
    const commentLength = buffer.readUInt16LE(pointer + 32);
    const localOffset = buffer.readUInt32LE(pointer + 42);
    const rawName = buffer
      .subarray(pointer + 46, pointer + 46 + nameLength)
      .toString('utf8');
    pointer += 46 + nameLength + extraLength + commentLength;

    if (!rawName || rawName.endsWith('/')) continue;
    const name = rawName.replace(/\\/g, '/');
    if (name.includes('..')) continue;

    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);

    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(compressed);
    } else if (method === 8) {
      data = inflateRawSync(compressed);
    } else {
      continue;
    }

    entries.push({ name, data });
  }

  return entries;
}

export function readZipEntries(buffer: Buffer): ZipEntry[] {
  return readEntries(buffer);
}

export interface ExtractOptions {
  suffixes?: string[];
  excludePrefixes?: string[];
  /** Only entries under this prefix are written, with the prefix stripped. */
  prefix?: string;
}

export async function extractZip(
  buffer: Buffer,
  destination: string,
  options: ExtractOptions = {},
): Promise<string[]> {
  const written: string[] = [];

  for (const entry of readEntries(buffer)) {
    let name = entry.name;

    if (options.prefix) {
      if (!name.startsWith(options.prefix)) continue;
      name = name.slice(options.prefix.length);
      if (!name) continue;
    }

    if (options.excludePrefixes?.some((prefix) => entry.name.startsWith(prefix))) continue;
    if (
      options.suffixes?.length &&
      !options.suffixes.some((suffix) => name.toLowerCase().endsWith(suffix))
    ) {
      continue;
    }

    const target = path.join(destination, ...name.split('/'));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, entry.data);
    written.push(target);
  }

  return written;
}
