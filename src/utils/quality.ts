import { useSyncExternalStore } from 'react';

/**
 * Adaptive graphics quality.
 *
 * Three tiers drive the costly decorative work: particle counts and caps, canvas resolution,
 * ambient dots, the home dust overlay and (through `html[data-quality]`) infinite CSS animations.
 * Gameplay rules never depend on the tier.
 *
 * `auto` starts from a device guess and only ever steps DOWN when measured frames are slow
 * (it never steps back up, so quality cannot flap mid-game). A manual choice always wins.
 */
export type QualityTier = 'high' | 'balanced' | 'low';
export type QualityPref = 'auto' | QualityTier;

export interface QualityProfile {
  /** Multiplier on how many particles each effect spawns. */
  fxScale: number;
  /** Hard cap on live particles. */
  maxParticles: number;
  /** Canvas device-pixel-ratio cap. */
  dprCap: number;
  /** Floating ambient dots behind the board. */
  ambientDots: number;
  /** Ambient layer redraws every Nth frame. */
  ambientEvery: number;
  /** Home screen dust particles (0 = off). */
  dustCount: number;
}

export const QUALITY_PROFILES: Readonly<Record<QualityTier, QualityProfile>> = {
  high: { fxScale: 1, maxParticles: 380, dprCap: 1.5, ambientDots: 24, ambientEvery: 2, dustCount: 38 },
  balanced: { fxScale: 0.6, maxParticles: 220, dprCap: 1.25, ambientDots: 12, ambientEvery: 3, dustCount: 18 },
  low: { fxScale: 0.3, maxParticles: 110, dprCap: 1, ambientDots: 0, ambientEvery: 4, dustCount: 0 },
};

const ORDER: readonly QualityTier[] = ['high', 'balanced', 'low'];
const PREF_KEY = 'cb_quality';
const PERF_KEY = 'cb_perf';

export interface DeviceHints {
  cores?: number;
  memoryGb?: number;
  reducedMotion?: boolean;
}

/** Starting tier for `auto`, from cheap device hints (no measuring). */
export function initialTier(h: DeviceHints): QualityTier {
  if (h.reducedMotion) return 'low';
  if ((h.memoryGb !== undefined && h.memoryGb <= 2) || (h.cores !== undefined && h.cores <= 4)) {
    return 'balanced';
  }
  return 'high';
}

export interface FrameSummary {
  count: number;
  avgMs: number;
  medianMs: number;
  p95Ms: number;
  fps: number;
}

export function summarizeFrames(deltasMs: readonly number[]): FrameSummary {
  const d = deltasMs.filter((x) => Number.isFinite(x) && x > 0);
  if (d.length === 0) return { count: 0, avgMs: 0, medianMs: 0, p95Ms: 0, fps: 0 };
  const sorted = [...d].sort((a, b) => a - b);
  const avg = d.reduce((s, x) => s + x, 0) / d.length;
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return { count: d.length, avgMs: avg, medianMs: at(0.5), p95Ms: at(0.95), fps: 1000 / avg };
}

/** Frame windows slower than this trigger a one-step downgrade in `auto`. */
export const SLOW_MEDIAN_MS = 28;
export const SLOW_P95_MS = 45;
export const MIN_WINDOW_FRAMES = 60;

export function nextTier(current: QualityTier, s: FrameSummary): QualityTier {
  if (s.count < MIN_WINDOW_FRAMES) return current;
  if (s.medianMs <= SLOW_MEDIAN_MS && s.p95Ms <= SLOW_P95_MS) return current;
  const i = ORDER.indexOf(current);
  return ORDER[Math.min(ORDER.length - 1, i + 1)];
}

// ---- tiny store (safe to import in Node tests: all browser access is guarded) ----

const hasDom = typeof document !== 'undefined';
const hasStorage = typeof localStorage !== 'undefined';
const listeners = new Set<() => void>();

function readPref(): QualityPref {
  try {
    const v = hasStorage ? localStorage.getItem(PREF_KEY) : null;
    return v === 'high' || v === 'balanced' || v === 'low' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

function deviceHints(): DeviceHints {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { deviceMemory?: number };
  let reducedMotion = false;
  try {
    reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    reducedMotion = false;
  }
  return { cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory, reducedMotion };
}

let pref: QualityPref = readPref();
let tier: QualityTier = pref === 'auto' ? initialTier(deviceHints()) : pref;
let live: FrameSummary | null = null;
let stableWindows = 0;
let sampling = pref === 'auto';
let snapshot = `${pref}:${tier}`;

function apply() {
  if (hasDom) document.documentElement.setAttribute('data-quality', tier);
  snapshot = `${pref}:${tier}`;
  listeners.forEach((l) => l());
}
apply();

export function getQualityTier(): QualityTier {
  return tier;
}
export function getQualityPref(): QualityPref {
  return pref;
}
export function getQualityProfile(): QualityProfile {
  return QUALITY_PROFILES[tier];
}
export function getLiveStats(): FrameSummary | null {
  return live;
}
/** True while auto mode is still measuring frames (the canvas loop feeds `reportFrameWindow`). */
export function isSampling(): boolean {
  return sampling && pref === 'auto';
}
export function isPerfMeterEnabled(): boolean {
  try {
    return hasStorage && localStorage.getItem(PERF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setQualityPref(next: QualityPref): void {
  pref = next;
  tier = next === 'auto' ? initialTier(deviceHints()) : next;
  stableWindows = 0;
  sampling = next === 'auto';
  try {
    if (hasStorage) {
      if (next === 'auto') localStorage.removeItem(PREF_KEY);
      else localStorage.setItem(PREF_KEY, next);
    }
  } catch {
    /* storage unavailable: keep the in-memory choice */
  }
  apply();
}

/** Feed one measured window of frame deltas (ms). Returns the tier now in effect. */
export function reportFrameWindow(deltasMs: readonly number[]): QualityTier {
  const s = summarizeFrames(deltasMs);
  live = s;
  if (pref !== 'auto') return tier;
  const next = nextTier(tier, s);
  if (next !== tier) {
    tier = next;
    stableWindows = 0;
    if (tier === 'low') sampling = false;
    apply();
  } else {
    stableWindows++;
    // Four clean windows in a row: stop measuring so the sampler costs nothing afterwards.
    if (stableWindows >= 4) sampling = false;
    listeners.forEach((l) => l());
  }
  return tier;
}

export function subscribeQuality(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** React hook: current preference and tier. */
export function useQuality(): { pref: QualityPref; tier: QualityTier } {
  useSyncExternalStore(subscribeQuality, () => snapshot, () => snapshot);
  return { pref, tier };
}
