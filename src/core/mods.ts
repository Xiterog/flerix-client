import {
  loadProject,
  loadProjectVersions,
  pickPrimaryFile,
  type ModrinthProject,
  type ModrinthVersion,
} from '../lib/api';
import type { LoaderId } from './types';

export const LOADER_LABEL: Record<LoaderId, string> = {
  vanilla: 'Vanilla',
  fabric: 'Fabric',
  forge: 'Forge',
  neoforge: 'NeoForge',
};

export interface InstallStep {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  iconUrl: string | null;
  categories: string[];
  downloads: number;
  versionId: string;
  versionNumber: string;
  fileName: string;
  url: string;
  sha1: string | null;
  sizeBytes: number | null;
  loaders: string[];
  gameVersions: string[];
  /** True when this step is the mod the player asked for. */
  root: boolean;
}

export interface InstallPlan {
  rootTitle: string;
  steps: InstallStep[];
  warnings: string[];
}

function toStep(
  project: ModrinthProject,
  version: ModrinthVersion,
  root: boolean,
): InstallStep | null {
  const file = pickPrimaryFile(version);
  if (!file) return null;
  return {
    projectId: project.id,
    slug: project.slug,
    title: project.title,
    description: project.description,
    iconUrl: project.icon_url,
    categories: project.categories,
    downloads: project.downloads,
    versionId: version.id,
    versionNumber: version.version_number,
    fileName: file.filename,
    url: file.url,
    sha1: file.hashes?.sha1 ?? null,
    sizeBytes: file.size ?? null,
    loaders: version.loaders,
    gameVersions: version.game_versions,
    root,
  };
}

/** Newest version that matches both the game version and the loader. */
function chooseVersion(versions: ModrinthVersion[]): ModrinthVersion | null {
  if (!versions.length) return null;
  const releases = versions.filter((version) => version.version_type === 'release');
  const pool = releases.length ? releases : versions;
  return [...pool].sort(
    (a, b) => new Date(b.date_published).getTime() - new Date(a.date_published).getTime(),
  )[0];
}

/**
 * Resolves a mod and its required dependencies for one game version and loader.
 * Every step is a real file from Modrinth; unsupported dependencies are
 * reported instead of being silently dropped.
 */
export async function planModInstall(
  slugOrId: string,
  gameVersion: string,
  loader: string,
): Promise<InstallPlan> {
  const warnings: string[] = [];
  const root = await loadProject(slugOrId);
  const versions = await loadProjectVersions(root.id, gameVersion, loader);
  const chosen = chooseVersion(versions);

  if (!chosen) {
    throw new Error(
      `${root.title} has no ${loader} build for Minecraft ${gameVersion}.`,
    );
  }

  const rootStep = toStep(root, chosen, true);
  if (!rootStep) throw new Error(`${root.title} has no downloadable file.`);

  const steps: InstallStep[] = [rootStep];
  const seen = new Set<string>([root.id]);

  const queue: Array<{ projectId: string; label: string; depth: number }> = chosen.dependencies
    .filter((dependency) => dependency.dependency_type === 'required' && dependency.project_id)
    .map((dependency) => ({
      projectId: dependency.project_id as string,
      label: root.title,
      depth: 1,
    }));

  while (queue.length) {
    const next = queue.shift();
    if (!next) break;
    if (seen.has(next.projectId)) continue;
    seen.add(next.projectId);

    let dependencyProject: ModrinthProject;
    try {
      dependencyProject = await loadProject(next.projectId);
    } catch {
      warnings.push(`A required dependency of ${next.label} could not be read.`);
      continue;
    }

    let dependencyVersion: ModrinthVersion | null = null;
    try {
      const candidates = await loadProjectVersions(dependencyProject.id, gameVersion, loader);
      dependencyVersion = chooseVersion(candidates);
    } catch {
      warnings.push(`${dependencyProject.title} could not be queried.`);
      continue;
    }

    if (!dependencyVersion) {
      warnings.push(
        `${dependencyProject.title} has no ${loader} build for ${gameVersion}; ${root.title} may not load without it.`,
      );
      continue;
    }

    const step = toStep(dependencyProject, dependencyVersion, false);
    if (!step) {
      warnings.push(`${dependencyProject.title} has no downloadable file.`);
      continue;
    }

    steps.push(step);

    if (next.depth < 3) {
      for (const transitive of dependencyVersion.dependencies) {
        if (transitive.dependency_type === 'required' && transitive.project_id) {
          queue.push({
            projectId: transitive.project_id,
            label: dependencyProject.title,
            depth: next.depth + 1,
          });
        }
      }
    }
  }

  return { rootTitle: root.title, steps, warnings };
}

/** Checks live loader support for a list of Modrinth slugs. */
export async function checkLoaderSupport(
  slugs: string[],
  loader: LoaderId,
): Promise<Map<string, boolean>> {
  const support = new Map<string, boolean>();
  if (loader === 'vanilla') {
    for (const slug of slugs) support.set(slug, false);
    return support;
  }
  await Promise.all(
    slugs.map(async (slug) => {
      try {
        const project = await loadProject(slug);
        support.set(slug, project.loaders.includes(loader));
      } catch {
        support.set(slug, false);
      }
    }),
  );
  return support;
}

/** Minecraft versions covered by the bundled FLX client mod. */
export const CLIENT_MOD_MINECRAFT_LABEL = '1.21–1.21.1';
const CLIENT_MOD_MINECRAFT = ['1.21', '1.21.1'];

export function clientModSupports(versionId: string, loader: string): boolean {
  return loader === 'fabric' && CLIENT_MOD_MINECRAFT.includes(versionId.trim());
}
