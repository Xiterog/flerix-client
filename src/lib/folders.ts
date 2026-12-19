import { host, isDesktop, systemInfo } from './bridge';
import type { Settings } from '../core/types';

/** Opens the active game directory in the Windows file manager. */
export async function openGameFolder(
  settings: Settings,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  if (!isDesktop || !host) {
    return {
      ok: false,
      error: 'The Windows host is required to open the game folder. Use the desktop app.',
    };
  }
  try {
    const info = await systemInfo();
    const target =
      settings.gameDirMode === 'custom' && settings.customGameDir.trim()
        ? settings.customGameDir.trim()
        : info.gameDir;
    if (!target) return { ok: false, error: 'The game folder could not be found on this machine.' };
    await host.openPath(target);
    return { ok: true, path: target };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The game folder could not be opened.',
    };
  }
}

/** Opens the launcher's own installation folder. */
export async function openLauncherFolder(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isDesktop || !host) {
    return {
      ok: false,
      error: 'The Windows host is required to open the launcher folder. Use the desktop app.',
    };
  }
  try {
    const info = await systemInfo();
    const target = info.logsDir ? info.logsDir.replace(/[\\/]logs[\\/]?$/, '') : info.gameDir;
    if (!target) return { ok: false, error: 'The launcher folder could not be found.' };
    await host.openPath(target);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The launcher folder could not be opened.',
    };
  }
}
