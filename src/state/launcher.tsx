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
import { loadFabricLoaders } from '../lib/api';
import {
  isDesktop,
  launchGame,
  onGameExit,
  onGameLog,
  onProgress,
  stopGame,
  type GameLogLine,
  type JobProgress,
} from '../lib/bridge';
import { LOADER_LABEL } from '../core/mods';
import type { LoaderId } from '../core/types';
import { useApp } from './app';
import { useManifest } from '../lib/hooks';
import { uid } from '../lib/format';

interface LauncherContextValue {
  running: boolean;
  startedAt: string | null;
  runningLabel: string | null;
  logs: GameLogLine[];
  progress: JobProgress | null;
  launch: (options?: {
    serverAddress?: string | null;
    versionId?: string;
    loader?: LoaderId;
  }) => Promise<void>;
  stop: () => Promise<void>;
  clearLogs: () => void;
  log: (stream: GameLogLine['stream'], text: string) => void;
}

const LauncherContext = createContext<LauncherContextValue | null>(null);

const MAX_LOG_LINES = 500;

export function LauncherProvider({ children }: { children: ReactNode }) {
  const { settings, activeAccount, activeSkin, recordSession, notify } = useApp();
  const manifest = useManifest();
  const [running, setRunning] = useState(false);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [runningLabel, setRunningLabel] = useState<string | null>(null);
  const [logs, setLogs] = useState<GameLogLine[]>([]);
  const [progress, setProgress] = useState<JobProgress | null>(null);
  const busy = useRef(false);
  const runningVersionRef = useRef<{ versionId: string; label: string } | null>(null);

  const pushLog = useCallback((stream: GameLogLine['stream'], text: string) => {
    setLogs((current) => {
      const next = [...current, { stream, text, at: new Date().toISOString() }];
      return next.length > MAX_LOG_LINES ? next.slice(next.length - MAX_LOG_LINES) : next;
    });
  }, []);

  useEffect(() => {
    const offLog = onGameLog((line) => {
      setLogs((current) => {
        const next = [...current, line];
        return next.length > MAX_LOG_LINES ? next.slice(next.length - MAX_LOG_LINES) : next;
      });
    });
    const offExit = onGameExit((exit) => {
      setRunning(false);
      busy.current = false;
      setStartedAt(null);
      setRunningLabel(null);

      const start = new Date(exit.startedAt).getTime();
      const end = new Date(exit.endedAt).getTime();
      const seconds = Math.max(0, Math.round((end - start) / 1000));

      pushLog(
        'system',
        `Process exited with code ${exit.code ?? 'unknown'} after ${seconds}s.`,
      );

      if (seconds > 4) {
        recordSession({
          id: uid('session'),
          versionId: runningVersionRef.current?.versionId ?? 'unknown',
          label: runningVersionRef.current?.label ?? 'Minecraft',
          startedAt: exit.startedAt,
          endedAt: exit.endedAt,
          seconds,
        });
      }
      notify(
        exit.code === 0 ? 'ok' : 'warn',
        'Minecraft closed',
        seconds > 4
          ? `Session recorded: ${Math.floor(seconds / 60)}m ${seconds % 60}s.`
          : `Exit code ${exit.code ?? 'unknown'}.`,
      );
    });
    const offProgress = onProgress((update) => {
      setProgress(update);
      if (update.done) {
        window.setTimeout(() => setProgress(null), 1200);
      }
    });

    return () => {
      offLog();
      offExit();
      offProgress();
    };
  }, [notify, pushLog, recordSession]);

  const launch = useCallback(
    async (options?: {
      serverAddress?: string | null;
      versionId?: string;
      loader?: LoaderId;
    }) => {
      if (busy.current || running) {
        notify('info', 'Already launching', 'Wait for the current session before starting again.');
        return;
      }
      if (!activeAccount) {
        notify('warn', 'No account selected', 'Add an account on the Accounts page first.');
        return;
      }
      if (!isDesktop) {
        notify(
          'warn',
          'The Windows host is required to launch',
          'This panel is the web build of FLERIX. Launching Minecraft, writing options.txt and installing versions all run in the desktop host.',
        );
        return;
      }

      const versionId = options?.versionId ?? settings.selectedVersionId;
      const loader = options?.loader ?? settings.selectedLoader;
      if (!versionId) {
        notify('warn', 'No version selected', 'Pick a Minecraft version first.');
        return;
      }

      const summary = manifest.data?.versions.find((version) => version.id === versionId);
      if (!summary) {
        notify('bad', 'Version unavailable', 'The version is not in the current index.');
        return;
      }

      busy.current = true;
      const label = `${versionId} · ${LOADER_LABEL[loader]}`;
      pushLog('system', `Preparing ${label} for ${activeAccount.name}.`);

      let loaderVersion: string | null = null;
      if (loader === 'fabric') {
        try {
          const loaders = await loadFabricLoaders(versionId);
          loaderVersion = loaders.find((entry) => entry.stable)?.version ?? loaders[0]?.version ?? null;
          if (loaderVersion) {
            pushLog('system', `Fabric loader ${loaderVersion} selected.`);
          } else {
            pushLog('stderr', `No Fabric loader build published for ${versionId}.`);
          }
        } catch {
          pushLog('stderr', 'Fabric meta could not be reached; using the host resolver.');
        }
      }

      runningVersionRef.current = { versionId, label };
      setRunningLabel(label);
      setRunning(true);
      setStartedAt(new Date().toISOString());
      pushLog('system', `Starting JVM with ${settings.ramMb} MB of heap.`);
      if (settings.autoBoost) {
        pushLog(
          'system',
          'Automatic boost: low-pause garbage collection and a larger young generation are applied to this launch.',
        );
      }

      const result = await launchGame({
        versionId,
        versionUrl: summary.url,
        loader,
        loaderVersion,
        accountName: activeAccount.name,
        accountUuid: activeAccount.uuid,
        accountId: activeAccount.id,
        accountKind: activeAccount.kind,
        skin: activeSkin ? { dataUrl: activeSkin.dataUrl, model: activeSkin.model } : null,
        settings: settings.autoBoost ? { ...settings, jvmPreset: 'pvp' } : settings,
        gameDir:
          settings.gameDirMode === 'custom' && settings.customGameDir
            ? settings.customGameDir
            : null,
        serverAddress: options?.serverAddress ?? null,
      });

      if (!result.ok) {
        busy.current = false;
        setRunning(false);
        setRunningLabel(null);
        setStartedAt(null);
        pushLog('stderr', result.error);
        notify('bad', 'Launch failed', result.error);
        return;
      }

      if (result.detail) pushLog('system', result.detail);
      notify('ok', 'Minecraft is starting', label);
    },
    [activeAccount, activeSkin, manifest.data, notify, pushLog, running, settings],
  );

  const stop = useCallback(async () => {
    if (!isDesktop) {
      notify('info', 'Nothing to stop', 'The web build never starts a game process.');
      return;
    }
    const stopped = await stopGame();
    notify(
      stopped ? 'warn' : 'info',
      stopped ? 'Closing Minecraft' : 'No process running',
      stopped ? 'The game was asked to close cleanly.' : 'FLERIX has no game process to close.',
    );
  }, [notify]);

  const clearLogs = useCallback(() => setLogs([]), []);
  const log = useCallback(
    (stream: GameLogLine['stream'], text: string) => pushLog(stream, text),
    [pushLog],
  );

  const value = useMemo<LauncherContextValue>(
    () => ({
      running,
      startedAt,
      runningLabel,
      logs,
      progress,
      launch,
      stop,
      clearLogs,
      log,
    }),
    [running, startedAt, runningLabel, logs, progress, launch, stop, clearLogs, log],
  );

  return <LauncherContext.Provider value={value}>{children}</LauncherContext.Provider>;
}

export function useLauncher(): LauncherContextValue {
  const context = useContext(LauncherContext);
  if (!context) throw new Error('useLauncher must be used inside LauncherProvider');
  return context;
}
