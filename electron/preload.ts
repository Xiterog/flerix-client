import { contextBridge, ipcRenderer } from 'electron';
import type {
  ContentInstallRequest,
  CosmeticsState,
  CosmeticsTarget,
  FlxHost,
  GameExit,
  GameLogLine,
  JobProgress,
  ModDownloadRequest,
  InstallRequest,
  LaunchRequest,
  ModpackInstallRequest,
  PresenceSyncRequest,
  UpdateStatus,
} from '../src/lib/bridge';

/** The only bridge the renderer ever sees. Node stays out of the page. */

const api: FlxHost = {
  isDesktop: true,
  platform: process.platform,
  version: '1.2.8',

  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:maximize') as Promise<boolean>,
    close: () => ipcRenderer.send('window:close'),
  },

  onboardingDone: () => ipcRenderer.invoke('onboarding:get') as Promise<boolean>,
  completeOnboarding: () => ipcRenderer.invoke('onboarding:complete') as Promise<boolean>,

  system: () => ipcRenderer.invoke('system:info'),
  listDrives: () => ipcRenderer.invoke('system:drives') as Promise<string[]>,
  chooseFolder: (kind) => ipcRenderer.invoke('dialog:folder', kind),
  chooseFile: (kind) => ipcRenderer.invoke('dialog:file', kind),
  readText: (filePath) => ipcRenderer.invoke('file:read', filePath),
  writeText: (filePath, contents) => ipcRenderer.invoke('file:write', filePath, contents),
  saveFile: (fileName, contents) => ipcRenderer.invoke('file:save', fileName, contents),
  saveSkin: (fileName, dataUrl) => ipcRenderer.invoke('skin:save', fileName, dataUrl),
  openExternal: (url) => ipcRenderer.invoke('shell:external', url),
  openPath: (target) => ipcRenderer.invoke('shell:path', target),

  installVersion: (request: InstallRequest) => ipcRenderer.invoke('version:install', request),
  launch: (request: LaunchRequest) => ipcRenderer.invoke('game:launch', request),
  stopGame: () => ipcRenderer.invoke('game:stop'),

  onProgress: (callback: (progress: JobProgress) => void) => {
    const handler = (_event: unknown, progress: JobProgress) => callback(progress);
    ipcRenderer.on('job:progress', handler);
    return () => {
      ipcRenderer.off('job:progress', handler);
    };
  },

  onGameLog: (callback: (line: GameLogLine) => void) => {
    const handler = (_event: unknown, line: GameLogLine) => callback(line);
    ipcRenderer.on('game:log', handler);
    return () => {
      ipcRenderer.off('game:log', handler);
    };
  },

  onGameExit: (callback: (exit: GameExit) => void) => {
    const handler = (_event: unknown, exit: GameExit) => callback(exit);
    ipcRenderer.on('game:exit', handler);
    return () => {
      ipcRenderer.off('game:exit', handler);
    };
  },

  authStart: () => ipcRenderer.invoke('auth:start'),
  authPoll: (deviceCode, intervalSeconds) =>
    ipcRenderer.invoke('auth:poll', deviceCode, intervalSeconds),

  auth0Login: () => ipcRenderer.invoke('auth0:login'),
  auth0Logout: () => ipcRenderer.invoke('auth0:logout'),
  auth0Session: () => ipcRenderer.invoke('auth0:session'),

  applySkin: (request) => ipcRenderer.invoke('skin:apply', request),
  fetchMinecraftProfile: (request) => ipcRenderer.invoke('skin:fetch-profile', request),
  removeStoredToken: (accountId) => ipcRenderer.invoke('account:remove-token', accountId),

  getCosmetics: (target: CosmeticsTarget) =>
    ipcRenderer.invoke('cosmetics:get', target) as Promise<
      { ok: true; state: CosmeticsState } | { ok: false; error: string }
    >,
  equipCape: (target: CosmeticsTarget, id: string | null) =>
    ipcRenderer.invoke('cosmetics:equip-cape', target, id),
  setCosmeticEquipped: (target: CosmeticsTarget, id: string, equipped: boolean) =>
    ipcRenderer.invoke('cosmetics:set-cosmetic', target, id, equipped),
  addCustomCosmeticArt: (target: CosmeticsTarget, request) =>
    ipcRenderer.invoke('cosmetics:add-art', target, request),
  removeCustomCosmeticArt: (target: CosmeticsTarget, request) =>
    ipcRenderer.invoke('cosmetics:remove-art', target, request),

  downloadMod: (request: ModDownloadRequest) => ipcRenderer.invoke('mod:download', request),
  installContent: (request: ContentInstallRequest) =>
    ipcRenderer.invoke('content:install', request),
  installModpack: (request: ModpackInstallRequest) =>
    ipcRenderer.invoke('modpack:install', request),
  scanModpacks: (request) => ipcRenderer.invoke('modpack:scan', request),
  listMods: () => ipcRenderer.invoke('mod:list'),
  removeMod: (fileName) => ipcRenderer.invoke('mod:remove', fileName),

  saveToken: (accountId, token) => ipcRenderer.invoke('token:save', accountId, token),
  readToken: (accountId) => ipcRenderer.invoke('token:read', accountId),

  syncPresence: (request: PresenceSyncRequest) =>
    ipcRenderer.invoke('presence:sync', request),

  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => {
    const handler = (_event: unknown, status: UpdateStatus) => callback(status);
    ipcRenderer.on('update:status', handler);
    return () => {
      ipcRenderer.off('update:status', handler);
    };
  },
};

contextBridge.exposeInMainWorld('flerix', api);
