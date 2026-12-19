/**
 * Auth0 identity layer for FLX Launcher.
 *
 * Auth0 is an identity provider for the launcher's own FLX account. It is NOT
 * a replacement for Microsoft Minecraft authentication: Minecraft still needs
 * the Microsoft/Xbox/Minecraft token chain in electron/auth.ts. An Auth0
 * access token is never used as a Minecraft access token.
 *
 * Flow: Authorization Code with PKCE (public client, no client secret).
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { app, safeStorage, shell } from 'electron';

const AUTH0_DOMAIN = 'flxclient.us.auth0.com'; // or set FLERIX_AUTH0_DOMAIN
const AUTH0_CLIENT_ID = 'DIcE5WD1HTMevd4xGVGl8BYnx7vTzhT0'; // or set FLERIX_AUTH0_CLIENT_ID

// Auth0 requires an exact callback URL, so the loopback port is fixed.
// Register http://127.0.0.1:53682/callback in the Auth0 Native app.
const AUTH0_LOOPBACK_PORT = 53682;
const AUTH0_REDIRECT_URI = `http://127.0.0.1:${AUTH0_LOOPBACK_PORT}/callback`;

export interface Auth0User {
  sub: string;
  name?: string;
  nickname?: string;
  email?: string;
  picture?: string;
}

export interface Auth0Session {
  accessToken: string;
  refreshToken: string | null;
  idToken: string | null;
  expiresAt: number;
  user: Auth0User;
}

function domain(): string | null {
  const compiled = AUTH0_DOMAIN.trim();
  if (compiled) return compiled;
  const env = process.env.FLERIX_AUTH0_DOMAIN?.trim();
  return env || null;
}

function clientId(): string | null {
  const compiled = AUTH0_CLIENT_ID.trim();
  if (compiled) return compiled;
  const env = process.env.FLERIX_AUTH0_CLIENT_ID?.trim();
  return env || null;
}

function sessionPath(): string {
  return path.join(app.getPath('userData'), 'auth0-session.bin');
}

export async function readAuth0Session(): Promise<Auth0Session | null> {
  if (!safeStorage.isEncryptionAvailable()) return null;
  try {
    const raw = safeStorage.decryptString(await fs.readFile(sessionPath()));
    const parsed = JSON.parse(raw) as Partial<Auth0Session>;
    if (typeof parsed.accessToken !== 'string' || !parsed.accessToken) return null;
    if (!parsed.user || typeof parsed.user.sub !== 'string') return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      idToken: typeof parsed.idToken === 'string' ? parsed.idToken : null,
      expiresAt: Number(parsed.expiresAt ?? 0),
      user: parsed.user as Auth0User,
    };
  } catch {
    return null;
  }
}

async function writeAuth0Session(session: Auth0Session): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) return;
  const sealed = safeStorage.encryptString(JSON.stringify(session));
  await fs.mkdir(path.dirname(sessionPath()), { recursive: true });
  await fs.writeFile(sessionPath(), sealed, { mode: 0o600 });
}

export async function clearAuth0Session(): Promise<void> {
  try {
    await fs.rm(sessionPath(), { force: true });
  } catch {
    // nothing to remove
  }
}

/** Reads the FLX session and renews it with the stored refresh token when needed. */
export async function getValidAuth0Session(): Promise<Auth0Session | null> {
  const session = await readAuth0Session();
  if (!session) return null;
  if (session.expiresAt - Date.now() > 60_000 || !session.refreshToken) return session;

  const d = domain();
  const c = clientId();
  if (!d || !c) return session;

  try {
    const response = await fetch(`https://${d}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        client_id: c,
        refresh_token: session.refreshToken,
      }),
    });
    const text = await response.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }
    if (!response.ok || typeof data.access_token !== 'string') {
      if (response.status === 400 || response.status === 401 || response.status === 403) {
        await clearAuth0Session();
        return null;
      }
      return session;
    }
    const updated: Auth0Session = {
      ...session,
      accessToken: data.access_token,
      refreshToken:
        typeof data.refresh_token === 'string' ? data.refresh_token : session.refreshToken,
      idToken: typeof data.id_token === 'string' ? data.id_token : session.idToken,
      expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000,
    };
    await writeAuth0Session(updated);
    return updated;
  } catch {
    // A network failure keeps the local session; the next call can retry.
    return session;
  }
}

function base64Url(buffer: Buffer): string {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(bytes: number): string {
  return base64Url(crypto.randomBytes(bytes));
}

function sha256Base64Url(value: string): string {
  return base64Url(crypto.createHash('sha256').update(value).digest());
}

export interface Auth0LoginResult {
  ok: true;
  user: Auth0User;
}

export interface Auth0LoginError {
  ok: false;
  error: string;
}

export async function loginWithAuth0(): Promise<Auth0LoginResult | Auth0LoginError> {
  const d = domain();
  const c = clientId();
  if (!d || !c) {
    return {
      ok: false,
      error:
        'Auth0 is not configured in this build. Set FLERIX_AUTH0_DOMAIN and FLERIX_AUTH0_CLIENT_ID, or fill AUTH0_DOMAIN and AUTH0_CLIENT_ID in electron/auth0.ts.',
    };
  }

  // Loopback server to receive the authorization code.
  const server = http.createServer();
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(AUTH0_LOOPBACK_PORT, '127.0.0.1', () => resolve());
    });
  } catch {
    server.close();
    return {
      ok: false,
      error: `Could not open local port ${AUTH0_LOOPBACK_PORT} for Auth0 sign-in. Close the app using it and try again.`,
    };
  }
  const port = AUTH0_LOOPBACK_PORT;
  const redirectUri = AUTH0_REDIRECT_URI;

  const state = randomString(16);
  const verifier = randomString(32);
  const challenge = sha256Base64Url(verifier);

  const authUrl =
    `https://${d}/authorize?` +
    `response_type=code` +
    `&client_id=${encodeURIComponent(c)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&scope=${encodeURIComponent('openid profile email offline_access')}` +
    `&state=${encodeURIComponent(state)}` +
    `&code_challenge=${encodeURIComponent(challenge)}` +
    `&code_challenge_method=S256`;

  const codePromise = new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('Auth0 sign-in timed out. Try again.'));
    }, 5 * 60 * 1000);

    server.on('request', (req, res) => {
      let url: URL;
      try {
        url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
      } catch {
        res.statusCode = 400;
        res.end();
        return;
      }
      if (url.pathname !== '/callback') {
        res.statusCode = 404;
        res.end();
        return;
      }
      const error = url.searchParams.get('error');
      const errorDescription = url.searchParams.get('error_description');
      const code = url.searchParams.get('code');
      const returnedState = url.searchParams.get('state');

      if (error) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body>Sign-in failed. You can close this window.</body></html>');
        clearTimeout(timeout);
        reject(new Error(errorDescription || error));
        return;
      }
      if (!code || returnedState !== state) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        res.end('<html><body>Invalid sign-in response. You can close this window.</body></html>');
        clearTimeout(timeout);
        reject(new Error('The Auth0 response did not match. Try again.'));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(
        '<html><body style="font-family:sans-serif;text-align:center;padding:40px">' +
          '<h2>FLX sign-in complete</h2><p>You can close this window.</p></body></html>',
      );
      clearTimeout(timeout);
      resolve(code);
    });
  });

  try {
    await shell.openExternal(authUrl);
  } catch {
    server.close();
    return { ok: false, error: 'Could not open the browser for Auth0 sign-in.' };
  }

  let code: string;
  try {
    code = await codePromise;
  } catch (reason) {
    server.close();
    return { ok: false, error: reason instanceof Error ? reason.message : 'Auth0 sign-in failed.' };
  }
  server.close();

  // Exchange the code for tokens (PKCE, no client secret).
  let tokenResponse: Response;
  try {
    tokenResponse = await fetch(`https://${d}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: c,
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      }),
    });
  } catch {
    return { ok: false, error: 'Could not reach Auth0 to exchange the code.' };
  }

  const tokenText = await tokenResponse.text();
  let tokenData: Record<string, unknown> = {};
  try {
    tokenData = tokenText ? (JSON.parse(tokenText) as Record<string, unknown>) : {};
  } catch {
    tokenData = {};
  }

  if (!tokenResponse.ok || typeof tokenData.access_token !== 'string') {
    const message =
      typeof tokenData.error_description === 'string'
        ? tokenData.error_description
        : typeof tokenData.error === 'string'
          ? tokenData.error
          : `Auth0 token exchange failed (${tokenResponse.status}).`;
    return { ok: false, error: message };
  }

  const accessToken = String(tokenData.access_token);
  const refreshToken = typeof tokenData.refresh_token === 'string' ? tokenData.refresh_token : null;
  const idToken = typeof tokenData.id_token === 'string' ? tokenData.id_token : null;
  const expiresIn = Number(tokenData.expires_in ?? 3600);

  // Fetch the user profile.
  let user: Auth0User = { sub: '' };
  try {
    const userResponse = await fetch(`https://${d}/userinfo`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    if (userResponse.ok) {
      const userData = (await userResponse.json()) as Record<string, unknown>;
      user = {
        sub: typeof userData.sub === 'string' ? userData.sub : '',
        name: typeof userData.name === 'string' ? userData.name : undefined,
        nickname: typeof userData.nickname === 'string' ? userData.nickname : undefined,
        email: typeof userData.email === 'string' ? userData.email : undefined,
        picture: typeof userData.picture === 'string' ? userData.picture : undefined,
      };
    }
  } catch {
    // Profile fetch is best-effort.
  }

  if (!user.sub && idToken) {
    // Fall back to the id_token claims when userinfo is unavailable.
    try {
      const parts = idToken.split('.');
      if (parts.length === 3) {
        const payload = JSON.parse(
          Buffer.from(parts[1], 'base64').toString('utf8'),
        ) as Record<string, unknown>;
        if (typeof payload.sub === 'string') user.sub = payload.sub;
        if (typeof payload.name === 'string') user.name = payload.name;
        if (typeof payload.email === 'string') user.email = payload.email;
        if (typeof payload.picture === 'string') user.picture = payload.picture;
      }
    } catch {
      // ignore
    }
  }

  // Validate the profile before storing anything.
  if (!user.sub) {
    return { ok: false, error: 'Auth0 did not return a valid user profile.' };
  }

  const session: Auth0Session = {
    accessToken,
    refreshToken,
    idToken,
    expiresAt: Date.now() + expiresIn * 1000,
    user,
  };

  await writeAuth0Session(session);
  return { ok: true, user };
}

export async function logoutAuth0(): Promise<void> {
  await clearAuth0Session();
  const d = domain();
  const c = clientId();
  if (d && c) {
    // No returnTo: avoids a mismatched Allowed Logout URLs entry. Auth0 shows
    // its own logout confirmation page instead.
    const url = `https://${d}/v2/logout?client_id=${encodeURIComponent(c)}`;
    try {
      await shell.openExternal(url);
    } catch {
      // best-effort
    }
  }
}
