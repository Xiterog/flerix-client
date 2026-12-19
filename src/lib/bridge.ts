import type { LoaderId, Settings } from '../core/types';

/**
 * The Windows host. In the browser preview `window.flerix` is undefined and the
 * client degrades honestly: metadata, browsing, skins, HUD and settings all work,
 * while jobs that need disk access report that the desktop host is required.
 */

export interface JavaRuntime {
  path: string;
  version: string | null;
}

export interface SystemInfo {
  totalRamMb: number | null;
  cpus: number;
  os: string;
  arch: string;
  java: JavaRuntime[];
  gameDir: string | null;
  logsDir: string | null;
}

export interface JobProgress {
  jobId: string;
  stage: string;
  current: number;
  total: number;
  detail?: string;
  done: boolean;
  error?: string;
}

export interface InstallRequest {
  jobId: string;
  versionId: string;
  loader: LoaderId;
  loaderVersion: string | null;
  versionUrl: string;
  /** Custom game directory, or null for the default installation folder. */
  gameDir: string | null;
}

export interface LaunchRequest {
  jobId: string;
  versionId: string;
  loader: LoaderId;
  loaderVersion: string | null;
  versionUrl: string;
  accountName: string;
  accountUuid: string;
  accountId: string;
  accountKind: 'microsoft' | 'offline';
  /** Filled by the host with the Minecraft token; never sent by the panel. */
  accessToken?: string | null;
  /** Active skin from the Skin Manager, packed into the instance resource pack. */
  skin?: { dataUrl: string; model: 'classic' | 'slim' } | null;
  settings: Settings;
  gameDir: string | null;
  serverAddress?: string | null;
}

/** The sealed Minecraft session: the token the game needs, its expiry and the
 * Microsoft refresh token used to renew it. Never a Microsoft OAuth token. */
export interface StoredToken {
  accessToken: string;
  /** Epoch milliseconds; 0 means an older build stored an unusable token. */
  expiresAt: number;
  refreshToken: string | null;
}

export interface GameLogLine {
  stream: 'stdout' | 'stderr' | 'system';
  text: string;
  at: string;
}

export interface GameExit {
  code: number | null;
  startedAt: string;
  endedAt: string;
}

export interface PresenceSyncRequest {
  enabled: boolean;
  clientId: string;
  running: boolean;
  versionId: string;
  loader: string;
  /** Epoch milliseconds of the current session start, or null. */
  startedAt: number | null;
}

export type PresenceSyncResult = { ok: true } | { ok: false; reason: string };

export interface Auth0User {
  sub: string;
  name?: string;
  nickname?: string;
  email?: string;
  picture?: string;
}

export interface DeviceCodeStart {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  intervalSeconds: number;
}

export type DeviceCodePoll =
  | { state: 'pending' }
  | {
      state: 'done';
      name: string;
      uuid: string;
      /** The Minecraft access token the game accepts. */
      accessToken: string;
      expiresAt: number;
      refreshToken: string | null;
    }
  | { state: 'error'; message: string };

export interface ModDownloadRequest {
  url: string;
  fileName: string;
  sha1: string | null;
  projectSlug: string;
}

/** Content that lives in a per-kind instance folder next to the mods. */
export type ContentKind = 'shader' | 'resourcepack';

export interface ContentInstallRequest {
  jobId: string;
  kind: ContentKind;
  fileName: string;
  url: string;
  sha1: string | null;
  versionId: string;
  loader: LoaderId;
  gameDir: string | null;
}

export interface ModpackInstallRequest {
  jobId: string;
  /** The `.mrpack` download URL from Modrinth. */
  url: string;
  gameDir: string | null;
  /** Modrinth project details saved with the installed instance. */
  meta?: {
    projectId: string;
    slug: string;
    name: string;
    description: string;
    versionNumber: string;
    iconUrl: string | null;
  };
}

export interface ScannedModpack {
  instanceId: string;
  projectId: string | null;
  slug: string | null;
  name: string | null;
  description: string | null;
  versionNumber: string | null;
  iconUrl: string | null;
  gameVersion: string;
  loader: LoaderId;
  installedAt: string;
  mods: Array<{
    path: string;
    fileName: string;
    url: string;
    sha1: string | null;
    sizeBytes: number | null;
  }>;
}

export interface SkinApplyRequest {
  accountId: string;
  accountKind: 'microsoft' | 'offline';
  dataUrl: string;
  model: 'classic' | 'slim';
}

export interface SkinProfileSummary {
  name: string;
  uuid: string;
  variant: 'classic' | 'slim';
  skinUrl: string | null;
  skinDataUrl: string | null;
  currentCapeUrl: string | null;
  capeUrls: string[];
}

export type SkinApplyResult =
  | { ok: true; profile: SkinProfileSummary }
  | {
      ok: false;
      error: string;
      code?: 'auth' | 'review' | 'rate-limit' | 'invalid' | 'network' | 'offline';
    };

export interface CosmeticsTarget {
  gameDir: string | null;
  versionId: string;
  loader: LoaderId;
}

export interface CustomArtItem {
  id: string;
  name: string;
  description: string;
  fileName: string;
  dataUrl: string;
  type: 'cape' | 'cosmetic';
}

export interface CosmeticsState {
  equippedCape: string;
  equippedCosmetics: string[];
  customCapes: CustomArtItem[];
  customCosmetics: CustomArtItem[];
  configPath: string;
  capesDir: string;
  cosmeticsDir: string;
  fromFile: boolean;
}

export type CosmeticsResult =
  | { ok: true; state: CosmeticsState; item?: CustomArtItem }
  | { ok: false; error: string };

export interface UpdateStatus {
  state: 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error';
  version?: string;
  releaseNotes?: unknown;
  percent?: number;
  transferred?: number;
  total?: number;
  message?: string;
}

export interface FlxHost {
  isDesktop: true;
  platform: string;
  version: string;
  window: {
    minimize: () => void;
    toggleMaximize: () => Promise<boolean>;
    close: () => void;
  };
  onboardingDone: () => Promise<boolean>;
  completeOnboarding: () => Promise<boolean>;
  system: () => Promise<SystemInfo>;
  listDrives: () => Promise<string[]>;
  chooseFolder: (kind: 'game' | 'java' | 'mods') => Promise<string | null>;
  chooseFile: (
    kind: 'skin' | 'modpack',
  ) => Promise<{ path: string; name: string; dataUrl: string } | null>;
  readText: (path: string) => Promise<string | null>;
  writeText: (path: string, contents: string) => Promise<boolean>;
  saveFile: (fileName: string, contents: string) => Promise<string | null>;
  saveSkin: (fileName: string, dataUrl: string) => Promise<string | null>;
  openExternal: (url: string) => Promise<void>;
  openPath: (path: string) => Promise<void>;
  installVersion: (request: InstallRequest) => Promise<JobResult>;
  launch: (request: LaunchRequest) => Promise<JobResult>;
  stopGame: () => Promise<boolean>;
  onProgress: (callback: (progress: JobProgress) => void) => () => void;
  onGameLog: (callback: (line: GameLogLine) => void) => () => void;
  onGameExit: (callback: (exit: GameExit) => void) => () => void;
  authStart: () => Promise<DeviceCodeStart>;
  authPoll: (deviceCode: string, intervalSeconds: number) => Promise<DeviceCodePoll>;
  auth0Login: () => Promise<{ ok: true; user: Auth0User } | { ok: false; error: string }>;
  auth0Logout: () => Promise<{ ok: true }>;
  auth0Session: () => Promise<{ loggedIn: boolean; user: Auth0User | null; expiresAt?: number }>;
  applySkin: (request: SkinApplyRequest) => Promise<SkinApplyResult>;
  fetchMinecraftProfile: (request: {
    accountId: string;
    accountKind: 'microsoft' | 'offline';
  }) => Promise<SkinApplyResult>;
  removeStoredToken: (accountId: string) => Promise<boolean>;
  getCosmetics: (target: CosmeticsTarget) => Promise<CosmeticsResult>;
  equipCape: (target: CosmeticsTarget, id: string | null) => Promise<CosmeticsResult>;
  setCosmeticEquipped: (
    target: CosmeticsTarget,
    id: string,
    equipped: boolean,
  ) => Promise<CosmeticsResult>;
  addCustomCosmeticArt: (
    target: CosmeticsTarget,
    request: { type: 'cape' | 'cosmetic'; name: string; dataUrl: string },
  ) => Promise<CosmeticsResult>;
  removeCustomCosmeticArt: (
    target: CosmeticsTarget,
    request: { type: 'cape' | 'cosmetic'; id: string },
  ) => Promise<CosmeticsResult>;
  downloadMod: (request: ModDownloadRequest) => Promise<JobResult>;
  installContent: (request: ContentInstallRequest) => Promise<JobResult>;
  installModpack: (request: ModpackInstallRequest) => Promise<JobResult>;
  scanModpacks: (request: { gameDir: string | null }) => Promise<ScannedModpack[]>;
  listMods: () => Promise<string[]>;
  removeMod: (fileName: string) => Promise<boolean>;
  saveToken: (accountId: string, token: StoredToken) => Promise<boolean>;
  readToken: (accountId: string) => Promise<StoredToken | null>;
  syncPresence: (request: PresenceSyncRequest) => Promise<PresenceSyncResult>;
  checkForUpdates: () => Promise<{ ok: boolean; error?: string }>;
  installUpdate: () => Promise<{ ok: boolean }>;
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void;
}

declare global {
  interface Window {
    flerix?: FlxHost;
  }
}

export type JobResult =
  | { ok: true; detail?: string }
  | { ok: false; error: string; code: 'desktop' | 'failed' | 'cancelled' };

export const host: FlxHost | null =
  typeof window !== 'undefined' && window.flerix?.isDesktop ? window.flerix : null;

/** Syncs Discord presence; null means the request was sent to the host. */
export async function syncPresence(request: PresenceSyncRequest): Promise<string | null> {
  if (!host) return 'The Windows host is required for Discord presence.';
  const result = await host.syncPresence(request);
  return result.ok ? null : result.reason;
}

/** True when the first-run setup is finished; the desktop host keeps the flag on disk. */
export async function onboardingDone(): Promise<boolean> {
  let browserDone = false;
  try {
    browserDone = localStorage.getItem('flx.onboarding.v1') === 'done';
  } catch {
    // Storage can be blocked.
  }
  if (host) {
    try {
      if (await host.onboardingDone()) return true;
    } catch {
      return browserDone;
    }
    if (browserDone) {
      // Older builds stored the flag only in the browser. Keep the disk marker
      // now, so clearing Chromium storage later cannot replay setup.
      try {
        await host.completeOnboarding();
      } catch {
        // The browser flag still answers true for this launch.
      }
      return true;
    }
    return false;
  }
  return browserDone;
}

export async function completeOnboarding(): Promise<void> {
  try {
    localStorage.setItem('flx.onboarding.v1', 'done');
  } catch {
    // Storage can be blocked; the host flag is the durable record.
  }
  if (host) {
    try {
      await host.completeOnboarding();
    } catch {
      // The browser flag is still written.
    }
  }
}

export const isDesktop = host !== null;

export const capabilities = {
  install: isDesktop,
  launch: isDesktop,
  microsoft: isDesktop,
  fileSystem: isDesktop,
  modsFolder: isDesktop,
  tokenStorage: isDesktop,
};

const desktopRequired = (what: string): JobResult => ({
  ok: false,
  code: 'desktop',
  error: `${what} needs the FLERIX Windows host. The panel you are in is the web build.`,
});

/* ------------------------------ system ------------------------------ */

export async function systemInfo(): Promise<SystemInfo> {
  if (host) return host.system();

  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { platform?: string } };
  const totalRamMb = nav.deviceMemory ? nav.deviceMemory * 1024 : null;
  return {
    totalRamMb,
    cpus: navigator.hardwareConcurrency || 4,
    os: nav.userAgentData?.platform || navigator.platform || 'Unknown',
    arch: /arm/i.test(navigator.userAgent) ? 'arm64' : 'x64',
    java: [],
    gameDir: null,
    logsDir: null,
  };
}

export async function listGameDrives(): Promise<string[]> {
  if (!host) return [];
  try {
    return await host.listDrives();
  } catch {
    return [];
  }
}

export async function chooseFolder(kind: 'game' | 'java' | 'mods'): Promise<string | null> {
  if (!host) return null;
  return host.chooseFolder(kind);
}

export async function chooseFile(
  kind: 'skin' | 'modpack',
): Promise<{ path: string; name: string; dataUrl: string } | null> {
  if (!host) return null;
  return host.chooseFile(kind);
}

export async function openExternal(url: string): Promise<void> {
  if (host) {
    await host.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function openLocalPath(target: string): Promise<void> {
  if (host) await host.openPath(target);
}

/* ---------------------------- file output --------------------------- */

export async function saveTextFile(
  fileName: string,
  contents: string,
  mime = 'application/json',
): Promise<JobResult> {
  if (host) {
    const target = await host.saveFile(fileName, contents);
    if (target) return { ok: true, detail: target };
    return { ok: false, error: 'The file dialog was cancelled.', code: 'cancelled' };
  }

  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { ok: true, detail: 'Saved through the browser download.' };
}

/** Saves a data URL (a skin PNG) as a file. */
export async function saveDataUrlFile(
  fileName: string,
  dataUrl: string,
): Promise<JobResult> {
  if (host) {
    const target = await host.saveSkin(fileName, dataUrl);
    return target
      ? { ok: true, detail: target }
      : { ok: false, error: 'The file dialog was cancelled.', code: 'cancelled' };
  }
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return { ok: true, detail: 'Saved through the browser download.' };
}

export async function downloadUrl(url: string, fileName: string): Promise<JobResult> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
    return { ok: true, detail: fileName };
  } catch {
    return {
      ok: false,
      code: 'failed',
      error: `Could not download ${fileName}. The file host may be unreachable.`,
    };
  }
}

/* ------------------------------- jobs ------------------------------- */

export async function installVersion(request: Omit<InstallRequest, 'jobId'>): Promise<JobResult> {
  if (!host) return desktopRequired('Installing a version');
  return host.installVersion({ ...request, jobId: `install_${Date.now()}` });
}

export async function launchGame(request: Omit<LaunchRequest, 'jobId'>): Promise<JobResult> {
  if (!host) return desktopRequired('Launching Minecraft');
  return host.launch({ ...request, jobId: `launch_${Date.now()}` });
}

export async function stopGame(): Promise<boolean> {
  if (!host) return false;
  return host.stopGame();
}

export async function installMod(request: ModDownloadRequest): Promise<JobResult> {
  if (host) return host.downloadMod(request);
  return downloadUrl(request.url, request.fileName);
}

export async function installContent(
  request: Omit<ContentInstallRequest, 'jobId'> & { jobId?: string },
): Promise<JobResult> {
  if (!host) return desktopRequired('Installing shaders and resource packs');
  return host.installContent({
    ...request,
    jobId: request.jobId ?? `content_${Date.now()}`,
  });
}

export async function installModpackPack(
  request: Omit<ModpackInstallRequest, 'jobId'> & { jobId?: string },
): Promise<JobResult> {
  if (!host) return desktopRequired('Installing a Modrinth modpack');
  return host.installModpack({
    ...request,
    jobId: request.jobId ?? `modpack_${Date.now()}`,
  });
}

export async function scanModpacks(request: {
  gameDir: string | null;
}): Promise<ScannedModpack[]> {
  if (!host) return [];
  return host.scanModpacks(request);
}

export function onProgress(callback: (progress: JobProgress) => void): () => void {
  return host ? host.onProgress(callback) : () => undefined;
}

export function onGameLog(callback: (line: GameLogLine) => void): () => void {
  return host ? host.onGameLog(callback) : () => undefined;
}

export function onGameExit(callback: (exit: GameExit) => void): () => void {
  return host ? host.onGameExit(callback) : () => undefined;
}

export async function checkForUpdates(): Promise<{ ok: boolean; error?: string }> {
  if (!host) return { ok: false, error: 'The Windows host is required for updates.' };
  return host.checkForUpdates();
}

export async function installUpdate(): Promise<{ ok: boolean }> {
  if (!host) return { ok: false };
  return host.installUpdate();
}

export function onUpdateStatus(callback: (status: UpdateStatus) => void): () => void {
  return host ? host.onUpdateStatus(callback) : () => undefined;
}

/* --------------------------- authentication -------------------------- */

export async function beginMicrosoftSignIn(): Promise<
  { ok: true; start: DeviceCodeStart } | { ok: false; error: string; code: 'desktop' | 'failed' }
> {
  if (!host) {
    return {
      ok: false,
      code: 'desktop',
      error:
        'Microsoft sign-in talks to login.microsoftonline.com from the main process, so it runs in the Windows host rather than in this browser panel.',
    };
  }
  try {
    const start = await host.authStart();
    return { ok: true, start };
  } catch (error) {
    return {
      ok: false,
      code: 'failed',
      error: error instanceof Error ? error.message : 'Microsoft sign-in could not start.',
    };
  }
}

export async function pollMicrosoftSignIn(
  deviceCode: string,
  intervalSeconds: number,
): Promise<DeviceCodePoll> {
  if (!host) return { state: 'error', message: 'The Windows host is not available.' };
  return host.authPoll(deviceCode, intervalSeconds);
}

export async function persistToken(accountId: string, token: StoredToken): Promise<void> {
  if (host) await host.saveToken(accountId, token);
}

export async function readToken(accountId: string): Promise<StoredToken | null> {
  if (!host) return null;
  return host.readToken(accountId);
}

/* --------------------------- Auth0 identity --------------------------- */

export async function beginAuth0SignIn(): Promise<
  { ok: true; user: Auth0User } | { ok: false; error: string; code: 'desktop' | 'failed' }
> {
  if (!host) {
    return {
      ok: false,
      code: 'desktop',
      error: 'Auth0 sign-in runs in the FLERIX Windows host.',
    };
  }
  try {
    const result = await host.auth0Login();
    if (!result.ok) return { ok: false, code: 'failed', error: result.error };
    return { ok: true, user: result.user };
  } catch (error) {
    return {
      ok: false,
      code: 'failed',
      error: error instanceof Error ? error.message : 'Auth0 sign-in could not start.',
    };
  }
}

export async function signOutAuth0(): Promise<void> {
  if (host) await host.auth0Logout();
}

export async function readAuth0Session(): Promise<{
  loggedIn: boolean;
  user: Auth0User | null;
  expiresAt?: number;
}> {
  if (!host) return { loggedIn: false, user: null };
  return host.auth0Session();
}

/* ------------------------------- skins ------------------------------ */

export async function applyMinecraftSkin(request: SkinApplyRequest): Promise<SkinApplyResult> {
  if (!host) {
    return {
      ok: false,
      code: 'offline',
      error: 'Skin upload runs in the FLERIX Windows host. Open the desktop app to apply a skin.',
    };
  }
  try {
    return await host.applySkin(request);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The skin could not be applied.',
    };
  }
}

export async function fetchMinecraftProfile(request: {
  accountId: string;
  accountKind: 'microsoft' | 'offline';
}): Promise<SkinApplyResult> {
  if (!host) {
    return {
      ok: false,
      code: 'offline',
      error: 'Loading the account skin runs in the FLERIX Windows host.',
    };
  }
  try {
    return await host.fetchMinecraftProfile(request);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The Minecraft profile could not be read.',
    };
  }
}

export async function removeStoredToken(accountId: string): Promise<void> {
  if (host) await host.removeStoredToken(accountId);
}

/* ----------------------------- cosmetics ---------------------------- */

const desktopRequiredCosmetics = (): CosmeticsResult => ({
  ok: false,
  error: 'Cosmetic files live in the game folder. Open the FLERIX Windows desktop app to equip them.',
});

export async function readCosmetics(target: CosmeticsTarget): Promise<CosmeticsResult> {
  if (!host) return desktopRequiredCosmetics();
  return host.getCosmetics(target);
}

export async function equipCosmeticCape(
  target: CosmeticsTarget,
  id: string | null,
): Promise<CosmeticsResult> {
  if (!host) return desktopRequiredCosmetics();
  return host.equipCape(target, id);
}

export async function setCosmeticEquipped(
  target: CosmeticsTarget,
  id: string,
  equipped: boolean,
): Promise<CosmeticsResult> {
  if (!host) return desktopRequiredCosmetics();
  return host.setCosmeticEquipped(target, id, equipped);
}

export async function addCustomCosmeticArt(
  target: CosmeticsTarget,
  request: { type: 'cape' | 'cosmetic'; name: string; dataUrl: string },
): Promise<CosmeticsResult> {
  if (!host) return desktopRequiredCosmetics();
  return host.addCustomCosmeticArt(target, request);
}

export async function removeCustomCosmeticArt(
  target: CosmeticsTarget,
  request: { type: 'cape' | 'cosmetic'; id: string },
): Promise<CosmeticsResult> {
  if (!host) return desktopRequiredCosmetics();
  return host.removeCustomCosmeticArt(target, request);
}

/* ------------------------------ window ------------------------------ */

export function windowAction(action: 'minimize' | 'maximize' | 'close'): void {
  if (!host) return;
  if (action === 'minimize') host.window.minimize();
  else if (action === 'maximize') void host.window.toggleMaximize();
  else host.window.close();
}
