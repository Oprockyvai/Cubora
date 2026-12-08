import test from 'node:test';
import assert from 'node:assert/strict';
import { GRID_SIZE } from '../../data/constants';
import {
  HARD_CRATES,
  LEVELS_PER_CYCLE,
  getLevelCrates,
  isHardLevel,
} from '../../data/levelConfig';
import {
  CRATE_BASE,
  applyLineClearToCrates,
  crateHp,
  isCollectibleItem,
  isCrate,
  makeCrate,
  placeCrates,
} from './crates';

test('crate encoding never collides with collectible items', () => {
  assert.equal(isCrate(makeCrate(2)), true);
  assert.equal(crateHp(makeCrate(2)), 2);
  assert.equal(isCrate(0), false);
  for (let item = 1; item <= 12; item++) {
    assert.equal(isCrate(item), false);
    assert.equal(isCollectibleItem(item), true);
  }
  assert.equal(isCollectibleItem(makeCrate(1)), false);
  assert.equal(isCollectibleItem(0), false);
  assert.equal(crateHp(5), 0);
  assert.ok(makeCrate(1) >= CRATE_BASE);
});

test('placeCrates fills the cell and ignores out-of-range specs', () => {
  const board = Array(64).fill(-1);
  const items = Array(64).fill(0);
  placeCrates(board, items, [[3, 3, 2], [9, 9, 1], [-1, 0, 1]]);
  assert.ok(board[3 * GRID_SIZE + 3] >= 0);
  assert.equal(items[3 * GRID_SIZE + 3], makeCrate(2));
  assert.equal(items.filter((v) => v !== 0).length, 1);
});

test('line clear: hp1 crate breaks with its line, hp2 survives one hit', () => {
  const items = Array(64).fill(0);
  items[3] = makeCrate(1);
  items[4] = makeCrate(2);
  items[5] = 3; // a collectible item must be untouched
  const cleared = new Set<number>([0, 1, 2, 3, 4, 5, 6, 7]);
  const res = applyLineClearToCrates(cleared, items);
  assert.deepEqual(res.broken, [3]);
  assert.deepEqual(res.survived, [4]);
  assert.equal(cleared.has(3), true);
  assert.equal(cleared.has(4), false, 'surviving crate must not be erased');
  assert.equal(cleared.size, 7);
  assert.equal(items[4], makeCrate(1));
  assert.equal(items[5], 3);
  // second hit breaks it
  const again = applyLineClearToCrates(new Set<number>([4]), items);
  assert.deepEqual(again.broken, [4]);
});

test('lines without crates are unaffected', () => {
  const items = Array(64).fill(0);
  const cleared = new Set<number>([8, 9, 10, 11, 12, 13, 14, 15]);
  const res = applyLineClearToCrates(cleared, items);
  assert.equal(res.survived.length + res.broken.length, 0);
  assert.equal(cleared.size, 8);
});

test('authored crate layouts are valid and only on Hard levels', () => {
  for (const key of Object.keys(HARD_CRATES)) {
    const n = Number(key);
    assert.equal(isHardLevel(n), true, `level ${n} must be Hard`);
    const specs = HARD_CRATES[n];
    assert.ok(specs.length >= 2 && specs.length <= 4, `level ${n} crate count`);
    const idxs = new Set<number>();
    for (const [r, c, hp] of specs) {
      assert.ok(r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE);
      assert.ok(hp === 1 || hp === 2);
      idxs.add(r * GRID_SIZE + c);
    }
    assert.equal(idxs.size, specs.length, `level ${n} has duplicate cells`);
  }
  for (let n = 1; n <= LEVELS_PER_CYCLE; n++) {
    assert.equal(getLevelCrates(n).length > 0, isHardLevel(n), `level ${n}`);
  }
  assert.deepEqual(getLevelCrates(9 + LEVELS_PER_CYCLE), getLevelCrates(9));
});
