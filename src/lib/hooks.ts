import { useCallback, useEffect, useState } from 'react';
import { loadManifest, loadNews, type NewsItem } from './api';
import { systemInfo, type SystemInfo } from './bridge';
import { ApiError } from './api';
import type { VersionManifest } from '../core/types';

export interface Resource<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

export function useResource<T>(loader: () => Promise<T>, deps: unknown[]): Resource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    loader().then(
      (value) => {
        if (cancelled) return;
        setData(value);
        setLoading(false);
      },
      (reason: unknown) => {
        if (cancelled) return;
        setError(
          reason instanceof ApiError || reason instanceof Error
            ? reason.message
            : 'Something went wrong while loading.',
        );
        setLoading(false);
      },
    );

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  return { data, error, loading, reload };
}

export function useManifest(): Resource<VersionManifest> {
  return useResource<VersionManifest>(loadManifest, []);
}

export function useNews(): Resource<NewsItem[]> {
  return useResource<NewsItem[]>(loadNews, []);
}

export function useSystem(): Resource<SystemInfo> {
  return useResource<SystemInfo>(systemInfo, []);
}

export function useDebounced<T>(value: T, delayMs = 380): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** Re-renders on a timer so relative timestamps stay fresh. */
export function useTick(intervalMs = 60_000): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return tick;
}
