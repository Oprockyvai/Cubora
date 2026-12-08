import type { LevelDifficulty, ThemedMapId } from '../types/game';

/**
 * Authored difficulty config — the single source of truth for which levels are Hard.
 *
 * Rules: every world has 2 or 3 Hard levels (the short Crystal Valley has 2), never adjacent
 * (at least 6 levels apart), world finales are Hard, everything else stays easy.
 * Numbers are base level numbers (1..83). Past level 83 the world cycle repeats
 * (see `levelLogic.worldCount`), so Hard levels repeat at the same offsets in each cycle.
 */
export const HARD_LEVELS_BY_WORLD: Readonly<Record<ThemedMapId, readonly number[]>> = {
  'crystal-valley': [9, 17],
  'cloud-city': [24, 30, 38],
  volcano: [46, 53, 60],
  abyss: [69, 76, 83],
};

/** [row, col, hp] — hp 1 = wooden, hp 2 = steel-banded (two hits). */
export type CrateSpec = readonly [number, number, 1 | 2];

/**
 * Authored crate layouts for Hard levels, keyed by base level number (1..83).
 * Never a full row/column of crates; 2-4 crates per level; normal levels have none.
 */
export const HARD_CRATES: Readonly<Record<number, readonly CrateSpec[]>> = {
  9: [[3, 3, 1], [4, 4, 1]],
  17: [[2, 2, 1], [5, 5, 1], [3, 4, 2]],
  24: [[1, 1, 1], [1, 6, 1], [6, 3, 1]],
  30: [[2, 3, 2], [5, 4, 2], [3, 6, 1]],
  38: [[1, 2, 1], [6, 5, 1], [3, 0, 2], [4, 7, 2]],
  46: [[2, 2, 2], [5, 5, 2], [2, 5, 1], [5, 2, 1]],
  53: [[1, 3, 2], [3, 6, 2], [6, 4, 1], [4, 1, 1]],
  60: [[2, 1, 2], [2, 6, 2], [5, 1, 1], [5, 6, 1]],
  69: [[1, 1, 2], [1, 6, 2], [6, 1, 1], [6, 6, 1]],
  76: [[3, 2, 2], [3, 5, 2], [0, 4, 1], [7, 3, 1]],
  83: [[2, 3, 2], [2, 4, 2], [5, 3, 2], [5, 4, 2]],
};

/** [row, col] of an ice cell. */
export type FrozenSpec = readonly [number, number];

/**
 * Authored ice layouts (base level number -> cells). Introduced from level 24 (Cloud City).
 * Spacing rule: every pair differs by at least 2 in BOTH row and column, so the rows/columns
 * beside each ice cell are free of ice and one clear there can always melt it.
 */
export const HARD_FROZEN: Readonly<Record<number, readonly FrozenSpec[]>> = {
  24: [[4, 4]],
  30: [[4, 1]],
  38: [[2, 5], [5, 2]],
  46: [[3, 3], [6, 6]],
  53: [[2, 2], [5, 5]],
  60: [[1, 3], [4, 6], [7, 0]],
  69: [[0, 2], [3, 5], [6, 0]],
  76: [[1, 1], [4, 4], [6, 6]],
  83: [[1, 1], [4, 6], [6, 3]],
};

/** Levels in one full pass of the four worlds (17 + 21 + 22 + 23). */
export const LEVELS_PER_CYCLE = 83;

/** Hard levels get 15% fewer moves; score goals need 10% more points per move. */
export const HARD_MOVES_FACTOR = 0.85;
export const HARD_SCORE_FACTOR = 1.1;

/** Colour goals: share of pieces forced to the goal colour, and target blocks per move. */
export const COLOR_GOAL_BIAS = 0.5;
export const COLOR_TARGET_PER_MOVE = { normal: 1.15, hard: 1.45 } as const;

const HARD_SET: ReadonlySet<number> = new Set(Object.values(HARD_LEVELS_BY_WORLD).flat());

export function baseLevelOf(n: number): number {
  return ((Math.max(1, Math.floor(n)) - 1) % LEVELS_PER_CYCLE) + 1;
}

export function isHardLevel(n: number): boolean {
  return Number.isFinite(n) && n >= 1 && HARD_SET.has(baseLevelOf(n));
}

export function getLevelCrates(n: number): readonly CrateSpec[] {
  return isHardLevel(n) ? HARD_CRATES[baseLevelOf(n)] ?? [] : [];
}

export function getLevelFrozen(n: number): readonly FrozenSpec[] {
  return isHardLevel(n) ? HARD_FROZEN[baseLevelOf(n)] ?? [] : [];
}

export function getLevelDifficulty(n: number): LevelDifficulty {
  return isHardLevel(n) ? 'hard' : 'normal';
}
