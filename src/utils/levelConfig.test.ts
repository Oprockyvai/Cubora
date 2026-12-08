import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLOR_GOAL_BIAS,
  HARD_LEVELS_BY_WORLD,
  LEVELS_PER_CYCLE,
  getLevelDifficulty,
  isHardLevel,
} from '../data/levelConfig';
import { THEMED_MAPS } from '../data/maps';
import { capacityOfSections, createRandomPiece, makeLevel } from './levelLogic';

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('every world has exactly 2 or 3 Hard levels inside its own range', () => {
  for (const m of THEMED_MAPS) {
    const hard = HARD_LEVELS_BY_WORLD[m.id];
    assert.ok(hard.length === 2 || hard.length === 3, `${m.id} has ${hard.length}`);
    assert.equal(hard.length, m.id === 'crystal-valley' ? 2 : 3);
    for (const n of hard) assert.ok(n >= m.startLevel && n <= m.endLevel, `${n} outside ${m.id}`);
    assert.ok(hard.includes(m.endLevel), `${m.id} finale should be Hard`);
  }
  assert.equal(capacityOfSections(4), LEVELS_PER_CYCLE);
});

test('Hard levels are never adjacent: at least 6 levels apart, across worlds too', () => {
  const all = Object.values(HARD_LEVELS_BY_WORLD).flat().sort((a, b) => a - b);
  for (let i = 1; i < all.length; i++) assert.ok(all[i] - all[i - 1] >= 6, `${all[i - 1]}->${all[i]}`);
});

test('difficulty metadata matches the config and repeats on every world cycle', () => {
  let hardCount = 0;
  for (let n = 1; n <= LEVELS_PER_CYCLE; n++) {
    const L = makeLevel(n);
    assert.equal(L.difficulty, getLevelDifficulty(n));
    if (L.difficulty === 'hard') hardCount++;
  }
  assert.equal(hardCount, 11);
  assert.equal(isHardLevel(9 + LEVELS_PER_CYCLE), true);
  assert.equal(isHardLevel(10 + LEVELS_PER_CYCLE), false);
  assert.equal(isHardLevel(0), false);
  assert.equal(isHardLevel(Number.NaN), false);
});

test('normal levels keep comfortable moves; Hard levels get fewer moves', () => {
  for (let n = 1; n <= LEVELS_PER_CYCLE; n++) {
    const L = makeLevel(n);
    const base = 18 + Math.floor(n / 2);
    if (L.difficulty === 'normal') assert.equal(L.moves, base, `level ${n}`);
    else assert.ok(L.moves < base && L.moves >= 15, `hard level ${n}`);
    assert.equal(L.maxMoves, L.moves);
  }
});

test('createRandomPiece only biases colour in Level mode on colour goals', () => {
  const lvColor = makeLevel(10);
  const lvItem = makeLevel(3);
  assert.equal(lvColor.type, 'color');
  const countGoal = (lv: ReturnType<typeof makeLevel> | null, mode: 'level' | 'timer') => {
    const rng = seeded(7);
    let hits = 0;
    for (let i = 0; i < 4000; i++) if (createRandomPiece(mode, lv, 0, rng).k === lvColor.col) hits++;
    return hits / 4000;
  };
  const biased = countGoal(lvColor, 'level');
  assert.ok(biased > COLOR_GOAL_BIAS, `biased share ${biased}`);
  assert.ok(Math.abs(countGoal(lvItem, 'level') - 1 / 6) < 0.03);
  assert.ok(Math.abs(countGoal(lvColor, 'timer') - 1 / 6) < 0.03);
});

test('colour-goal levels are winnable: upper-bound success chance stays high', () => {
  const TRIALS = 1500;
  for (let n = 4; n <= LEVELS_PER_CYCLE; n += 6) {
    const L = makeLevel(n);
    assert.equal(L.type, 'color');
    const rng = seeded(1000 + n);
    let pass = 0;
    for (let t = 0; t < TRIALS; t++) {
      let cc = 0;
      for (let m = 0; m < L.moves; m++) {
        const p = createRandomPiece('level', L, 0, rng);
        if (p.k === L.col) cc += p.c.length;
      }
      if (cc >= L.t) pass++;
    }
    const rate = pass / TRIALS;
    const min = L.difficulty === 'hard' ? 0.8 : 0.97;
    assert.ok(rate >= min, `level ${n} (${L.difficulty}) target ${L.t}/${L.moves} moves -> ${rate}`);
  }
});
