import { GRID_SIZE } from '../../data/constants';
import type { FrozenSpec } from '../../data/levelConfig';

/**
 * Frozen (ice) cells (Hard levels). An ice cell is an EMPTY cell that cannot be filled.
 *
 * Encoding: `board[i] === FROZEN_CELL (-2)`. It is still `< 0`, so every existing "is this
 * cell empty / does this line complete" check keeps working (a line through ice can never be
 * full). Only the placement check (`fitsOnBoard`) uses `isPlaceableCell` to refuse ice.
 *
 * Rule: when a line clears, any ice cell orthogonally next to a cleared cell melts back to a
 * normal empty cell. Power-ups never touch ice (they only clear occupied cells).
 * Authoring guarantee (see tests): ice cells are spaced so the rows/columns next to each one
 * contain no other ice, so a melt is always reachable.
 */
export const FROZEN_CELL = -2;

export function isFrozenCell(v: number): boolean {
  return v === FROZEN_CELL;
}

/** An empty cell a piece may be placed on (empty and not frozen). */
export function isPlaceableCell(v: number): boolean {
  return v < 0 && v !== FROZEN_CELL;
}

/** Puts ice onto a fresh board (mutates the arrays passed in). Out-of-range specs are ignored. */
export function placeFrozen(
  board: number[],
  items: number[],
  specs: readonly FrozenSpec[]
): void {
  for (const [r, c] of specs) {
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) continue;
    const idx = r * GRID_SIZE + c;
    board[idx] = FROZEN_CELL;
    items[idx] = 0;
  }
}

/** Melts ice next to cleared cells. Mutates `board`; returns the melted cell indices. */
export function thawFrozenCells(board: number[], clearedSet: ReadonlySet<number>): number[] {
  const thawed: number[] = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== FROZEN_CELL) continue;
    const r = Math.floor(i / GRID_SIZE);
    const c = i % GRID_SIZE;
    const touches =
      (r > 0 && clearedSet.has(i - GRID_SIZE)) ||
      (r < GRID_SIZE - 1 && clearedSet.has(i + GRID_SIZE)) ||
      (c > 0 && clearedSet.has(i - 1)) ||
      (c < GRID_SIZE - 1 && clearedSet.has(i + 1));
    if (touches) thawed.push(i);
  }
  thawed.forEach((i) => {
    board[i] = -1;
  });
  return thawed;
}
