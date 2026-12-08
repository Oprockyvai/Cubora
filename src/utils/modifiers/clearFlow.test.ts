import test from 'node:test';
import assert from 'node:assert/strict';
import { findClearedCells } from '../lineClear';
import { applyLineClearToCrates, isCollectibleItem, makeCrate } from './crates';
import { FROZEN_CELL, thawFrozenCells } from './frozen';

// Same order App.tsx uses after a placement: scan -> crate hits -> thaw -> erase survivors-aware.
function resolve(board: number[], items: number[]) {
  const { clearedSet, lines } = findClearedCells(board);
  applyLineClearToCrates(clearedSet, items);
  const thawed = thawFrozenCells(board, clearedSet);
  const collected = [...clearedSet].filter((i) => isCollectibleItem(items[i])).length;
  clearedSet.forEach((i) => {
    board[i] = -1;
    items[i] = 0;
  });
  return { lines, thawed, collected };
}

test('findClearedCells counts rows and columns and de-duplicates intersections', () => {
  const board = Array(64).fill(-1);
  for (let c = 0; c < 8; c++) board[2 * 8 + c] = 1; // row 2
  for (let r = 0; r < 8; r++) board[r * 8 + 5] = 1; // column 5
  const { clearedSet, lines } = findClearedCells(board);
  assert.equal(lines, 2);
  assert.equal(clearedSet.size, 15);
  assert.equal(findClearedCells(Array(64).fill(-1)).lines, 0);
});

test('row with a hp1 crate clears fully and the crate is gone', () => {
  const board = Array(64).fill(-1);
  const items = Array(64).fill(0);
  for (let c = 0; c < 8; c++) board[2 * 8 + c] = 1;
  items[2 * 8 + 3] = makeCrate(1);
  const res = resolve(board, items);
  assert.equal(res.lines, 1);
  assert.equal(board.slice(16, 24).every((v) => v === -1), true);
  assert.equal(items.every((v) => v === 0), true);
  assert.equal(res.collected, 0, 'a crate must never count as a collected item');
});

test('steel crate survives the first line and keeps its cell filled', () => {
  const board = Array(64).fill(-1);
  const items = Array(64).fill(0);
  for (let c = 0; c < 8; c++) board[2 * 8 + c] = 1;
  items[2 * 8 + 3] = makeCrate(2);
  resolve(board, items);
  assert.ok(board[19] >= 0, 'crate cell stays filled');
  assert.equal(items[19], makeCrate(1));
  assert.equal(board.filter((v) => v >= 0).length, 1);
});

test('clearing the row beside ice melts it; ice cell itself blocks its own row', () => {
  const board = Array(64).fill(-1);
  const items = Array(64).fill(0);
  board[3 * 8 + 3] = FROZEN_CELL;
  // row 3 is full except the ice cell: must NOT clear
  for (let c = 0; c < 8; c++) if (c !== 3) board[3 * 8 + c] = 2;
  assert.equal(findClearedCells(board).lines, 0);
  // row 2 full: clears and melts the ice below (3,3)
  for (let c = 0; c < 8; c++) board[2 * 8 + c] = 4;
  const res = resolve(board, items);
  assert.equal(res.lines, 1);
  assert.deepEqual(res.thawed, [27]);
  assert.equal(board[27], -1);
  // row 3 now only needs (3,3)
  assert.equal(board.slice(24, 32).filter((v) => v >= 0).length, 7);
});

test('collectible items on a cleared line are still collected next to crates', () => {
  const board = Array(64).fill(-1);
  const items = Array(64).fill(0);
  for (let c = 0; c < 8; c++) board[5 * 8 + c] = 0;
  items[5 * 8 + 1] = 2;
  items[5 * 8 + 6] = makeCrate(1);
  assert.equal(resolve(board, items).collected, 1);
});
