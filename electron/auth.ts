/**
 * Microsoft sign-in for Minecraft: Java Edition.
 *
 * The chain is the official one: device code → Microsoft token → Xbox Live
 * user token → XSTS token → Minecraft access token → Minecraft profile.
 *
 * The token Minecraft needs at launch is the Minecraft access token from
 * `login_with_xbox`, NOT the Microsoft OAuth token: the OAuth token is only
 * used to reach Xbox Live. The refresh token is Microsoft's, and is used to
 * mint a new Minecraft token when the old one expires.
 *
 * A client ID is required. Register a public client application in Entra ID with
 * the "Mobile and desktop applications" platform, enable "Allow public client
 * flows", then put its ID in MICROSOFT_CLIENT_ID below (it is not a secret, so
 * it is compiled in and ships with the installer).
 */

// Minecraft accounts are personal Microsoft accounts. The XboxLive.signin
// scope only works on the consumers tenant; common returns errors after
// the user approves the device code.
const OAUTH = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
const SCOPE = 'XboxLive.signin offline_access';
const XBL = 'https://user.auth.xboxlive.com/user/authenticate';
const XSTS = 'https://xsts.auth.xboxlive.com/xsts/authorize';
const MC_LOGIN = 'https://api.minecraftservices.com/authentication/login_with_xbox';
const MC_PROFILE = 'https://api.minecraftservices.com/minecraft/profile';

/**
 * The Entra application (client) ID of the FLERIX app, compiled in so the
 * installed build needs no environment variable. This is a public identifier,
 * not a secret. Keep it empty only while the app has no registration.
 */
const MICROSOFT_CLIENT_ID = '595e9c4d-d76e-41d9-a1f2-992774e9d2bb';
// When the FLERIX app is registered in Microsoft Entra, put its client ID
// in MICROSOFT_CLIENT_ID and rebuild. Until then, the launcher falls back to
// FLERIX_MS_CLIENT_ID at runtime, and with no ID at all it will only start
// offline/forum-style Minecraft sessions, never Microsoft sign-in.

/**
 * The Microsoft OAuth policies this client must follow. A real Entra public
 * client for Minecraft sign-in uses these in production; the placeholder ID
 * in this file is not a real policy source, so this comment is the only place
 * the current policy is recorded until the real client ID is added.
 *
 * - Authorization endpoint: https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize
 * - Device code endpoint:   https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode
 * - Token endpoint:         https://login.microsoftonline.com/consumers/oauth2/v2.0/token
 * - Tenant:                 consumers (personal Microsoft accounts)
 * - Platform:              Mobile and desktop applications (public client)
 * - Allowed flows:          Allow public client flows enabled
 * - Scope used by FLERIX:  XboxLive.signin offline_access
 */
export interface DeviceCodeStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  intervalSeconds: number;
}

export interface MinecraftSession {
  name: string;
  uuid: string;
  /** The Minecraft access token the game accepts. */
  accessToken: string;
  /** Epoch milliseconds when the Minecraft token expires. */
  expiresAt: number;
  /** Microsoft refresh token, or null when Microsoft did not send one. */
  refreshToken: string | null;
}

export type DeviceCodePoll =
  | { state: 'pending' }
  | ({ state: 'done' } & MinecraftSession)
  | { state: 'error'; message: string };

export type RefreshResult =
  | ({ ok: true } & MinecraftSession)
  | { ok: false; error: string };

export function microsoftClientId(): string | null {
  const compiled = MICROSOFT_CLIENT_ID.trim();
  if (compiled && compiled.length > 8) return compiled;
  const value = process.env.FLERIX_MS_CLIENT_ID?.trim();
  return value && value.length > 8 ? value : null;
}

/** Throws when Microsoft sign-in cannot work because no client ID is compiled
 * and no FLERIX_MS_CLIENT_ID is set. */
function requireClientId(): string {
  const id = microsoftClientId();
  if (!id) {
    throw new Error(
      'Microsoft sign-in is not configured in this build. Register a public client application in Microsoft Entra ID, set the Mobile and desktop applications platform on it, enable Allow public client flows, then put its client ID in MICROSOFT_CLIENT_ID in electron/auth.ts or set FLERIX_MS_CLIENT_ID.',
    );
  }
  return id;
}

async function postForm(
  url: string,
  body: Record<string, string>,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams(body).toString(),
  });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { error_description: text.slice(0, 300) };
  }
  return { status: response.status, data };
}

async function postJson<T>(
  url: string,
  body: unknown,
  token?: string,
): Promise<{ status: number; data: T & { XErr?: number; error?: string; errorMessage?: string }; text: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let data = {} as T & { XErr?: number; error?: string; errorMessage?: string };
  try {
    data = (text ? JSON.parse(text) : {}) as T & { XErr?: number; error?: string; errorMessage?: string };
  } catch {
    data = { errorMessage: text.slice(0, 300) } as T & { XErr?: number; error?: string; errorMessage?: string };
  }
  return { status: response.status, data, text };
}

export async function startDeviceCode(): Promise<DeviceCodeStart> {
  const { status, data } = await postForm(`${OAUTH}/devicecode`, {
    client_id: requireClientId(),
    scope: SCOPE,
  });

  if (status !== 200) {
    const message =
      typeof data.error_description === 'string'
        ? data.error_description
        : `Microsoft rejected the sign-in request (${status}). Enable "Allow public client flows" on the app registration.`;
    throw new Error(message);
  }

  if (!data.device_code || !data.user_code) {
    throw new Error('Microsoft did not return a device code. Try again in a moment.');
  }

  return {
    deviceCode: String(data.device_code ?? ''),
    userCode: String(data.user_code ?? ''),
    verificationUri: String(data.verification_uri ?? 'https://microsoft.com/link'),
    expiresIn: Number(data.expires_in ?? 900),
    intervalSeconds: Number(data.interval ?? 5),
  };
}

interface MinecraftProfile {
  id: string;
  name: string;
  skins?: Array<{ url?: string; state?: string }>;
  capes?: Array<{ url?: string }>;
}

/** Exchanges a Microsoft token for the Minecraft token the game launches with. */
async function exchangeForProfile(
  microsoftAccessToken: string,
): Promise<{ profile: MinecraftProfile; accessToken: string; expiresAt: number }> {
  const xbl = await postJson<{
    Token?: string;
    DisplayClaims?: { xui?: Array<{ uhs?: string }> };
  }>(XBL, {
    Properties: {
      AuthMethod: 'RPS',
      SiteName: 'user.auth.xboxlive.com',
      RpsTicket: `d=${microsoftAccessToken}`,
    },
    RelyingParty: 'http://auth.xboxlive.com',
    TokenType: 'JWT',
  });

  const xblToken = xbl.data.Token;
  const userHash = xbl.data.DisplayClaims?.xui?.[0]?.uhs;
  if (xbl.status !== 200 || !xblToken || !userHash) {
    const detail = xbl.data.errorMessage || xbl.data.error;
    throw new Error(
      xbl.status === 401
        ? 'Xbox Live rejected this Microsoft account. Sign in with the account that owns Minecraft, and approve the code with that same account.'
        : `Xbox Live authentication failed (${xbl.status}${detail ? `: ${detail}` : ''}).`,
    );
  }

  const xsts = await postJson<{ Token?: string }>(XSTS, {
    Properties: { SandboxId: 'RETAIL', UserTokens: [xblToken] },
    RelyingParty: 'rp://api.minecraftservices.com/',
    TokenType: 'JWT',
  });

  if (xsts.status === 401) {
    if (xsts.data.XErr === 2148916233) {
      throw new Error('That Microsoft account has no Xbox profile. Create one at xbox.com, then retry.');
    }
    if (xsts.data.XErr === 2148916238) {
      throw new Error('That account is managed by a family group and must be added to it first.');
    }
    if (xsts.data.XErr === 2148916236 || xsts.data.XErr === 2148916237) {
      throw new Error('This Xbox account needs adult verification before it can play Minecraft online. Finish verification at xbox.com, then try again.');
    }
    if (xsts.data.XErr === 2148916235) {
      throw new Error('Xbox Live is not available in this account\'s region, or the request was blocked. Retry on a normal network and approve the code with the correct Microsoft account.');
    }
    throw new Error(`XSTS authorisation failed for this account${xsts.data.XErr ? ` (XErr ${xsts.data.XErr})` : ''}.`);
  }
  if (!xsts.data.Token) {
    throw new Error(`XSTS authorisation failed (${xsts.status}).`);
  }

  const login = await postJson<{ access_token?: string; expires_in?: number }>(MC_LOGIN, {
    identityToken: `XBL3.0 x=${userHash};${xsts.data.Token}`,
  });

  if (!login.data.access_token) {
    const detail = login.data.errorMessage || login.data.error || login.text.slice(0, 180);
    if (login.status === 403) {
      throw new Error(
        'Mojang has not approved this app for the Minecraft API yet (HTTP 403). This is on Mojang\'s side, not a launcher fault. Submit app ID 595e9c4d-d76e-41d9-a1f2-992774e9d2bb at https://aka.ms/mce-reviewappid for review. Sign-in works after Mojang approves it, and no reinstall is needed.',
      );
    }
    throw new Error(
      login.status === 401
        ? 'That account does not own Minecraft: Java Edition.'
        : `Minecraft authentication failed (${login.status}${detail ? `: ${detail}` : ''}).`,
    );
  }

  const profileResponse = await fetch(MC_PROFILE, {
    headers: { Authorization: `Bearer ${login.data.access_token}` },
  });
  if (!profileResponse.ok) {
    throw new Error(
      profileResponse.status === 404
        ? 'That account has no Minecraft profile yet. Create a profile name first.'
        : `The Minecraft profile could not be read (${profileResponse.status}).`,
    );
  }

  const profile = (await profileResponse.json()) as MinecraftProfile;
  const lifetimeSeconds = Number(login.data.expires_in ?? 86400);

  return {
    profile,
    accessToken: login.data.access_token,
    expiresAt: Date.now() + lifetimeSeconds * 1000,
  };
}

/** Starts the device-code sign-in and waits for its single poll result. */
export async function pollDeviceCode(
  deviceCode: string,
  _intervalSeconds: number,
): Promise<DeviceCodePoll> {
  const { status, data } = await postForm(`${OAUTH}/token`, {
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    client_id: requireClientId(),
    device_code: deviceCode,
  });

  const error = typeof data.error === 'string' ? data.error : '';

  if (status === 200 && typeof data.access_token === 'string') {
    try {
      const session = await exchangeForProfile(data.access_token);
      return {
        state: 'done',
        name: session.profile.name,
        uuid: session.profile.id,
        accessToken: session.accessToken,
        expiresAt: session.expiresAt,
        refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : null,
      };
    } catch (reason) {
      return {
        state: 'error',
        message: reason instanceof Error ? reason.message : 'Xbox authorisation failed.',
      };
    }
  }

  if (error === 'authorization_pending' || error === 'slow_down') {
    return { state: 'pending' };
  }

  if (error === 'expired_token') {
    return { state: 'error', message: 'The sign-in code expired. Start the sign-in again.' };
  }
  if (error === 'authorization_declined') {
    return { state: 'error', message: 'The sign-in request was declined on the Microsoft page.' };
  }

  const message =
    typeof data.error_description === 'string'
      ? data.error_description
      : `Microsoft sign-in failed (${status}).`;

  return { state: 'error', message };
}

/** Refreshes the Microsoft token, then mints a fresh Minecraft session. */
export async function refreshSession(refreshToken: string): Promise<RefreshResult> {
  const { status, data } = await postForm(`${OAUTH}/token`, {
    grant_type: 'refresh_token',
    client_id: requireClientId(),
    refresh_token: refreshToken,
    scope: SCOPE,
  });

  if (status !== 200 || typeof data.access_token !== 'string') {
    const error = typeof data.error === 'string' ? data.error : '';
    return {
      ok: false,
      error:
        error === 'invalid_grant'
          ? 'The Microsoft sign-in for this account expired. Sign in again on the Accounts page.'
          : typeof data.error_description === 'string'
            ? data.error_description
            : `Microsoft sign-in refresh failed (${status}).`,
    };
  }

  try {
    const session = await exchangeForProfile(data.access_token);
    return {
      ok: true,
      name: session.profile.name,
      uuid: session.profile.id,
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : refreshToken,
    };
  } catch (reason) {
    return {
      ok: false,
      error: reason instanceof Error ? reason.message : 'Xbox authorisation failed.',
    };
  }
}
