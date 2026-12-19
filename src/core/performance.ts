import type { LoaderId, PerfProfileId } from './types';

/**
 * Performance profiles. Each profile is a real, coherent bundle of Minecraft
 * video settings plus a heap size and the mods that make the preset possible.
 * No frame-rate numbers are promised anywhere: the effect of a profile depends
 * on the machine and the world.
 */

export interface PerfProfile {
  id: PerfProfileId;
  name: string;
  tagline: string;
  detail: string;
  ramMb: number;
  renderDistance: number;
  simulationDistance: number;
  graphics: 'fast' | 'fancy' | 'fabulous';
  particles: 'minimal' | 'decreased' | 'all';
  entityShadows: boolean;
  smoothLighting: boolean;
  clouds: 'off' | 'fast' | 'fancy';
  entityDistance: number;
  mipmapLevels: number;
  vsync: boolean;
  maxFps: number;
  bobView: boolean;
  dynamicFps: boolean;
  /** Mods from the optimisation set this profile expects to be installed. */
  requiredMods: string[];
  audience: string;
  settings: Array<{ key: string; from: string; to: string }>;
}

export const PERFORMANCE_PROFILES: PerfProfile[] = [
  {
    id: 'potato',
    name: 'Potato',
    tagline: 'Integrated graphics, old laptops',
    detail:
      'The smallest render footprint the client can ship. Everything costly is off, the frame budget is capped, and the heap is deliberately small so the JVM stays out of the way.',
    ramMb: 1536,
    renderDistance: 4,
    simulationDistance: 4,
    graphics: 'fast',
    particles: 'minimal',
    entityShadows: false,
    smoothLighting: false,
    clouds: 'off',
    entityDistance: 0.5,
    mipmapLevels: 0,
    vsync: false,
    maxFps: 60,
    bobView: false,
    dynamicFps: true,
    requiredMods: ['sodium', 'lithium', 'ferrite-core', 'entityculling', 'dynamic-fps'],
    audience: 'Machines where the GPU shares memory with the CPU.',
    settings: [
      { key: 'Render distance', from: '12', to: '4 chunks' },
      { key: 'Simulation distance', from: '12', to: '4 chunks' },
      { key: 'Graphics', from: 'Fancy', to: 'Fast' },
      { key: 'Particles', from: 'All', to: 'Minimal' },
      { key: 'Entity shadows', from: 'On', to: 'Off' },
      { key: 'Clouds', from: 'Fancy', to: 'Off' },
      { key: 'Mipmap levels', from: '4', to: '0' },
      { key: 'Max framerate', from: 'Unlimited', to: '60' },
    ],
  },
  {
    id: 'low',
    name: 'Low',
    tagline: 'Modest dedicated GPUs',
    detail:
      'Keeps the world readable while trimming the expensive passes: shorter render distance, no entity shadows, cheap clouds and a capped frame rate for steadier frame times.',
    ramMb: 2560,
    renderDistance: 6,
    simulationDistance: 6,
    graphics: 'fast',
    particles: 'decreased',
    entityShadows: false,
    smoothLighting: true,
    clouds: 'fast',
    entityDistance: 0.75,
    mipmapLevels: 2,
    vsync: false,
    maxFps: 120,
    bobView: false,
    dynamicFps: true,
    requiredMods: ['sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'entityculling'],
    audience: 'Older cards that still handle 1080p.',
    settings: [
      { key: 'Render distance', from: '12', to: '6 chunks' },
      { key: 'Simulation distance', from: '12', to: '6 chunks' },
      { key: 'Graphics', from: 'Fancy', to: 'Fast' },
      { key: 'Particles', from: 'All', to: 'Decreased' },
      { key: 'Entity shadows', from: 'On', to: 'Off' },
      { key: 'Clouds', from: 'Fancy', to: 'Fast' },
      { key: 'Max framerate', from: 'Unlimited', to: '120' },
    ],
  },
  {
    id: 'balanced',
    name: 'Balanced',
    tagline: 'The default for most players',
    detail:
      'A clean middle ground: full graphics on, sensible distance, entity shadows kept where they matter and the optimisation mods doing the heavy lifting instead of the settings.',
    ramMb: 4096,
    renderDistance: 10,
    simulationDistance: 8,
    graphics: 'fancy',
    particles: 'decreased',
    entityShadows: true,
    smoothLighting: true,
    clouds: 'fancy',
    entityDistance: 1,
    mipmapLevels: 4,
    vsync: false,
    maxFps: 180,
    bobView: true,
    dynamicFps: false,
    requiredMods: ['sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'entityculling', 'modernfix'],
    audience: 'Most desktops from the last six years.',
    settings: [
      { key: 'Render distance', from: '12', to: '10 chunks' },
      { key: 'Simulation distance', from: '12', to: '8 chunks' },
      { key: 'Graphics', from: 'Fast', to: 'Fancy' },
      { key: 'Particles', from: 'All', to: 'Decreased' },
      { key: 'Max framerate', from: 'Unlimited', to: '180' },
    ],
  },
  {
    id: 'high',
    name: 'High',
    tagline: 'Strong GPUs, full effects',
    detail:
      'Everything visual is on, including fancy clouds, smooth lighting and entity shadows. Only the mod-level optimisations stay, so the image stays clean.',
    ramMb: 6144,
    renderDistance: 14,
    simulationDistance: 10,
    graphics: 'fancy',
    particles: 'all',
    entityShadows: true,
    smoothLighting: true,
    clouds: 'fancy',
    entityDistance: 1.25,
    mipmapLevels: 4,
    vsync: false,
    maxFps: 240,
    bobView: true,
    dynamicFps: false,
    requiredMods: ['sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'entityculling', 'modernfix'],
    audience: 'Recent discrete GPUs at 1440p.',
    settings: [
      { key: 'Render distance', from: '12', to: '14 chunks' },
      { key: 'Simulation distance', from: '12', to: '10 chunks' },
      { key: 'Graphics', from: 'Fancy', to: 'Fancy' },
      { key: 'Particles', from: 'Decreased', to: 'All' },
      { key: 'Max framerate', from: '180', to: '240' },
    ],
  },
  {
    id: 'competitive',
    name: 'Competitive',
    tagline: 'Built for PvP clarity',
    detail:
      'Tuned for duels and practice servers: a tight render distance so terrain loads predictably, no view bob, no entity shadows to obscure hitboxes, and a frame cap that keeps pacing stable.',
    ramMb: 4096,
    renderDistance: 8,
    simulationDistance: 6,
    graphics: 'fast',
    particles: 'minimal',
    entityShadows: false,
    smoothLighting: true,
    clouds: 'off',
    entityDistance: 0.75,
    mipmapLevels: 0,
    vsync: false,
    maxFps: 240,
    bobView: false,
    dynamicFps: false,
    requiredMods: ['sodium', 'lithium', 'entityculling', 'immediatelyfast', 'ferrite-core'],
    audience: 'PvP players who care about clean frames, not scenery.',
    settings: [
      { key: 'Render distance', from: '12', to: '8 chunks' },
      { key: 'Simulation distance', from: '12', to: '6 chunks' },
      { key: 'Graphics', from: 'Fancy', to: 'Fast' },
      { key: 'Particles', from: 'All', to: 'Minimal' },
      { key: 'Entity shadows', from: 'On', to: 'Off' },
      { key: 'Clouds', from: 'Fancy', to: 'Off' },
      { key: 'View bobbing', from: 'On', to: 'Off' },
      { key: 'Max framerate', from: 'Unlimited', to: '240' },
    ],
  },
];

export function getProfile(id: PerfProfileId): PerfProfile {
  return PERFORMANCE_PROFILES.find((profile) => profile.id === id) ?? PERFORMANCE_PROFILES[2];
}

/**
 * The optimisation stack. Compatibility is not hardcoded: the client reads the
 * real loader support for each Modrinth project at runtime, so this table only
 * carries identity and purpose.
 */
export interface OptimizationMod {
  slug: string;
  title: string;
  role: string;
  detail: string;
  loaders: Partial<Record<LoaderId, boolean>>;
}

export const OPTIMIZATION_MODS: OptimizationMod[] = [
  {
    slug: 'sodium',
    title: 'Sodium',
    role: 'Render engine',
    detail:
      'Replaces the vanilla chunk renderer with a batched pipeline, removing the biggest source of frame time on most machines.',
    loaders: { fabric: true, neoforge: true },
  },
  {
    slug: 'lithium',
    title: 'Lithium',
    role: 'Game logic',
    detail:
      'Optimises tick-side systems such as entity AI, block updates, pathfinding and collision without changing behaviour.',
    loaders: { fabric: true, neoforge: true },
  },
  {
    slug: 'ferrite-core',
    title: 'FerriteCore',
    role: 'Memory',
    detail:
      'Removes duplicated object state in block states and models, lowering heap usage and allocation pressure.',
    loaders: { fabric: true, forge: true, neoforge: true },
  },
  {
    slug: 'immediatelyfast',
    title: 'ImmediatelyFast',
    role: 'HUD & UI batching',
    detail:
      'Batches immediate-mode rendering used by the HUD, text and maps, which reduces draw calls every frame.',
    loaders: { fabric: true, neoforge: true },
  },
  {
    slug: 'entityculling',
    title: 'Entity Culling',
    role: 'Visibility',
    detail:
      'Skips rendering entities that are hidden behind geometry, using asynchronous visibility checks.',
    loaders: { fabric: true, forge: true, neoforge: true },
  },
  {
    slug: 'modernfix',
    title: 'ModernFix',
    role: 'Startup & memory',
    detail:
      'Cuts launch time and memory use by fixing several heavy loader and model bootstrap paths.',
    loaders: { fabric: true, forge: true, neoforge: true },
  },
  {
    slug: 'dynamic-fps',
    title: 'Dynamic FPS',
    role: 'Idle power',
    detail:
      'Drops the frame rate while the window is unfocused or the game is in a menu, saving power and GPU heat.',
    loaders: { fabric: true, neoforge: true },
  },
];

export function profileForMods(modSlugs: string[]): PerfProfileId {
  const has = new Set(modSlugs);
  if (has.has('dynamic-fps')) return 'potato';
  if (has.has('modernfix') && has.has('immediatelyfast')) return 'balanced';
  return 'balanced';
}
