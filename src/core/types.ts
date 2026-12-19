/** Shared domain types for the FLERIX renderer and the Windows host. */

export type LoaderId = 'vanilla' | 'fabric' | 'forge' | 'neoforge';

export type PerfProfileId = 'potato' | 'low' | 'balanced' | 'high' | 'competitive';

export type GameDirMode = 'default' | 'custom';

export interface VersionSummary {
  id: string;
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha';
  url: string;
  releaseTime: string;
  sha1: string;
  complianceLevel?: number;
}

export interface VersionManifest {
  latest: { release: string; snapshot: string };
  versions: VersionSummary[];
  fetchedAt: number;
}

export interface VersionDetail {
  id: string;
  type: string;
  mainClass: string;
  assets: string;
  javaVersion?: { component: string; majorVersion: number };
  releaseTime: string;
  time: string;
  libraries: Array<{ name: string; downloads?: { artifact?: { size?: number; url?: string } } }>;
  downloads: Record<string, { url?: string; size?: number }>;
}

export interface InstalledInstance {
  id: string;
  versionId: string;
  loader: LoaderId;
  loaderVersion: string | null;
  installedAt: string;
  sizeMb: number | null;
}

export interface Account {
  id: string;
  kind: 'microsoft' | 'offline';
  name: string;
  uuid: string;
  addedAt: string;
  lastUsedAt: string | null;
  skinId: string | null;
  /** The library skin most recently confirmed on the Mojang profile. */
  appliedSkinId?: string | null;
}

export interface SkinAsset {
  id: string;
  name: string;
  model: 'classic' | 'slim';
  source: 'builtin' | 'upload' | 'account';
  dataUrl: string;
  addedAt: string;
}

export interface PlaySession {
  id: string;
  versionId: string;
  label: string;
  startedAt: string;
  endedAt: string;
  seconds: number;
}

export interface ModEntry {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  iconUrl: string | null;
  categories: string[];
  downloads: number;
  versionId: string;
  versionNumber: string;
  fileName: string;
  url: string;
  sha1: string | null;
  sizeBytes: number | null;
  enabled: boolean;
  loaders: string[];
  gameVersions: string[];
  installedAt: string;
}

export interface Modpack {
  id: string;
  name: string;
  description: string;
  gameVersion: string;
  loader: LoaderId;
  ramMb: number;
  mods: ModEntry[];
  createdAt: string;
  updatedAt: string;
  /** Downloaded packs keep their Modrinth source so the library can label them. */
  source?: 'local' | 'modrinth';
  sourceId?: string;
  versionNumber?: string;
  iconUrl?: string | null;
}

export type HudElementId =
  | 'keystrokes'
  | 'cps'
  | 'fps'
  | 'ping'
  | 'armor'
  | 'potions'
  | 'coords'
  | 'direction'
  | 'combo'
  | 'reach'
  | 'crosshair'
  | 'blockOverlay'
  | 'sprint'
  | 'sneak'
  | 'perspective'
  | 'zoom';

export interface HudElementState {
  id: HudElementId;
  enabled: boolean;
  /** Position as a percentage of the frame, anchored at the element's centre. */
  x: number;
  y: number;
  scale: number;
  color: string;
}

export interface HudLayout {
  id: string;
  name: string;
  elements: HudElementState[];
  updatedAt: string;
}

export interface Settings {
  theme: 'cream' | 'dark';
  accent: 'cream' | 'sand' | 'linen' | 'ivory';
  animations: boolean;

  selectedVersionId: string;
  selectedLoader: LoaderId;
  selectedProfile: PerfProfileId;

  ramMb: number;
  autoRam: boolean;
  /** Applies the low-pause PvP JVM plan to every launch automatically. */
  autoBoost: boolean;
  /** Raises the game process priority on Windows while Java runs. */
  gameBoost: boolean;
  jvmPreset: 'aikar' | 'pvp' | 'custom';
  customFlags: string;
  javaPath: string;
  gameDirMode: GameDirMode;
  customGameDir: string;

  resolutionWidth: number;
  resolutionHeight: number;
  fullscreen: boolean;

  /* Video options written to options.txt on launch. */
  renderDistance: number;
  simulationDistance: number;
  maxFps: number;
  graphics: 'fast' | 'fancy' | 'fabulous';
  particles: 'minimal' | 'decreased' | 'all';
  entityShadows: boolean;
  clouds: 'off' | 'fast' | 'fancy';
  bobView: boolean;
  mipmapLevels: number;
  guiScale: number;

  /* Controls and audio, also written to options.txt. */
  mouseSensitivity: number;
  rawInput: boolean;
  invertMouse: boolean;
  autoJump: boolean;
  masterVolume: number;
  musicVolume: number;

  downloadConcurrency: number;
  verifyDownloads: boolean;
  showSnapshots: boolean;
  keepLauncherOpen: boolean;
  reopenOnExit: boolean;
}

export interface AppState {
  schema: number;
  settings: Settings;
  accounts: Account[];
  activeAccountId: string | null;
  skins: SkinAsset[];
  activeSkinId: string | null;
  sessions: PlaySession[];
  mods: ModEntry[];
  modpacks: Modpack[];
  hudLayouts: HudLayout[];
  activeHudId: string | null;
  installed: InstalledInstance[];
}
