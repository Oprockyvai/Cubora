import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ECONOMY,
  achievementReward,
  cosmeticPrice,
  dailyLoginReward,
  isWorldFinale,
  levelWinRewards,
  powerUpRefillPrice,
} from '../data/economy';
import { ACHIEVEMENTS, BLOCK_SKINS, BOARD_EFFECTS, POWER_UP_DEFS, SOUND_PACKS, THEMES } from '../data/constants';
import { createDefaultSaveState, migrateSaveStatePayload } from './storage';
import { canAfford, earn, earnBundle, spend } from './wallet';

test('earn adds to the right balance, logs it and counts lifetime totals', () => {
  const cb = createDefaultSaveState();
  const a = earn(cb, 'gold', 30, 'level:1', undefined, 1000);
  assert.equal(a.gold, 30);
  assert.equal(a.gems, 0);
  assert.equal(a.st.goldEarned, 30);
  assert.deepEqual(a.ledger.at(-1), { t: 1000, c: 'gold', d: 30, s: 'level:1' });
  const b = earn(a, 'gems', 2, 'daily:x');
  assert.equal(b.gems, 2);
  assert.equal(b.st.gemsEarnedTotal, 2);
  assert.equal(cb.gold, 0, 'input state must not be mutated');
});

test('earn ignores zero, negative and non-finite amounts', () => {
  const cb = createDefaultSaveState();
  for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, 0.4]) {
    assert.equal(earn(cb, 'gold', bad, 'x'), cb);
  }
});

test('keyed grants are idempotent: the same key can never pay twice', () => {
  let cb = createDefaultSaveState();
  cb = earn(cb, 'gold', 30, 'level:5', 'lvl:5:first');
  const again = earn(cb, 'gold', 30, 'level:5', 'lvl:5:first');
  assert.equal(again, cb);
  assert.equal(again.gold, 30);
  const bundle = earnBundle(cb, { gold: 100, gems: 3 }, 'daily:2026-12-04', 'daily:2026-12-04');
  assert.equal(earnBundle(bundle, { gold: 100, gems: 3 }, 'daily', 'daily:2026-12-04'), bundle);
  assert.equal(bundle.gold, 130);
  assert.equal(bundle.gems, 3);
});

test('spend checks balance, never goes negative and logs a negative entry', () => {
  let cb = earn(createDefaultSaveState(), 'gold', 150, 'x');
  assert.equal(canAfford(cb, { currency: 'gold', amount: 200 }), false);
  const fail = spend(cb, { currency: 'gold', amount: 200 }, 'life');
  assert.equal(fail.ok, false);
  assert.equal(fail.cb, cb);
  const ok = spend(cb, { currency: 'gold', amount: 100 }, 'revive');
  assert.equal(ok.ok, true);
  assert.equal(ok.cb.gold, 50);
  assert.equal(ok.cb.ledger.at(-1)?.d, -100);
  assert.equal(spend(cb, { currency: 'gems', amount: 1 }, 'skin:frost').ok, false);
  assert.equal(spend(cb, { currency: 'gold', amount: -5 }, 'x').ok, false);
  cb = ok.cb;
  assert.equal(cb.gems, 0);
});

test('ledger and grant keys stay bounded', () => {
  let cb = createDefaultSaveState();
  for (let i = 0; i < 200; i++) cb = earn(cb, 'gold', 1, `level:${i}`, `k${i}`);
  assert.equal(cb.ledger.length, ECONOMY.ledgerMax);
  assert.equal(cb.grantKeys.length, ECONOMY.grantKeysMax);
  assert.equal(cb.gold, 200);
});

test('migration keeps the old balance exactly as Gems, starts Gold at 0, never converts', () => {
  const m = migrateSaveStatePayload({ v: 2, gems: 1234, st: { coinsEarned: 777 } });
  assert.equal(m.v, 3);
  assert.equal(m.gems, 1234);
  assert.equal(m.gold, 0);
  assert.equal(m.st.gemsEarnedTotal, 777);
  assert.equal(m.st.goldEarned, 0);
  assert.equal(m.ledger.length, 1);
  assert.deepEqual([m.ledger[0].c, m.ledger[0].d], ['gems', 1234]);
  // idempotent: migrating an already-migrated save changes nothing
  const again = migrateSaveStatePayload(JSON.parse(JSON.stringify(m)));
  assert.equal(again.gems, 1234);
  assert.equal(again.gold, 0);
  assert.equal(again.ledger.length, 1);
  // empty legacy balance adds no ledger noise
  assert.equal(migrateSaveStatePayload({ v: 2, gems: 0 }).ledger.length, 0);
});

test('migration repairs corrupt wallet fields', () => {
  const m = migrateSaveStatePayload({ v: 3, gems: 5, gold: -40, ledger: [null, { t: 1 }, { t: 1, c: 'gold', d: 5, s: 'x' }], grantKeys: [1, 'a'] });
  assert.equal(m.gold, 0);
  assert.equal(m.ledger.length, 1);
  assert.deepEqual(m.grantKeys, ['a']);
});

test('level rewards: first clear pays, star upgrades pay a little, replays pay nothing', () => {
  assert.deepEqual(levelWinRewards({ levelNum: 3, stars: 3, prevStars: 0 }), { gold: 35, gems: 0 });
  assert.deepEqual(levelWinRewards({ levelNum: 3, stars: 1, prevStars: 0 }), { gold: 25, gems: 0 });
  assert.deepEqual(levelWinRewards({ levelNum: 3, stars: 3, prevStars: 1 }), { gold: 20, gems: 0 });
  assert.deepEqual(levelWinRewards({ levelNum: 3, stars: 2, prevStars: 3 }), { gold: 0, gems: 0 });
  assert.deepEqual(levelWinRewards({ levelNum: 3, stars: 3, prevStars: 3 }), { gold: 0, gems: 0 });
  // Hard levels add a Gold bonus; world finales (17, 38, 60, 83) add Gems on first clear only
  assert.equal(levelWinRewards({ levelNum: 9, stars: 3, prevStars: 0 }).gold, 65);
  assert.deepEqual(levelWinRewards({ levelNum: 17, stars: 3, prevStars: 0 }), { gold: 65, gems: 5 });
  assert.equal(levelWinRewards({ levelNum: 17, stars: 3, prevStars: 2 }).gems, 0);
  assert.equal(isWorldFinale(83), true);
  assert.equal(isWorldFinale(83 + 17), true);
  assert.equal(isWorldFinale(16), false);
});

test('Gems stay rare: only finales, a few achievements, day-7 login and ads', () => {
  let gemsPerLevelCycle = 0;
  for (let n = 1; n <= 83; n++) {
    const g = levelWinRewards({ levelNum: n, stars: 3, prevStars: 0 }).gems;
    if (g > 0) assert.equal(isWorldFinale(n), true, `level ${n} must not pay gems`);
    gemsPerLevelCycle += g;
  }
  assert.equal(gemsPerLevelCycle, 20);
  const achGems = ACHIEVEMENTS.reduce((s, a) => s + achievementReward(a.rewardGems).gems, 0);
  assert.ok(achGems <= 10, `achievements drop ${achGems} gems`);
  const login = Array.from({ length: 7 }, (_, i) => dailyLoginReward(i));
  assert.equal(login.filter((b) => b.gems > 0).length, 1);
  assert.equal(login.reduce((s, b) => s + b.gems, 0), 3);
  assert.ok(ECONOMY.ads.gemsPerAd * ECONOMY.ads.gemAdsPerDay <= 3);
});

test('prices: premium cosmetics cost Gems at the legacy number, the rest cost Gold', () => {
  assert.equal(cosmeticPrice('theme', 'aurora', 0), null);
  assert.deepEqual(cosmeticPrice('theme', 'sunset', 40), { currency: 'gold', amount: 400 });
  assert.deepEqual(cosmeticPrice('theme', 'sakura', 140), { currency: 'gems', amount: 140 });
  assert.deepEqual(cosmeticPrice('skin', 'frost', 95), { currency: 'gems', amount: 95 });
  assert.deepEqual(powerUpRefillPrice('hammer'), { currency: 'gold', amount: 120 });
  for (const key of ECONOMY.premiumCosmetics) {
    const [kind, id] = key.split(':');
    const exists =
      (kind === 'theme' && THEMES.some((t) => t.id === id)) ||
      (kind === 'skin' && BLOCK_SKINS.some((t) => t.id === id)) ||
      (kind === 'effect' && BOARD_EFFECTS.some((t) => t.id === id)) ||
      (kind === 'sound' && SOUND_PACKS.some((t) => t.id === id));
    assert.ok(exists, `${key} is not in the catalogue`);
  }
  for (const id of Object.keys(POWER_UP_DEFS) as (keyof typeof POWER_UP_DEFS)[]) {
    assert.ok(powerUpRefillPrice(id).amount > 0);
  }
});
