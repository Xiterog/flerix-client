import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { createLayout } from '../core/hud';
import { createStarterSkins } from '../core/skins';
import { removeStoredToken } from '../lib/bridge';
import { uid } from '../lib/format';
import { offlineUuid } from '../lib/md5';
import type {
  Account,
  AppState,
  HudElementId,
  HudLayout,
  ModEntry,
  Modpack,
  PlaySession,
  Settings,
  SkinAsset,
} from '../core/types';

const STORAGE_KEY = 'flerix.client.state.v3';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'cream',
  accent: 'cream',
  animations: true,

  selectedVersionId: '1.20.1',
  selectedLoader: 'fabric',
  selectedProfile: 'balanced',

  ramMb: 4096,
  autoRam: true,
  autoBoost: true,
  gameBoost: true,
  jvmPreset: 'aikar',
  customFlags: '',
  javaPath: '',
  gameDirMode: 'default',
  customGameDir: '',

  resolutionWidth: 1920,
  resolutionHeight: 1080,
  fullscreen: false,

  renderDistance: 10,
  simulationDistance: 8,
  maxFps: 180,
  graphics: 'fancy',
  particles: 'decreased',
  entityShadows: true,
  clouds: 'fancy',
  bobView: true,
  mipmapLevels: 4,
  guiScale: 2,

  mouseSensitivity: 100,
  rawInput: true,
  invertMouse: false,
  autoJump: false,
  masterVolume: 100,
  musicVolume: 35,

  downloadConcurrency: 8,
  verifyDownloads: true,
  showSnapshots: false,
  keepLauncherOpen: true,
  reopenOnExit: false,
};

export type ToastTone = 'info' | 'ok' | 'warn' | 'bad';

export interface Toast {
  id: string;
  tone: ToastTone;
  title: string;
  message?: string;
}

interface AppContextValue {
  state: AppState;
  settings: Settings;
  toasts: Toast[];
  activeAccount: Account | null;
  skins: SkinAsset[];
  activeSkin: SkinAsset | null;
  activeHud: HudLayout | null;
  totalPlaytimeSeconds: number;
  notify: (tone: ToastTone, title: string, message?: string) => void;
  dismissToast: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  addAccount: (account: Account) => void;
  removeAccount: (id: string) => void;
  setActiveAccount: (id: string, skinId?: string | null) => void;
  markSkinApplied: (accountId: string, skinId: string) => void;
  signOut: () => void;
  addSkin: (skin: SkinAsset) => void;
  updateSkin: (id: string, patch: Partial<SkinAsset>) => void;
  removeSkin: (id: string) => void;
  setActiveSkin: (id: string) => void;
  recordSession: (session: PlaySession) => void;
  addMod: (mod: ModEntry) => void;
  updateMod: (projectId: string, patch: Partial<ModEntry>) => void;
  removeMod: (projectId: string) => void;
  saveModpack: (pack: Modpack) => void;
  deleteModpack: (id: string) => void;
  applyModpack: (id: string) => number;
  saveHud: (layout: HudLayout) => void;
  setActiveHud: (id: string) => void;
  deleteHud: (id: string) => void;
  updateHudElement: (id: HudElementId, patch: Partial<HudLayout['elements'][number]>) => void;
  replaceHudElements: (elements: HudLayout['elements']) => void;
  setInstalled: (versionId: string, loader: string, sizeMb: number | null) => void;
  resetAll: () => void;
  hydrate: (next: AppState) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function createInitialState(): AppState {
  const now = new Date().toISOString();
  const player: Account = {
    id: uid('acc'),
    kind: 'offline',
    name: 'Player',
    uuid: offlineUuid('Player'),
    addedAt: now,
    lastUsedAt: null,
    skinId: 'voidrunner',
  };
  const hud = createLayout('Default');
  return {
    schema: 3,
    settings: { ...DEFAULT_SETTINGS },
    accounts: [player],
    activeAccountId: player.id,
    skins: createStarterSkins(),
    activeSkinId: 'voidrunner',
    sessions: [],
    mods: [],
    modpacks: [],
    hudLayouts: [hud],
    activeHudId: hud.id,
    installed: [],
  };
}

function readStored(): Partial<AppState> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Merges stored values over a fresh state, keeping arrays and settings sane. */
function hydrateState(base: AppState): AppState {
  const stored = readStored();
  if (!stored) return base;

  const skins =
    Array.isArray(stored.skins) && stored.skins.length
      ? stored.skins.filter((skin): skin is SkinAsset => Boolean(skin?.dataUrl && skin?.id))
      : base.skins;
  // Starter skins are re-drawn every boot so a cleared cache cannot blank the viewer.
  for (const starter of base.skins) {
    if (!skins.some((skin) => skin.id === starter.id)) skins.push(starter);
  }

  const storedAccounts = Array.isArray(stored.accounts)
    ? stored.accounts.filter((account): account is Account => Boolean(account?.id && account?.name))
    : base.accounts;
  const accounts = storedAccounts.length ? storedAccounts : base.accounts;

  const hudLayouts = Array.isArray(stored.hudLayouts) && stored.hudLayouts.length
    ? stored.hudLayouts.filter((layout): layout is HudLayout => Boolean(layout?.id && layout?.elements))
    : base.hudLayouts;

  const settings: Settings = { ...DEFAULT_SETTINGS };
  if (stored.settings && typeof stored.settings === 'object') {
    for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>) {
      const value = stored.settings[key];
      if (value !== undefined) {
        (settings as unknown as Record<string, unknown>)[key] = value;
      }
    }
  }

  const activeHudId = hudLayouts.some((layout) => layout.id === stored.activeHudId)
    ? (stored.activeHudId as string)
    : hudLayouts[0]?.id ?? null;

  const activeAccountId = accounts.some((account) => account.id === stored.activeAccountId)
    ? (stored.activeAccountId as string)
    : accounts[0]?.id ?? null;
  // The active account's own skin wins over the last global selection, so a
  // reload keeps showing the skin that belongs to the account in use.
  const accountSkinId = accounts.find((account) => account.id === activeAccountId)?.skinId ?? null;
  const preferredSkinId =
    accountSkinId && skins.some((skin) => skin.id === accountSkinId)
      ? accountSkinId
      : stored.activeSkinId;

  return {
    ...base,
    settings,
    skins,
    accounts,
    activeAccountId,
    activeSkinId: skins.some((skin) => skin.id === preferredSkinId)
      ? (preferredSkinId as string)
      : skins[0]?.id ?? null,
    sessions: Array.isArray(stored.sessions) ? stored.sessions.slice(-400) : [],
    mods: Array.isArray(stored.mods) ? stored.mods : [],
    modpacks: Array.isArray(stored.modpacks) ? stored.modpacks : [],
    hudLayouts,
    activeHudId,
    installed: Array.isArray(stored.installed) ? stored.installed : [],
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => hydrateState(createInitialState()));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const handle = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // A full quota must not break the session; state stays in memory.
      }
    }, 220);
    return () => window.clearTimeout(handle);
  }, [state]);

  useEffect(() => {
    const root = document.documentElement;
    // FLX CLIENT ships with one monochrome theme: black surfaces, silver and white highlights.
    root.dataset.theme = 'dark';
    root.dataset.accent = 'cream';
    root.dataset.motion = state.settings.animations ? 'full' : 'reduced';
  }, [state.settings.animations]);

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) window.clearTimeout(timer);
      timers.current.clear();
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) window.clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const notify = useCallback(
    (tone: ToastTone, title: string, message?: string) => {
      const toast: Toast = { id: uid('toast'), tone, title, message };
      setToasts((current) => [...current.slice(-3), toast]);
      const timer = window.setTimeout(() => {
        setToasts((current) => current.filter((entry) => entry.id !== toast.id));
        timers.current.delete(toast.id);
      }, tone === 'bad' ? 7200 : 4600);
      timers.current.set(toast.id, timer);
    },
    [],
  );

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setState((current) => ({ ...current, settings: { ...current.settings, ...patch } }));
  }, []);

  const addAccount = useCallback((account: Account) => {
    setState((current) => {
      const existing = current.accounts.filter((entry) => entry.id !== account.id);
      const skinId = account.skinId ?? current.activeSkinId;
      return {
        ...current,
        accounts: [...existing, { ...account, skinId }],
        activeAccountId: account.id,
        activeSkinId: current.skins.some((skin) => skin.id === skinId) ? skinId : current.activeSkinId,
      };
    });
  }, []);

  const removeAccount = useCallback((id: string) => {
    void removeStoredToken(id);
    setState((current) => {
      const accounts = current.accounts.filter((account) => account.id !== id);
      return {
        ...current,
        accounts,
        activeAccountId:
          current.activeAccountId === id ? accounts[0]?.id ?? null : current.activeAccountId,
      };
    });
  }, []);

  const setActiveAccount = useCallback((id: string, skinId?: string | null) => {
    setState((current) => {
      const account = current.accounts.find((entry) => entry.id === id);
      const wanted = skinId ?? account?.skinId ?? null;
      const skinExists = wanted !== null && current.skins.some((skin) => skin.id === wanted);
      return {
        ...current,
        activeAccountId: id,
        activeSkinId: skinExists ? wanted : current.activeSkinId,
        accounts: current.accounts.map((entry) =>
          entry.id === id ? { ...entry, lastUsedAt: new Date().toISOString() } : entry,
        ),
      };
    });
  }, []);

  const markSkinApplied = useCallback((accountId: string, skinId: string) => {
    setState((current) => ({
      ...current,
      accounts: current.accounts.map((account) =>
        account.id === accountId ? { ...account, appliedSkinId: skinId } : account,
      ),
    }));
  }, []);

  const signOut = useCallback(() => {
    setState((current) => ({ ...current, activeAccountId: null }));
  }, []);

  const addSkin = useCallback((skin: SkinAsset) => {
    setState((current) => ({
      ...current,
      skins: [...current.skins, skin],
      activeSkinId: skin.id,
      accounts: current.accounts.map((account) =>
        account.id === current.activeAccountId ? { ...account, skinId: skin.id } : account,
      ),
    }));
  }, []);

  const updateSkinAsset = useCallback((id: string, patch: Partial<SkinAsset>) => {
    setState((current) => ({
      ...current,
      skins: current.skins.map((skin) => (skin.id === id ? { ...skin, ...patch } : skin)),
    }));
  }, []);

  const removeSkin = useCallback((id: string) => {
    setState((current) => {
      const skins = current.skins.filter((skin) => skin.id !== id || skin.source === 'builtin');
      const nextActive = skins.some((skin) => skin.id === current.activeSkinId)
        ? current.activeSkinId
        : skins[0]?.id ?? null;
      return {
        ...current,
        skins,
        activeSkinId: nextActive,
        accounts: current.accounts.map((account) =>
          account.skinId === id ? { ...account, skinId: nextActive } : account,
        ),
      };
    });
  }, []);

  const setActiveSkin = useCallback((id: string) => {
    setState((current) => ({
      ...current,
      activeSkinId: id,
      accounts: current.accounts.map((account) =>
        account.id === current.activeAccountId ? { ...account, skinId: id } : account,
      ),
    }));
  }, []);

  const recordSession = useCallback((session: PlaySession) => {
    setState((current) => ({ ...current, sessions: [...current.sessions, session].slice(-400) }));
  }, []);

  const addMod = useCallback((mod: ModEntry) => {
    setState((current) => {
      const others = current.mods.filter((entry) => entry.projectId !== mod.projectId);
      return { ...current, mods: [...others, mod] };
    });
  }, []);

  const updateMod = useCallback((projectId: string, patch: Partial<ModEntry>) => {
    setState((current) => ({
      ...current,
      mods: current.mods.map((entry) =>
        entry.projectId === projectId ? { ...entry, ...patch } : entry,
      ),
    }));
  }, []);

  const removeMod = useCallback((projectId: string) => {
    setState((current) => ({
      ...current,
      mods: current.mods.filter((entry) => entry.projectId !== projectId),
    }));
  }, []);

  const saveModpack = useCallback((pack: Modpack) => {
    setState((current) => {
      const exists = current.modpacks.some((entry) => entry.id === pack.id);
      return {
        ...current,
        modpacks: exists
          ? current.modpacks.map((entry) => (entry.id === pack.id ? pack : entry))
          : [pack, ...current.modpacks],
      };
    });
  }, []);

  const deleteModpack = useCallback((id: string) => {
    setState((current) => ({
      ...current,
      modpacks: current.modpacks.filter((pack) => pack.id !== id),
    }));
  }, []);

  const applyModpack = useCallback((id: string) => {
    let applied = 0;
    setState((current) => {
      const pack = current.modpacks.find((entry) => entry.id === id);
      if (!pack) return current;
      applied = pack.mods.length;
      const merged = new Map(current.mods.map((mod) => [mod.projectId, mod]));
      for (const mod of pack.mods) merged.set(mod.projectId, { ...mod });
      return {
        ...current,
        mods: [...merged.values()],
        settings: {
          ...current.settings,
          selectedLoader: pack.loader,
          selectedVersionId: pack.gameVersion,
          ramMb: pack.ramMb,
        },
      };
    });
    return applied;
  }, []);

  const saveHud = useCallback((layout: HudLayout) => {
    setState((current) => {
      const exists = current.hudLayouts.some((entry) => entry.id === layout.id);
      return {
        ...current,
        activeHudId: layout.id,
        hudLayouts: exists
          ? current.hudLayouts.map((entry) => (entry.id === layout.id ? layout : entry))
          : [...current.hudLayouts, layout],
      };
    });
  }, []);

  const setActiveHud = useCallback((id: string) => {
    setState((current) => ({ ...current, activeHudId: id }));
  }, []);

  const deleteHud = useCallback((id: string) => {
    setState((current) => {
      const hudLayouts = current.hudLayouts.filter((layout) => layout.id !== id);
      const safe = hudLayouts.length ? hudLayouts : [createLayout('Default')];
      return {
        ...current,
        hudLayouts: safe,
        activeHudId: safe.some((layout) => layout.id === current.activeHudId)
          ? current.activeHudId
          : safe[0].id,
      };
    });
  }, []);

  const updateHudElement = useCallback(
    (id: HudElementId, patch: Partial<HudLayout['elements'][number]>) => {
      setState((current) => ({
        ...current,
        hudLayouts: current.hudLayouts.map((layout) =>
          layout.id !== current.activeHudId
            ? layout
            : {
                ...layout,
                updatedAt: new Date().toISOString(),
                elements: layout.elements.map((element) =>
                  element.id === id ? { ...element, ...patch } : element,
                ),
              },
        ),
      }));
    },
    [],
  );

  const replaceHudElements = useCallback((elements: HudLayout['elements']) => {
    setState((current) => ({
      ...current,
      hudLayouts: current.hudLayouts.map((layout) =>
        layout.id !== current.activeHudId
          ? layout
          : { ...layout, elements, updatedAt: new Date().toISOString() },
      ),
    }));
  }, []);

  const setInstalled = useCallback(
    (versionId: string, loader: string, sizeMb: number | null) => {
      setState((current) => {
        const id = `${versionId}-${loader}`;
        const entry = {
          id,
          versionId,
          loader: loader as AppState['installed'][number]['loader'],
          loaderVersion: null,
          installedAt: new Date().toISOString(),
          sizeMb,
        };
        return {
          ...current,
          installed: [...current.installed.filter((item) => item.id !== id), entry],
        };
      });
    },
    [],
  );

  const hydrate = useCallback((next: AppState) => {
    setState(hydrateState({ ...next, schema: 3 }));
  }, []);

  const resetAll = useCallback(() => {
    const fresh = createInitialState();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage may be unavailable; the in-memory state is authoritative.
    }
    setState(fresh);
  }, []);

  const value = useMemo<AppContextValue>(() => {
    const activeAccount =
      state.accounts.find((account) => account.id === state.activeAccountId) ?? null;
          const activeSkin =
        state.skins.find((skin) => skin.id === state.activeSkinId) ?? state.skins[0] ?? null;
      const skins = state.skins;
    const activeHud =
      state.hudLayouts.find((layout) => layout.id === state.activeHudId) ??
      state.hudLayouts[0] ??
      null;
    const totalPlaytimeSeconds = state.sessions.reduce((total, session) => total + session.seconds, 0);
    return {
      state,
      settings: state.settings,
      toasts,
      activeAccount,
      skins,
      activeSkin,
      activeHud,
      totalPlaytimeSeconds,
      notify,
      dismissToast,
      updateSettings,
      addAccount,
      removeAccount,
      setActiveAccount,
      markSkinApplied,
      signOut,
      addSkin,
      updateSkin: updateSkinAsset,
      removeSkin,
      setActiveSkin,
      recordSession,
      addMod,
      updateMod,
      removeMod,
      saveModpack,
      deleteModpack,
      applyModpack,
      saveHud,
      setActiveHud,
      deleteHud,
      updateHudElement,
      replaceHudElements,
      setInstalled,
      resetAll,
      hydrate,
    };
  }, [
    state,
    toasts,
    notify,
    dismissToast,
    updateSettings,
    addAccount,
    removeAccount,
    setActiveAccount,
    markSkinApplied,
    signOut,
    addSkin,
    updateSkinAsset,
    removeSkin,
    setActiveSkin,
    recordSession,
    addMod,
    updateMod,
    removeMod,
    saveModpack,
    deleteModpack,
    applyModpack,
    saveHud,
    setActiveHud,
    deleteHud,
    updateHudElement,
    replaceHudElements,
    setInstalled,
    resetAll,
    hydrate,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}
