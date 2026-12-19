import { useSyncExternalStore } from 'react';
import { onProgress, type JobProgress } from '../lib/bridge';
import type { ModrinthHit } from '../lib/api';

/**
 * Module-level store for Modrinth modpack downloads and the selected pack.
 * Keeping it outside the page component means the download indicator and the
 * open pack survive navigating to another page and back.
 */

export interface ActiveModpackJob {
  jobId: string;
  projectId: string;
  projectTitle: string;
  versionNumber: string;
  andPlay: boolean;
  stage: string;
  current: number;
  total: number;
  detail?: string;
  done: boolean;
  error?: string;
}

interface ModpackStoreState {
  active: ActiveModpackJob | null;
  selected: ModrinthHit | null;
}

let state: ModpackStoreState = { active: null, selected: null };
const listeners = new Set<() => void>();
let offProgress: (() => void) | null = null;

function setState(next: ModpackStoreState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return state;
}

export function useModpackStore(): ModpackStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function selectModpack(target: ModrinthHit | null) {
  setState({ ...state, selected: target });
}

export function startModpackJob(
  job: Omit<
    ActiveModpackJob,
    'stage' | 'current' | 'total' | 'detail' | 'done' | 'error'
  >,
) {
  offProgress?.();
  const jobId = job.jobId;
  offProgress = onProgress((update: JobProgress) => {
    if (update.jobId !== jobId) return;
    if (!state.active || state.active.jobId !== jobId) return;
    setState({
      ...state,
      active: {
        ...state.active,
        stage: update.stage || state.active.stage,
        current: update.current,
        total: update.total,
        detail: update.detail,
        done: update.done,
        error: update.error,
      },
    });
  });
  setState({
    ...state,
    active: {
      ...job,
      stage: 'Preparing the modpack download',
      current: 0,
      total: 1,
      done: false,
    },
  });
}

export function finishModpackJob() {
  offProgress?.();
  offProgress = null;
  setState({ ...state, active: null });
}
