import { GRID_SIZE } from '../data/constants';

export interface LineClearScan {
  /** Every cell belonging to a full row or column (intersections counted once). */
  clearedSet: Set<number>;
  /** Number of full rows plus full columns. */
  lines: number;
}

/** Finds full rows/columns. A cell is "filled" when `board[i] >= 0` (ice and empty are `< 0`). */
export function findClearedCells(board: readonly number[]): LineClearScan {
  const clearedSet = new Set<number>();
  let lines = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    let full = true;
    for (let c = 0; c < GRID_SIZE; c++) {
      if (board[r * GRID_SIZE + c] < 0) {
        full = false;
        break;
      }
    }
    if (full) {
      lines++;
      for (let c = 0; c < GRID_SIZE; c++) clearedSet.add(r * GRID_SIZE + c);
    }
  }
  for (let c = 0; c < GRID_SIZE; c++) {
    let full = true;
    for (let r = 0; r < GRID_SIZE; r++) {
      if (board[r * GRID_SIZE + c] < 0) {
        full = false;
        break;
      }
    }
    if (full) {
      lines++;
      for (let r = 0; r < GRID_SIZE; r++) clearedSet.add(r * GRID_SIZE + c);
    }
  }
  return { clearedSet, lines };
}
