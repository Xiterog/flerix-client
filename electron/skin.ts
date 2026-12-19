import { microsoftClientId } from './auth';

/**
 * Minecraft profile skin handling.
 *
 * A launcher cannot apply a skin by replacing local textures: Minecraft loads
 * an online account's skin from Mojang's profile service. The official way to
 * change it is POST /minecraft/profile/skins with the Minecraft access token
 * (not the Microsoft OAuth token) and multipart form data.
 */

export interface MinecraftProfileSkin {
  id: string;
  state: string;
  url: string;
  variant?: string;
}

export interface MinecraftProfileCape {
  id: string;
  state: string;
  url: string;
  alias?: string;
}

export interface MinecraftProfile {
  id: string;
  name: string;
  skins: MinecraftProfileSkin[];
  capes: MinecraftProfileCape[];
}

export interface ProfileSummary {
  name: string;
  uuid: string;
  variant: 'classic' | 'slim';
  skinUrl: string | null;
  skinDataUrl: string | null;
  currentCapeUrl: string | null;
  capeUrls: string[];
}

export type SkinErrorCode = 'auth' | 'review' | 'rate-limit' | 'invalid' | 'network';

export type SkinResult<T> =
  | { ok: true; profile: T }
  | { ok: false; error: string; status?: number; code?: SkinErrorCode };

const PROFILE_URL = 'https://api.minecraftservices.com/minecraft/profile';
const SKINS_URL = 'https://api.minecraftservices.com/minecraft/profile/skins';
const REVIEW_URL = 'https://aka.ms/mce-reviewappid';

export function decodeSkinPng(
  dataUrl: string,
): { ok: true; buffer: Buffer } | { ok: false; error: string } {
  const match = /^data:image\/png;base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return { ok: false, error: 'The skin must be a PNG image.' };
  let buffer: Buffer;
  try {
    buffer = Buffer.from(match[1], 'base64');
  } catch {
    return { ok: false, error: 'The skin image could not be read.' };
  }
  if (buffer.length < 33 || buffer.readUInt32BE(0) !== 0x89504e47) {
    return { ok: false, error: 'The skin is not a valid PNG file.' };
  }
  if (buffer.length > 2 * 1024 * 1024) {
    return { ok: false, error: 'The skin file is larger than 2 MB.' };
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width !== 64 || (height !== 64 && height !== 32)) {
    return {
      ok: false,
      error: `Minecraft skins must be 64×64 (or legacy 64×32). This image is ${width}×${height}.`,
    };
  }
  return { ok: true, buffer };
}

function reviewMessage(): string {
  const id = microsoftClientId() ?? '595e9c4d-d76e-41d9-a1f2-992774e9d2bb';
  return `Mojang has not approved this app for the Minecraft API yet (HTTP 403). This is on Mojang's side, not a launcher fault. Submit app ID ${id} at ${REVIEW_URL} for review. Sign-in and skin changes work after Mojang approves it, and no reinstall is needed.`;
}

function isReviewError(status: number, body: string): boolean {
  return status === 403 && /not approved|invalid app|mce-reviewappid|unauthorized/i.test(body);
}

function errorFor(status: number, body: Record<string, unknown>): { error: string; code: SkinErrorCode } {
  const detail =
    typeof body.errorMessage === 'string'
      ? body.errorMessage
      : typeof body.error === 'string'
        ? body.error
        : '';
  if (status === 401) {
    return {
      error: 'The Minecraft session expired. Sign in with Microsoft again on the Accounts page.',
      code: 'auth',
    };
  }
  if (status === 403) {
    if (isReviewError(status, detail)) return { error: reviewMessage(), code: 'review' };
    return { error: detail || 'Mojang rejected this request (HTTP 403).', code: 'auth' };
  }
  if (status === 429) {
    return {
      error: 'Mojang rate-limited this request. Wait a minute, then try again.',
      code: 'rate-limit',
    };
  }
  if (status === 400) {
    return {
      error: detail || 'Mojang rejected the skin image. Use a valid 64×64 PNG skin.',
      code: 'invalid',
    };
  }
  return { error: detail || `Mojang returned HTTP ${status}.`, code: 'network' };
}

async function parseBody(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { errorMessage: text.slice(0, 200) };
  }
}

function parseProfile(data: Record<string, unknown>): MinecraftProfile | null {
  if (typeof data.id !== 'string' || typeof data.name !== 'string') return null;
  const skins = Array.isArray(data.skins)
    ? (data.skins as unknown[])
        .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
        .map((entry) => ({
          id: String(entry.id ?? ''),
          state: String(entry.state ?? ''),
          url: String(entry.url ?? ''),
          variant: typeof entry.variant === 'string' ? entry.variant : undefined,
        }))
        .filter((entry) => entry.url)
    : [];
  const capes = Array.isArray(data.capes)
    ? (data.capes as unknown[])
        .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
        .map((entry) => ({
          id: String(entry.id ?? ''),
          state: String(entry.state ?? ''),
          url: String(entry.url ?? ''),
          alias: typeof entry.alias === 'string' ? entry.alias : undefined,
        }))
        .filter((entry) => entry.url)
    : [];
  return { id: data.id, name: data.name, skins, capes };
}

async function readProfile(accessToken: string): Promise<SkinResult<MinecraftProfile>> {
  let response: Response;
  try {
    response = await fetch(PROFILE_URL, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
  } catch {
    return { ok: false, error: 'Could not reach Mojang. Check the network connection.', code: 'network' };
  }

  if (!response.ok) {
    const body = await parseBody(response);
    if (response.status === 404) {
      return {
        ok: false,
        error: 'This Microsoft account has no Minecraft: Java Edition profile.',
        status: 404,
        code: 'invalid',
      };
    }
    if (response.status === 403) {
      return { ok: false, error: reviewMessage(), status: 403, code: 'review' };
    }
    const mapped = errorFor(response.status, body);
    return { ok: false, ...mapped, status: response.status };
  }

  const profile = parseProfile(await parseBody(response));
  if (!profile) {
    return { ok: false, error: 'Mojang returned an unexpected profile response.', code: 'invalid' };
  }
  return { ok: true, profile };
}

async function downloadPng(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) return null;
    if (buffer.readUInt32BE(0) !== 0x89504e47) return null;
    return `data:image/png;base64,${buffer.toString('base64')}`;
  } catch {
    return null;
  }
}

function activeSkinOf(profile: MinecraftProfile): MinecraftProfileSkin | null {
  return profile.skins.find((entry) => entry.state.toUpperCase() === 'ACTIVE') ?? profile.skins[0] ?? null;
}

async function summarize(profile: MinecraftProfile): Promise<ProfileSummary> {
  const skin = activeSkinOf(profile);
  const capes = profile.capes;
  const activeCape = capes.find((entry) => entry.state.toUpperCase() === 'ACTIVE') ?? null;
  return {
    name: profile.name,
    uuid: profile.id,
    variant: skin?.variant === 'SLIM' ? 'slim' : 'classic',
    skinUrl: skin?.url ?? null,
    skinDataUrl: skin ? await downloadPng(skin.url) : null,
    currentCapeUrl: activeCape?.url ?? null,
    capeUrls: capes.map((entry) => entry.url),
  };
}

/** Uploads a PNG skin and sets it as active on the Minecraft profile. */
export async function uploadMinecraftSkin(
  accessToken: string,
  png: Buffer,
  model: 'classic' | 'slim',
): Promise<{ ok: true; profile: ProfileSummary } | { ok: false; error: string; status?: number; code?: SkinErrorCode }> {
  // Remember the skin that was on the profile, so a request that Mojang
  // accepts without changing the skin is reported instead of shown as applied.
  const before = await readProfile(accessToken);
  const previousUrl = before.ok ? activeSkinOf(before.profile)?.url ?? null : null;

  let response: Response;
  try {
    const form = new FormData();
    form.append('variant', model);
    form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'skin.png');
    response = await fetch(SKINS_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      body: form,
    });
  } catch {
    return { ok: false, error: 'Could not reach Mojang to upload the skin. Check the network connection.', code: 'network' };
  }

  const body = await parseBody(response);
  if (!response.ok) {
    // The skin endpoint can return 403 without a useful body when the app is
    // not approved yet. Treat every 403 as the approval problem unless Mojang
    // says the skin itself is invalid.
    if (response.status === 403) {
      const text = JSON.stringify(body);
      if (/rate|limit/i.test(text)) {
        return {
          ok: false,
          error: 'Mojang rate-limited skin changes. Wait a minute, then try again.',
          status: 403,
          code: 'rate-limit',
        };
      }
      if (!/invalid skin|image|dimension/i.test(text)) {
        return { ok: false, error: reviewMessage(), status: 403, code: 'review' };
      }
    }
    return { ok: false, ...errorFor(response.status, body), status: response.status };
  }

  // Success can be an empty 204 or the updated profile. Always read the
  // profile back so the result reports what Mojang actually stored.
  const updated = await readProfile(accessToken);
  if (!updated.ok) {
    return {
      ok: false,
      error: `Mojang accepted the upload, but the profile could not be read back: ${updated.error}`,
      status: updated.status,
      code: updated.code,
    };
  }
  const summary = await summarize(updated.profile);
  if (!summary.skinDataUrl) {
    return { ok: false, error: 'Mojang accepted the upload, but the new skin is not on the profile yet. Try again in a moment.' };
  }
  const uploadedDataUrl = `data:image/png;base64,${png.toString('base64')}`;
  const newUrl = activeSkinOf(updated.profile)?.url ?? null;
  const skinMatches = summary.skinDataUrl === uploadedDataUrl;
  const urlChanged = newUrl !== null && newUrl !== previousUrl;
  if (!skinMatches && !urlChanged) {
    return {
      ok: false,
      error:
        'Mojang accepted the upload, but the Minecraft profile still shows the old skin. Wait a minute, then try again.',
      code: 'network',
    };
  }
  return { ok: true, profile: summary };
}

/** Reads the current Minecraft skin and cape URLs for an account. */
export async function fetchMinecraftProfile(
  accessToken: string,
): Promise<{ ok: true; profile: ProfileSummary } | { ok: false; error: string; status?: number; code?: SkinErrorCode }> {
  const result = await readProfile(accessToken);
  if (!result.ok) return result;
  return { ok: true, profile: await summarize(result.profile) };
}
