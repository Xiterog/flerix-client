/**
 * JVM argument planning. Everything here is real: fixed heap bounds, a real
 * garbage collector selection, and documented GC tuning flags (the well known
 * Aikar set) with a low-latency variant tuned for PvP smoothness.
 */

export type JvmPreset = 'aikar' | 'pvp' | 'custom';

export interface JvmPlan {
  flags: string[];
  xmsMb: number;
  xmxMb: number;
  preset: JvmPreset;
  notes: string[];
  stringified: string;
}

/** Aikar's G1 flags — the de-facto standard for Minecraft servers and clients. */
const AIKAR_FLAGS = [
  '-XX:+UseG1GC',
  '-XX:+ParallelRefProcEnabled',
  '-XX:MaxGCPauseMillis=200',
  '-XX:+UnlockExperimentalVMOptions',
  '-XX:+DisableExplicitGC',
  '-XX:+AlwaysPreTouch',
  '-XX:G1NewSizePercent=30',
  '-XX:G1MaxNewSizePercent=40',
  '-XX:G1HeapRegionSize=8M',
  '-XX:G1ReservePercent=20',
  '-XX:G1HeapWastePercent=5',
  '-XX:G1MixedGCCountTarget=4',
  '-XX:InitiatingHeapOccupancyPercent=15',
  '-XX:G1MixedGCLiveThresholdPercent=90',
  '-XX:G1RSetUpdatingPauseTimePercent=5',
  '-XX:SurvivorRatio=32',
  '-XX:+PerfDisableSharedMem',
  '-XX:MaxTenuringThreshold=1',
];

/** Shorter pause budget with a larger young generation; favours frame pacing. */
const PVP_FLAGS = [
  '-XX:+UseG1GC',
  '-XX:+ParallelRefProcEnabled',
  '-XX:MaxGCPauseMillis=30',
  '-XX:+UnlockExperimentalVMOptions',
  '-XX:+DisableExplicitGC',
  '-XX:+AlwaysPreTouch',
  '-XX:G1NewSizePercent=40',
  '-XX:G1MaxNewSizePercent=50',
  '-XX:G1HeapRegionSize=8M',
  '-XX:G1ReservePercent=20',
  '-XX:G1HeapWastePercent=5',
  '-XX:G1MixedGCCountTarget=4',
  '-XX:InitiatingHeapOccupancyPercent=20',
  '-XX:G1MixedGCLiveThresholdPercent=90',
  '-XX:G1RSetUpdatingPauseTimePercent=5',
  '-XX:SurvivorRatio=32',
  '-XX:+PerfDisableSharedMem',
  '-XX:MaxTenuringThreshold=1',
  '-XX:-UseAdaptiveSizePolicy',
];

const BASE_FLAGS = [
  '-Dfile.encoding=UTF-8',
  '-Djava.awt.headless=true',
  '-Djdk.nio.maxCachedBufferSize=262144',
];

export function parseCustomFlags(raw: string): string[] {
  return raw
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Ensures a heap bound is a sane multiple of 256 MB and at least 512 MB. */
export function normalizeRam(ramMb: number): number {
  return Math.max(512, Math.round(ramMb / 256) * 256);
}

export function buildJvmPlan(options: {
  ramMb: number;
  preset: JvmPreset;
  customFlags: string;
}): JvmPlan {
  const xmxMb = normalizeRam(options.ramMb);
  // Initial heap at half of max keeps the young generation warm without
  // reserving the whole heap at JVM start.
  const xmsMb = Math.max(512, Math.round(xmxMb / 2 / 256) * 256);

  const gcFlags =
    options.preset === 'aikar'
      ? AIKAR_FLAGS
      : options.preset === 'pvp'
        ? PVP_FLAGS
        : parseCustomFlags(options.customFlags);

  const flags = [`-Xms${xmsMb}M`, `-Xmx${xmxMb}M`, ...gcFlags, ...BASE_FLAGS];

  const notes =
    options.preset === 'custom'
      ? ['Custom flags are passed through exactly as typed.']
      : options.preset === 'aikar'
        ? [
            'Aikar G1 set: larger young generation, short mixed-GC work per cycle.',
            'Recommended default for any modern Minecraft version.',
          ]
        : [
            '30 ms pause target with a bigger young generation for steadier frames.',
            'Best when the heap is 4 GB or more.',
          ];

  return {
    flags,
    xmsMb,
    xmxMb,
    preset: options.preset,
    notes,
    stringified: flags.join(' '),
  };
}

export function describeHeap(ramMb: number): string {
  const gb = normalizeRam(ramMb) / 1024;
  return `${gb.toFixed(gb % 1 === 0 ? 0 : 1)} GB`;
}
