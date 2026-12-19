import { useCallback, useState } from 'react';
import { LOADER_LABEL, planModInstall } from '../core/mods';
import { installMod, isDesktop } from '../lib/bridge';
import { pluralize } from '../lib/format';
import { useApp } from './app';

/**
 * Resolves a mod with its required dependencies and installs every file.
 * The same flow backs the marketplace, the optimisation stack and the
 * performance page, so behaviour can never drift between them.
 */
export function useModInstaller() {
  const { settings, addMod, notify } = useApp();
  const [busy, setBusy] = useState<string | null>(null);

  const install = useCallback(
    async (slug: string): Promise<boolean> => {
      if (busy) return false;
      if (settings.selectedLoader === 'vanilla') {
        notify(
          'warn',
          'No mod loader selected',
          'Choose Fabric, Forge or NeoForge before installing mods that need to load.',
        );
        return false;
      }
      setBusy(slug);
      try {
        const plan = await planModInstall(
          slug,
          settings.selectedVersionId,
          settings.selectedLoader,
        );

        for (const step of plan.steps) {
          const result = await installMod({
            url: step.url,
            fileName: step.fileName,
            sha1: step.sha1,
            projectSlug: step.slug,
          });
          if (!result.ok) {
            notify('bad', `${step.title} could not be added`, result.error);
            return false;
          }
          addMod({
            projectId: step.projectId,
            slug: step.slug,
            title: step.title,
            description: step.description,
            author: '',
            iconUrl: step.iconUrl,
            categories: step.categories,
            downloads: step.downloads,
            versionId: step.versionId,
            versionNumber: step.versionNumber,
            fileName: step.fileName,
            url: step.url,
            sha1: step.sha1,
            sizeBytes: step.sizeBytes,
            enabled: true,
            loaders: step.loaders,
            gameVersions: step.gameVersions,
            installedAt: new Date().toISOString(),
          });
        }

        notify(
          'ok',
          `${plan.rootTitle} added`,
          `${pluralize(plan.steps.length, 'file')} · ${LOADER_LABEL[settings.selectedLoader]} ${settings.selectedVersionId} · ${
            isDesktop ? 'written to the instance mods folder' : 'downloaded through the browser'
          }`,
        );
        for (const warning of plan.warnings.slice(0, 2)) {
          notify('warn', 'Dependency note', warning);
        }
        return true;
      } catch (error) {
        notify(
          'bad',
          'Could not add this mod',
          error instanceof Error ? error.message : 'Modrinth returned an unexpected response.',
        );
        return false;
      } finally {
        setBusy(null);
      }
    },
    [addMod, busy, notify, settings.selectedLoader, settings.selectedVersionId],
  );

  return { busy, install };
}
