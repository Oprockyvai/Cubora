import { GRID_SIZE } from '../../data/constants';
import type { CrateSpec } from '../../data/levelConfig';

/**
 * Crate modifier (Hard levels). A crate is an obstacle that sits on a filled board cell.
 *
 * Encoding: crates live in the existing parallel "items" layer (`boardItems`) as
 * `CRATE_BASE + hp`, so undo, resume snapshots and power-ups carry them for free.
 * Collectible items are `1..ITEMS.length`; always test with `isCollectibleItem`, never `> 0`.
 *
 * Rules: a crate counts as a filled cell, so lines through it can complete. Clearing a line
 * through a crate hits it (hp - 1): at hp 0 it breaks and clears with the line; otherwise it
 * survives and stays on the board. Hammer / Boom / Color Blast destroy a crate outright.
 */
export const CRATE_BASE = 100;
export const MAX_CRATE_HP = 9;

export function isCrate(v: number): boolean {
  return v >= CRATE_BASE && v <= CRATE_BASE + MAX_CRATE_HP;
}

export function crateHp(v: number): number {
  return isCrate(v) ? v - CRATE_BASE : 0;
}

export function makeCrate(hp: number): number {
  return CRATE_BASE + Math.max(0, Math.min(MAX_CRATE_HP, Math.floor(hp)));
}

export function isCollectibleItem(v: number): boolean {
  return v > 0 && v < CRATE_BASE;
}

/** Puts crates onto a fresh board (mutates the arrays passed in). Out-of-range specs are ignored. */
export function placeCrates(
  board: number[],
  items: number[],
  specs: readonly CrateSpec[]
): void {
  for (const [r, c, hp] of specs) {
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) continue;
    const idx = r * GRID_SIZE + c;
    board[idx] = idx % 6; // filled cell; the overlay hides the colour
    items[idx] = makeCrate(hp);
  }
}

export interface CrateClearResult {
  /** Crates that took a hit and stay on the board (removed from `clearedSet`). */
  survived: number[];
  /** Crates that broke this move (stay in `clearedSet`, cleared with their line). */
  broken: number[];
}

/**
 * Applies one line clear to crates. Mutates `clearedSet` (survivors are removed so they are
 * not erased) and `items` (hp decremented). Call before collecting items for goals.
 */
export function applyLineClearToCrates(
  clearedSet: Set<number>,
  items: number[]
): CrateClearResult {
  const survived: number[] = [];
  const broken: number[] = [];
  clearedSet.forEach((idx) => {
    const v = items[idx];
    if (!isCrate(v)) return;
    const hp = crateHp(v) - 1;
    if (hp > 0) {
      items[idx] = makeCrate(hp);
      survived.push(idx);
    } else {
      items[idx] = makeCrate(0);
      broken.push(idx);
    }
  });
  survived.forEach((idx) => clearedSet.delete(idx));
  return { survived, broken };
}
