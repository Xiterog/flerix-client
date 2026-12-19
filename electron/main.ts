import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { installVersion } from './versions';
import { installContentFile, installModpack, scanInstalledModpacks } from './content';
import { isRunning, launch, stopGame } from './launch';
import { pollDeviceCode, refreshSession, startDeviceCode } from './auth';
import { getValidAuth0Session, loginWithAuth0, logoutAuth0 } from './auth0';
import { readToken, removeToken, saveToken, type StoredToken } from './tokens';
import {
  decodeSkinPng,
  fetchMinecraftProfile,
  uploadMinecraftSkin,
  type SkinErrorCode,
} from './skin';
import {
  addCustomArt,
  equipCape,
  getCosmeticsState,
  removeCustomArt,
  setCosmeticEquipped,
  type CosmeticsTarget,
} from './cosmetics';
import { setPresence, stopPresence } from './discord';
import {
  defaultGameDir,
  ensureDir,
  instanceModsDir,
  logsDir,
  resolveGameDir,
} from './paths';
import { downloadFile } from './http';
import { sha1OfFile } from './http';
import type {
  ContentInstallRequest,
  GameLogLine,
  InstallRequest,
  JobProgress,
  JobResult,
  LaunchRequest,
  ModDownloadRequest,
  ModpackInstallRequest,
  PresenceSyncRequest,
} from '../src/lib/bridge';

let mainWindow: BrowserWindow | null = null;
let activeModsDir: string | null = null;
let launcherHiddenForGame = false;

// First-run setup plays a short welcome chime without waiting for a click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const devServerUrl = process.env.VITE_DEV_SERVER_URL;

function send(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1040,
    minHeight: 680,
    show: false,
    frame: false,
    backgroundColor: '#06050a',
    title: 'FLERIX CLIENT',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  mainWindow.on('maximize', () => send('window:maximized', true));
  mainWindow.on('unmaximize', () => send('window:maximized', false));

  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/* ----------------------------- helpers ---------------------------- */

async function javaVersionOf(executable: string): Promise<string | null> {
  return new Promise((resolve) => {
    let output = '';
    let child;
    try {
      child = spawn(executable, ['-version'], { windowsHide: true });
    } catch {
      resolve(null);
      return;
    }
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', () => resolve(null));
    child.on('exit', (code) => {
      if (code !== 0) {
        resolve(null);
        return;
      }
      const match = /version "([^"]+)"/.exec(output);
      resolve(match?.[1] ?? null);
    });
  });
}

/** Every `java.exe` on PATH, in order, through the Windows `where` tool. */
async function whereJava(): Promise<string[]> {
  return new Promise((resolve) => {
    let output = '';
    let child;
    try {
      child = spawn('where.exe', ['java'], { windowsHide: true });
    } catch {
      resolve([]);
      return;
    }
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', () => resolve([]));
    child.on('close', () => {
      resolve(
        output
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
      );
    });
  });
}

/** Vendor folders under Program Files that ship their own java.exe. */
function javaVendorRoots(): string[] {
  const programFiles = [
    process.env.ProgramFiles,
    process.env['ProgramW6432'],
    process.env['ProgramFiles(x86)'],
  ].filter((value): value is string => Boolean(value));
  const vendors = [
    'Java',
    'Eclipse Adoptium',
    'Eclipse Foundation',
    'Microsoft',
    'Zulu',
    'BellSoft',
    'Amazon Corretto',
  ];
  return programFiles.flatMap((base) => vendors.map((vendor) => path.join(base, vendor)));
}

async function findJava(): Promise<Array<{ path: string; version: string | null }>> {
  const candidates = new Set<string>();
  const javaHome = process.env.JAVA_HOME;
  if (javaHome) candidates.add(path.join(javaHome, 'bin', 'java.exe'));
  for (const entry of await whereJava()) candidates.add(entry);
  candidates.add('java');

  const roots = [
    path.join(process.env.APPDATA ?? '', '.minecraft', 'runtime'),
    path.join(defaultGameDir(), 'java'),
    ...javaVendorRoots(),
  ];

  for (const root of roots) {
    try {
      const entries = await fs.readdir(root, { withFileTypes: true });
      // Vendor folders either hold bin/java.exe themselves or version folders.
      if (entries.some((entry) => entry.isFile())) {
        candidates.add(path.join(root, 'bin', 'java.exe'));
      }
      for (const entry of entries) {
        if (entry.isDirectory()) {
          candidates.add(path.join(root, entry.name, 'bin', 'java.exe'));
        }
      }
    } catch {
      // The runtime folder does not exist yet.
    }
  }

  const found: Array<{ path: string; version: string | null }> = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const version = await javaVersionOf(candidate);
    if (version && !seen.has(candidate)) {
      seen.add(candidate);
      found.push({ path: candidate, version });
    }
  }
  return found;
}

/**
 * Returns the Minecraft access token for a Microsoft account, refreshing it
 * when it is close to expiring or when a request needs a fresh session.
 */
async function minecraftTokenFor(
  accountId: string,
  forceRefresh = false,
): Promise<{ ok: true; accessToken: string } | { ok: false; error: string }> {
  const stored = await readToken(accountId);
  if (!stored) {
    return { ok: false, error: 'Sign in with Microsoft again: no stored token was found for this account.' };
  }
  if (stored.expiresAt === 0) {
    return {
      ok: false,
      error:
        'Sign in with Microsoft again: the stored token was written by an older build, so Minecraft cannot use it.',
    };
  }
  if (!forceRefresh && stored.expiresAt - Date.now() > 60_000) {
    return { ok: true, accessToken: stored.accessToken };
  }
  if (!stored.refreshToken) {
    return {
      ok: false,
      error: 'The Microsoft sign-in expired and cannot be refreshed. Sign in again on the Accounts page.',
    };
  }

  const refreshed = await refreshSession(stored.refreshToken);
  if (!refreshed.ok) return { ok: false, error: refreshed.error };

  await saveToken(accountId, {
    accessToken: refreshed.accessToken,
    expiresAt: refreshed.expiresAt,
    refreshToken: refreshed.refreshToken,
  });
  return { ok: true, accessToken: refreshed.accessToken };
}

/**
 * Resolves the session a launch uses. Microsoft accounts get the Minecraft
 * token, refreshed when it is close to expiring; offline accounts get none.
 */
async function sessionFor(
  request: LaunchRequest,
): Promise<{ ok: true; accessToken: string | null } | { ok: false; error: string }> {
  if (request.accountKind !== 'microsoft') return { ok: true, accessToken: null };
  return minecraftTokenFor(request.accountId);
}

async function systemInfo() {
  const gameDir = defaultGameDir();
  return {
    totalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
    cpus: os.cpus().length,
    os: `Windows ${os.release()}`,
    arch: os.arch(),
    java: await findJava(),
    gameDir,
    logsDir: logsDir(gameDir),
  };
}

function guardExternal(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function defaultFolder(kind: string): string {
  if (kind === 'java') {
    return process.env.JAVA_HOME ?? path.join(process.env.APPDATA ?? '', '.minecraft', 'runtime');
  }
  if (kind === 'mods') {
    return activeModsDir ?? path.join(defaultGameDir(), 'instances');
  }
  return defaultGameDir();
}

function jobProgress(
  jobId: string,
  stage: string,
  current: number,
  total: number,
  detail?: string,
  error?: string,
): JobProgress {
  return {
    jobId,
    stage,
    current,
    total,
    detail,
    done: stage === 'Finished' || Boolean(error),
    error,
  };
}

/* ------------------------------- IPC ------------------------------ */

ipcMain.on('window:minimize', () => mainWindow?.minimize());

ipcMain.handle('window:maximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

ipcMain.on('window:close', () => mainWindow?.close());

ipcMain.handle('system:info', () => systemInfo());

ipcMain.handle('system:drives', async () => {
  if (process.platform !== 'win32') return [];
  const drives: string[] = [];
  for (let code = 65; code <= 90; code += 1) {
    const letter = String.fromCharCode(code);
    const root = `${letter}:\\`;
    try {
      await fs.access(root);
      drives.push(root);
    } catch {
      // No drive at this letter.
    }
  }
  return drives;
});

ipcMain.handle('dialog:folder', async (_event, kind: string) => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose a folder',
    defaultPath: defaultFolder(kind),
    properties: ['openDirectory', 'createDirectory'],
  });
  return result.canceled ? null : (result.filePaths[0] ?? null);
});

ipcMain.handle('dialog:file', async (_event, kind: 'skin' | 'modpack') => {
  if (!mainWindow) return null;
  const filters =
    kind === 'skin'
      ? [{ name: 'Skin textures', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
      : [{ name: 'Modpacks', extensions: ['json'] }];
  const result = await dialog.showOpenDialog(mainWindow, {
    title: kind === 'skin' ? 'Choose a skin texture' : 'Choose a modpack',
    properties: ['openFile'],
    filters,
  });
  const file = result.filePaths[0];
  if (result.canceled || !file) return null;

  const buffer = await fs.readFile(file);
  const mime = kind === 'skin' ? 'image/png' : 'application/json';
  return {
    path: file,
    name: path.basename(file),
    dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
  };
});

ipcMain.handle('file:read', async (_event, target: string) => {
  try {
    return await fs.readFile(target, 'utf8');
  } catch {
    return null;
  }
});

ipcMain.handle('file:write', async (_event, target: string, contents: string) => {
  try {
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, contents, 'utf8');
    return true;
  } catch {
    return false;
  }
});

/* -------------------------- first-run setup -------------------------- */

// The setup flag lives in the user data folder, not in the renderer's
// localStorage. Chromium storage can be cleared or dropped, and that used to
// replay the first-run setup on every launch. The marker file survives.
function onboardingMarkerPath(): string {
  return path.join(app.getPath('userData'), 'onboarding.json');
}

async function exists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function writeOnboardingMarker(): Promise<boolean> {
  const target = onboardingMarkerPath();
  const payload = JSON.stringify({ done: true, at: new Date().toISOString() });
  // Write a temp file and rename it into place so a crash or a lock cannot
  // leave an empty marker. Retry briefly because Windows antivirus and backup
  // tools can hold a new file for a moment.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const tmp = `${target}.${process.pid}.${Date.now()}.${attempt}.tmp`;
    try {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(tmp, payload, 'utf8');
      await fs.rename(tmp, target);
      return true;
    } catch {
      await fs.rm(tmp, { force: true }).catch(() => undefined);
      try {
        await fs.writeFile(target, payload, 'utf8');
        return true;
      } catch {
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 80 * (attempt + 1)));
        }
      }
    }
  }
  return false;
}

ipcMain.handle('onboarding:get', async () => {
  if (await exists(onboardingMarkerPath())) return true;
  // An existing game folder means this PC already used the launcher (older
  // builds kept the flag only in localStorage). Treat setup as done once.
  if (await exists(defaultGameDir())) {
    await writeOnboardingMarker();
    return true;
  }
  return false;
});

ipcMain.handle('onboarding:complete', () => writeOnboardingMarker());

ipcMain.handle('file:save', async (_event, fileName: string, contents: string) => {
  if (!mainWindow) return null;
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save file',
    defaultPath: path.join(app.getPath('documents'), path.basename(fileName)),
  });
  if (result.canceled || !result.filePath) return null;
  await fs.writeFile(result.filePath, contents, 'utf8');
  return result.filePath;
});

ipcMain.handle('skin:save', async (_event, fileName: string, dataUrl: string) => {
  if (!mainWindow) return null;
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save skin',
    defaultPath: path.join(app.getPath('pictures'), path.basename(fileName)),
    filters: [{ name: 'PNG image', extensions: ['png'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  await fs.writeFile(result.filePath, Buffer.from(base64, 'base64'));
  return result.filePath;
});

ipcMain.handle('shell:external', async (_event, url: string) => {
  if (guardExternal(url)) await shell.openExternal(url);
});

ipcMain.handle('shell:path', async (_event, target: string) => {
  await shell.openPath(target);
});

ipcMain.handle('version:install', async (event, request: InstallRequest): Promise<JobResult> => {
  const gameDir = resolveGameDir(request.gameDir);
  // Forge and NeoForge installers need a Java runtime. Prefer one already
  // detected on this machine so an install does not fail just because `java`
  // is not on PATH.
  if (!process.env.FLERIX_JAVA) {
    try {
      const runtimes = await findJava();
      if (runtimes.length) process.env.FLERIX_JAVA = runtimes[0].path;
    } catch {
      // Fall through; installVersion will try the bare `java` command.
    }
  }
  try {
    const report = await installVersion({
      gameDir,
      versionId: request.versionId,
      versionUrl: request.versionUrl,
      loader: request.loader,
      verify: true,
      concurrency: 8,
      onProgress: (stage, current, total, detail) => {
        event.sender.send(
          'job:progress',
          jobProgress(request.jobId, stage, current, total, detail),
        );
      },
    });

    activeModsDir = instanceModsDir(gameDir, report.versionId, report.loader);
    await ensureDir(activeModsDir);

    return {
      ok: true,
      detail: `${report.versionId} · ${report.libraries} libraries · ${report.natives} natives · ${report.assets} assets`,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The install failed.';
    event.sender.send(
      'job:progress',
      jobProgress(request.jobId, 'Failed', 0, 0, undefined, message),
    );
    return { ok: false, code: 'failed', error: message };
  }
});

ipcMain.handle('game:launch', async (event, request: LaunchRequest): Promise<JobResult> => {
  if (isRunning()) {
    return { ok: false, code: 'failed', error: 'A game instance is already running.' };
  }

  const gameDir = resolveGameDir(request.gameDir);
  try {
    const session = await sessionFor(request);
    if (!session.ok) {
      return { ok: false, code: 'failed', error: session.error };
    }

    const outcome = await launch(
      { ...request, accessToken: session.accessToken },
      gameDir,
      (line: GameLogLine) => event.sender.send('game:log', line),
      (exit) => {
        event.sender.send('game:exit', exit);
        // Bring the launcher back once the game closes. When the user asked
        // the launcher to stay closed during play, only reopen it if the
        // reopen setting is on; otherwise quit the launcher.
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (launcherHiddenForGame) {
          launcherHiddenForGame = false;
          if (request.settings.reopenOnExit) {
            mainWindow.show();
            mainWindow.focus();
          } else {
            app.quit();
          }
          return;
        }
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      },
    );

    if (!outcome.ok) {
      return { ok: false, code: 'failed', error: outcome.error ?? 'Launch failed.' };
    }

    // Step aside so the new game window is visible and can take focus. By
    // default the launcher minimizes; with "keep launcher open" off it hides
    // until the game exits.
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (request.settings.keepLauncherOpen === false) {
        launcherHiddenForGame = true;
        mainWindow.hide();
      } else {
        mainWindow.minimize();
      }
    }

    activeModsDir = instanceModsDir(gameDir, request.versionId, request.loader);
    return { ok: true, detail: outcome.detail };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Launch failed.';
    event.sender.send('game:log', {
      stream: 'stderr',
      text: message,
      at: new Date().toISOString(),
    } as GameLogLine);
    return { ok: false, code: 'failed', error: message };
  }
});

ipcMain.handle('game:stop', () => stopGame());

ipcMain.handle('auth:start', () => startDeviceCode());

ipcMain.handle('auth:poll', (_event, deviceCode: string, intervalSeconds: number) =>
  pollDeviceCode(deviceCode, intervalSeconds),
);

ipcMain.handle('auth0:login', () => loginWithAuth0());

ipcMain.handle('auth0:logout', async () => {
  await logoutAuth0();
  return { ok: true };
});

ipcMain.handle('auth0:session', async () => {
  const session = await getValidAuth0Session();
  if (!session) return { loggedIn: false, user: null };
  return { loggedIn: true, user: session.user, expiresAt: session.expiresAt };
});

/* ------------------------------ skins ------------------------------- */

ipcMain.handle(
  'skin:apply',
  async (
    _event,
    request: {
      accountId: string;
      accountKind: 'microsoft' | 'offline';
      dataUrl: string;
      model: 'classic' | 'slim';
    },
  ) => {
    if (request.accountKind !== 'microsoft') {
      return {
        ok: false,
        code: 'offline' as const,
        error:
          'Offline accounts have no Mojang profile. Their selected skin is used locally when FLX launches the game.',
      };
    }
    const decoded = decodeSkinPng(request.dataUrl);
    if (!decoded.ok) return { ok: false, code: 'invalid' as SkinErrorCode, error: decoded.error };

    let token = await minecraftTokenFor(request.accountId);
    if (!token.ok) return { ok: false, code: 'auth' as SkinErrorCode, error: token.error };

    let result = await uploadMinecraftSkin(token.accessToken, decoded.buffer, request.model);
    if (!result.ok && result.status === 401) {
      token = await minecraftTokenFor(request.accountId, true);
      if (!token.ok) return { ok: false, code: 'auth' as SkinErrorCode, error: token.error };
      result = await uploadMinecraftSkin(token.accessToken, decoded.buffer, request.model);
    }
    return result;
  },
);

ipcMain.handle(
  'skin:fetch-profile',
  async (_event, request: { accountId: string; accountKind: 'microsoft' | 'offline' }) => {
    if (request.accountKind !== 'microsoft') {
      return {
        ok: false,
        code: 'offline' as const,
        error: 'Offline accounts have no Minecraft profile to load a skin from.',
      };
    }
    let token = await minecraftTokenFor(request.accountId);
    if (!token.ok) return { ok: false, code: 'auth' as SkinErrorCode, error: token.error };

    let result = await fetchMinecraftProfile(token.accessToken);
    if (!result.ok && result.status === 401) {
      token = await minecraftTokenFor(request.accountId, true);
      if (!token.ok) return { ok: false, code: 'auth' as SkinErrorCode, error: token.error };
      result = await fetchMinecraftProfile(token.accessToken);
    }
    return result;
  },
);

ipcMain.handle('account:remove-token', async (_event, accountId: string) => {
  await removeToken(accountId);
  return true;
});

/* ---------------------------- cosmetics ---------------------------- */

ipcMain.handle('cosmetics:get', (_event, target: CosmeticsTarget) =>
  getCosmeticsState(target),
);

ipcMain.handle('cosmetics:equip-cape', (_event, target: CosmeticsTarget, id: string | null) =>
  equipCape(target, id),
);

ipcMain.handle(
  'cosmetics:set-cosmetic',
  (_event, target: CosmeticsTarget, id: string, equipped: boolean) =>
    setCosmeticEquipped(target, id, equipped),
);

ipcMain.handle(
  'cosmetics:add-art',
  (
    _event,
    target: CosmeticsTarget,
    request: { type: 'cape' | 'cosmetic'; name: string; dataUrl: string },
  ) => addCustomArt(target, request),
);

ipcMain.handle(
  'cosmetics:remove-art',
  (_event, target: CosmeticsTarget, request: { type: 'cape' | 'cosmetic'; id: string }) =>
    removeCustomArt(target, request),
);

ipcMain.handle('mod:download', async (_event, request: ModDownloadRequest): Promise<JobResult> => {
  const directory = activeModsDir;
  if (!directory) {
    return {
      ok: false,
      code: 'failed',
      error: 'Install or launch a version first so FLERIX knows which instance receives the mod.',
    };
  }

  const destination = path.join(directory, request.fileName);
  try {
    await downloadFile({
      url: request.url,
      destination,
      sha1: request.sha1,
      verify: Boolean(request.sha1),
    });
    if (request.sha1) {
      const actual = await sha1OfFile(destination);
      if (actual !== request.sha1) {
        await fs.rm(destination, { force: true });
        return { ok: false, code: 'failed', error: 'The file hash did not match.' };
      }
    }
    return { ok: true, detail: destination };
  } catch (error) {
    return {
      ok: false,
      code: 'failed',
      error: error instanceof Error ? error.message : 'The mod could not be downloaded.',
    };
  }
});

ipcMain.handle(
  'content:install',
  async (event, request: ContentInstallRequest): Promise<JobResult> => {
    const gameDir = resolveGameDir(request.gameDir);
    try {
      const report = await installContentFile({
        gameDir,
        versionId: request.versionId,
        loader: request.loader,
        kind: request.kind,
        fileName: request.fileName,
        url: request.url,
        sha1: request.sha1,
        onProgress: (stage, current, total, detail) => {
          event.sender.send(
            'job:progress',
            jobProgress(request.jobId, stage, current, total, detail),
          );
        },
      });
      event.sender.send(
        'job:progress',
        jobProgress(request.jobId, 'Finished', 1, 1, report.destination),
      );
      return { ok: true, detail: report.destination };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The install failed.';
      event.sender.send(
        'job:progress',
        jobProgress(request.jobId, 'Failed', 0, 0, undefined, message),
      );
      return { ok: false, code: 'failed', error: message };
    }
  },
);

ipcMain.handle(
  'modpack:install',
  async (event, request: ModpackInstallRequest): Promise<JobResult> => {
    const gameDir = resolveGameDir(request.gameDir);
    try {
      const report = await installModpack({
        gameDir,
        url: request.url,
        meta: request.meta,
        onProgress: (stage, current, total, detail) => {
          event.sender.send(
            'job:progress',
            jobProgress(request.jobId, stage, current, total, detail),
          );
        },
      });
      // A structured detail lets the renderer select the installed version
      // and loader before launching the pack.
      return {
        ok: true,
        detail: JSON.stringify({
          name: report.name,
          minecraftVersion: report.minecraftVersion,
          loader: report.loader,
          loaderVersion: report.loaderVersion,
          files: report.files,
          overrides: report.overrides,
          mods: report.mods,
        }),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The modpack failed.';
      event.sender.send(
        'job:progress',
        jobProgress(request.jobId, 'Failed', 0, 0, undefined, message),
      );
      return { ok: false, code: 'failed', error: message };
    }
  },
);

ipcMain.handle(
  'modpack:scan',
  async (_event, request: { gameDir?: string | null } | null) => {
    const gameDir = resolveGameDir(request?.gameDir ?? null);
    try {
      return await scanInstalledModpacks(gameDir);
    } catch {
      return [];
    }
  },
);

ipcMain.handle('mod:list', async () => {
  if (!activeModsDir) return [];
  try {
    const entries = await fs.readdir(activeModsDir, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
  } catch {
    return [];
  }
});

ipcMain.handle('mod:remove', async (_event, fileName: string) => {
  if (!activeModsDir) return false;
  const target = path.join(activeModsDir, path.basename(fileName));
  try {
    await fs.rm(target, { force: true });
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('token:save', (_event, accountId: string, token: StoredToken) =>
  saveToken(accountId, token),
);

ipcMain.handle('token:read', (_event, accountId: string) => readToken(accountId));

ipcMain.handle('presence:sync', (_event, request: PresenceSyncRequest) => {
  const clientId = request.clientId.trim();
  if (!request.enabled || !clientId) {
    stopPresence();
    return {
      ok: false,
      reason: request.enabled
        ? 'This build has no Discord application ID compiled in.'
        : 'There is no Discord application ID or active session to publish.',
    };
  }

  setPresence(clientId, {
    details: request.running ? 'In game' : 'In the launcher',
    state: request.running
      ? `${request.versionId} · ${request.loader}`
      : request.versionId
        ? `Preparing ${request.versionId}`
        : 'Browsing the client',
    startedAt: request.startedAt ?? Date.now(),
  });
  return { ok: true };
});

/* ---------------------------- lifecycle --------------------------- */

/* --------------------------- auto updates --------------------------- */

autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
// Self-signed development builds cannot pass Windows signature verification, so
// the verifier is replaced with one that never rejects. When the build is signed
// with a trusted certificate (FLERIX_TRUSTED_SIGNING=1 at build time), the real
// verifier stays in place so updates are signature-checked.
if (process.env.FLERIX_TRUSTED_SIGNING !== '1') {
  (autoUpdater as any).verifyUpdateCodeSignature = async () => null;
}
// The custom Linux build does not emit app-update.yml, so point the updater at
// the GitHub release feed explicitly. The build script also writes
// resources/app-update.yml for the cache directory name.
const UPDATE_OWNER = 'Xiterog';
const UPDATE_REPO = 'flerix-client';

autoUpdater.setFeedURL({
  provider: 'github',
  owner: UPDATE_OWNER,
  repo: UPDATE_REPO,
  releaseType: 'release',
});

// Some installs do not have resources/app-update.yml: older builds, or a file
// that a partial install dropped. electron-updater reads that file on every
// check and fails with ENOENT when it is missing. Answer the read from memory,
// so an update never depends on the file being on disk.
(autoUpdater as any).loadUpdateConfig = async () => ({
  provider: 'github',
  owner: UPDATE_OWNER,
  repo: UPDATE_REPO,
  releaseType: 'release',
  updaterCacheDirName: 'flerix-client-updater',
});

function sendUpdateStatus(payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:status', payload);
  }
}

autoUpdater.on('checking-for-update', () => sendUpdateStatus({ state: 'checking' }));
autoUpdater.on('update-available', (info) =>
  sendUpdateStatus({ state: 'available', version: info.version, releaseNotes: info.releaseNotes }),
);
autoUpdater.on('update-not-available', () => sendUpdateStatus({ state: 'not-available' }));
autoUpdater.on('download-progress', (progress) =>
  sendUpdateStatus({
    state: 'downloading',
    percent: Math.round(progress.percent),
    transferred: progress.transferred,
    total: progress.total,
  }),
);
autoUpdater.on('update-downloaded', (info) =>
  sendUpdateStatus({ state: 'downloaded', version: info.version }),
);
/**
 * GitHub answers 404 when the release repository or its release feed is not
 * public. That is not a broken install, so it must not raise a failure banner.
 */
function isMissingFeed(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /\b404\b/.test(message) && /github|releases\.atom|releases\.json|latest\.yml/i.test(message);
}

autoUpdater.on('error', (error) => {
  if (isMissingFeed(error)) {
    console.warn(`[update] no release feed at github.com/${UPDATE_OWNER}/${UPDATE_REPO} (404)`);
    sendUpdateStatus({ state: 'not-available' });
    return;
  }
  sendUpdateStatus({ state: 'error', message: error?.message ?? 'Update failed.' });
});

ipcMain.handle('update:check', async () => {
  try {
    await autoUpdater.checkForUpdates();
    return { ok: true };
  } catch (error) {
    if (isMissingFeed(error)) {
      return {
        ok: false,
        error: `No update releases were found at github.com/${UPDATE_OWNER}/${UPDATE_REPO}. Updates start working after the first release is published there.`,
      };
    }
    return { ok: false, error: error instanceof Error ? error.message : 'Update check failed.' };
  }
});

ipcMain.handle('update:install', () => {
  // Silent install, then let the installer restart the new version.
  autoUpdater.quitAndInstall(true, true);
  return { ok: true };
});

app.whenReady().then(() => {
  createWindow();

  // Check for updates shortly after launch, in production builds only.
  if (!devServerUrl) {
    setTimeout(() => {
      void autoUpdater.checkForUpdates().catch(() => undefined);
    }, 10_000);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', () => {
  stopPresence();
  void stopGame();
});
