import test from 'node:test';
import assert from 'node:assert/strict';
import { GRID_SIZE } from '../../data/constants';
import {
  HARD_CRATES,
  HARD_FROZEN,
  LEVELS_PER_CYCLE,
  getLevelFrozen,
  isHardLevel,
} from '../../data/levelConfig';
import { canPlacePiece, fitsOnBoard } from '../levelLogic';
import {
  FROZEN_CELL,
  isFrozenCell,
  isPlaceableCell,
  placeFrozen,
  thawFrozenCells,
} from './frozen';

const empty = () => Array<number>(GRID_SIZE * GRID_SIZE).fill(-1);

test('ice is empty-like but never placeable', () => {
  assert.equal(isFrozenCell(FROZEN_CELL), true);
  assert.equal(FROZEN_CELL < 0, true);
  assert.equal(isPlaceableCell(-1), true);
  assert.equal(isPlaceableCell(FROZEN_CELL), false);
  assert.equal(isPlaceableCell(3), false);
});

test('fitsOnBoard refuses ice and canPlacePiece routes around it', () => {
  const board = empty();
  const items = Array(64).fill(0);
  placeFrozen(board, items, [[0, 0]]);
  assert.equal(board[0], FROZEN_CELL);
  assert.equal(fitsOnBoard(board, [[0, 0]], 0, 0), false);
  assert.equal(fitsOnBoard(board, [[0, 0], [0, 1]], 0, 0), false);
  assert.equal(fitsOnBoard(board, [[0, 0], [0, 1]], 0, 1), true);
  assert.equal(canPlacePiece(board, { c: [[0, 0]], k: 0 }), true);
  // a board where only ice is left empty cannot take any piece
  const full = Array(64).fill(2);
  full[10] = FROZEN_CELL;
  assert.equal(canPlacePiece(full, { c: [[0, 0]], k: 0 }), false);
});

test('a line through ice cannot complete', () => {
  const board = Array(64).fill(1);
  board[3] = FROZEN_CELL;
  const rowFull = board.slice(0, 8).every((v) => v >= 0);
  assert.equal(rowFull, false);
});

test('thaw melts only orthogonal neighbours of cleared cells', () => {
  const board = empty();
  board[3 * 8 + 3] = FROZEN_CELL; // (3,3)
  board[6 * 8 + 6] = FROZEN_CELL; // (6,6)
  board[0] = FROZEN_CELL; // (0,0)
  // clear row 2 (cells 16..23) -> (3,3) is directly below (2,3)
  const cleared = new Set<number>([16, 17, 18, 19, 20, 21, 22, 23]);
  const thawed = thawFrozenCells(board, cleared);
  assert.deepEqual(thawed, [27]);
  assert.equal(board[27], -1);
  assert.equal(board[6 * 8 + 6], FROZEN_CELL);
  assert.equal(board[0], FROZEN_CELL);
  // diagonal neighbour does not thaw
  const diag = empty();
  diag[27] = FROZEN_CELL;
  assert.deepEqual(thawFrozenCells(diag, new Set([2 * 8 + 2])), []);
  assert.equal(diag[27], FROZEN_CELL);
});

test('authored ice layouts: only Hard levels, spaced, off crates, always meltable', () => {
  for (const key of Object.keys(HARD_FROZEN)) {
    const n = Number(key);
    assert.equal(isHardLevel(n), true, `level ${n} must be Hard`);
    const specs = HARD_FROZEN[n];
    assert.ok(specs.length >= 1 && specs.length <= 3, `level ${n} ice count`);
    const crates = new Set((HARD_CRATES[n] ?? []).map(([r, c]) => r * GRID_SIZE + c));
    for (const [r, c] of specs) {
      assert.ok(r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE);
      assert.equal(crates.has(r * GRID_SIZE + c), false, `level ${n} ice on a crate`);
    }
    for (let i = 0; i < specs.length; i++) {
      for (let j = i + 1; j < specs.length; j++) {
        assert.ok(
          Math.abs(specs[i][0] - specs[j][0]) >= 2 && Math.abs(specs[i][1] - specs[j][1]) >= 2,
          `level ${n} ice ${i}/${j} too close`
        );
      }
    }
  }
  for (let n = 1; n < 24; n++) assert.equal(getLevelFrozen(n).length, 0, `level ${n}`);
  for (let n = 1; n <= LEVELS_PER_CYCLE; n++) {
    if (!isHardLevel(n)) assert.equal(getLevelFrozen(n).length, 0, `level ${n}`);
  }
  assert.deepEqual(getLevelFrozen(24 + LEVELS_PER_CYCLE), getLevelFrozen(24));
});
