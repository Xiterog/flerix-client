import type { ModrinthVersion } from '../lib/api';

/**
 * The Minecraft releases FLERIX Client supports. Everything the version manager
 * installs is limited to this list; modpacks may still target any version,
 * because their index declares the game version they were built for.
 */
export const SUPPORTED_VERSIONS = ['1.16.5', '1.20.1', '1.20.4', '1.21.1', '1.21.4'] as const;

export type SupportedVersion = (typeof SUPPORTED_VERSIONS)[number];

export function isSupportedVersion(id: string | null | undefined): boolean {
  return Boolean(id) && (SUPPORTED_VERSIONS as readonly string[]).includes(id as string);
}

export const SUPPORTED_VERSION_NOTES: Record<SupportedVersion, string> = {
  '1.16.5': 'The long-running 1.16.5 PvP scene and its mods.',
  '1.20.1': 'The most widely used modern PvP version.',
  '1.20.4': 'Modern combat, newer mod builds.',
  '1.21.1': 'Current PvP release with the newest mods.',
  '1.21.4': 'Latest release in this client.',
};

export type ContentKind = 'shader' | 'resourcepack';

export interface ContentMeta {
  kind: ContentKind;
  route: string;
  title: string;
  kicker: string;
  blurb: string;
  /** The instance subfolder the host writes into. */
  folder: 'shaderpacks' | 'resourcepacks';
  /** Extensions a valid file may have. */
  extensions: string[];
  installHint: string;
  playHint: string;
}

export const CONTENT_META: Record<ContentKind, ContentMeta> = {
  shader: {
    kind: 'shader',
    route: '/shaders',
    title: 'Shaders',
    kicker: 'Visual mods',
    blurb:
      'Browse Modrinth shader packs, install them into the selected instance and launch Minecraft with them in place. The shader itself still has to be picked inside the game or a shader loader.',
    folder: 'shaderpacks',
    extensions: ['.zip'],
    installHint:
      'The host writes the .zip into <instance>/shaderpacks for the selected version and loader.',
    playHint:
      'Your game has to have Iris or OptiFine installed for shaders to render; FLERIX does not bundle either.',
  },
  resourcepack: {
    kind: 'resourcepack',
    route: '/resource-packs',
    title: 'Resource packs',
    kicker: 'Visual mods',
    blurb:
      'Browse Modrinth resource packs, install the .zip into the selected instance and launch. Packs are selected from Minecraft’s own resource pack screen.',
    folder: 'resourcepacks',
    extensions: ['.zip'],
    installHint:
      'The host writes the .zip into <instance>/resourcepacks for the selected version and loader.',
    playHint:
      'Vanilla Minecraft reads the folder directly, so an installed pack shows up in Options → Resource Packs.',
  },
};

export function isValidContentFile(kind: ContentKind, fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return CONTENT_META[kind].extensions.some((extension) => lower.endsWith(extension));
}

/** Newest release that targets the selected game version, else the newest release. */
export function preferContentVersion(
  versions: ModrinthVersion[],
  gameVersion: string,
): ModrinthVersion | null {
  if (!versions.length) return null;
  const releases = versions.filter((version) => version.version_type === 'release');
  const pool = releases.length ? releases : versions;
  const sorted = [...pool].sort(
    (a, b) => new Date(b.date_published).getTime() - new Date(a.date_published).getTime(),
  );
  return (
    sorted.find((version) => version.game_versions.includes(gameVersion)) ?? sorted[0] ?? null
  );
}

/** Versions that overlap the supported releases, newest first. */
export function supportedOnly(versions: ModrinthVersion[]): ModrinthVersion[] {
  return versions
    .filter((version) =>
      version.game_versions.some((id) => isSupportedVersion(id)),
    )
    .sort(
      (a, b) => new Date(b.date_published).getTime() - new Date(a.date_published).getTime(),
    );
}
