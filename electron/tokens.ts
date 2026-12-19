import { app, safeStorage } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Microsoft sessions are sealed with Electron's safeStorage, which is backed by
 * DPAPI on Windows. Nothing is ever written in plain text.
 *
 * The sealed payload is the Minecraft session: the Minecraft access token the
 * game needs, its expiry, and the Microsoft refresh token used to renew it.
 */

export interface StoredToken {
  /** The Minecraft access token handed to the game, never a Microsoft token. */
  accessToken: string;
  /** Epoch milliseconds when it expires; 0 for a token from an older build. */
  expiresAt: number;
  /** Microsoft refresh token, sealed with the same key. */
  refreshToken: string | null;
}

function secretPath(accountId: string): string {
  const safe = accountId.replace(/[^A-Za-z0-9_-]/g, '_');
  return path.join(app.getPath('userData'), 'secrets', `${safe}.bin`);
}

export async function saveToken(accountId: string, token: StoredToken): Promise<boolean> {
  if (!safeStorage.isEncryptionAvailable()) return false;
  const sealed = safeStorage.encryptString(JSON.stringify(token));
  const file = secretPath(accountId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, sealed, { mode: 0o600 });
  return true;
}

export async function readToken(accountId: string): Promise<StoredToken | null> {
  if (!safeStorage.isEncryptionAvailable()) return null;
  try {
    const raw = safeStorage.decryptString(await fs.readFile(secretPath(accountId)));
    try {
      const parsed = JSON.parse(raw) as Partial<StoredToken>;
      if (typeof parsed.accessToken !== 'string' || !parsed.accessToken) return null;
      return {
        accessToken: parsed.accessToken,
        expiresAt: Number(parsed.expiresAt ?? 0),
        refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      };
    } catch {
      // Older builds sealed the bare token, which was a Microsoft token and
      // cannot launch Minecraft; report it as expired so the user signs in again.
      return raw ? { accessToken: raw, expiresAt: 0, refreshToken: null } : null;
    }
  } catch {
    return null;
  }
}

export async function removeToken(accountId: string): Promise<void> {
  try {
    await fs.rm(secretPath(accountId), { force: true });
  } catch {
    // Nothing to remove.
  }
}
