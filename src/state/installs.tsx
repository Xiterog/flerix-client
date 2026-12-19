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
import { onProgress, type JobProgress } from '../lib/bridge';

interface InstallsContextValue {
  /** Progress for every install job that has started this session, keyed by version id. */
  jobs: Record<string, JobProgress>;
  setJob: (versionId: string, job: JobProgress) => void;
  clearJob: (versionId: string) => void;
}

const InstallsContext = createContext<InstallsContextValue | null>(null);

export function InstallsProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<Record<string, JobProgress>>({});
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  useEffect(() => {
    const off = onProgress((progress) => {
      setJobs((current) => {
        const next = { ...current };
        for (const versionId of Object.keys(current)) {
          if (current[versionId].jobId === progress.jobId) {
            next[versionId] = progress;
            return next;
          }
        }
        // A progress event for a job we are not tracking yet: ignore it.
        return current;
      });
    });
    return off;
  }, []);

  const setJob = useCallback((versionId: string, job: JobProgress) => {
    setJobs((current) => ({ ...current, [versionId]: job }));
  }, []);

  const clearJob = useCallback((versionId: string) => {
    setJobs((current) => {
      const next = { ...current };
      delete next[versionId];
      return next;
    });
  }, []);

  const value = useMemo<InstallsContextValue>(
    () => ({ jobs, setJob, clearJob }),
    [jobs, setJob, clearJob],
  );

  return <InstallsContext.Provider value={value}>{children}</InstallsContext.Provider>;
}

export function useInstalls(): InstallsContextValue {
  const context = useContext(InstallsContext);
  if (!context) throw new Error('useInstalls must be used inside InstallsProvider');
  return context;
}