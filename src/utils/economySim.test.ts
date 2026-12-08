import test from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES, achievementTotals, catalogueTotals, simulateIncome } from './economySim';

const casual = PROFILES[0];
const regular = PROFILES[1];

test('first Gold purchase is reachable within two days of casual play', () => {
  const t = simulateIncome(casual, 30);
  assert.ok(t[1].gold >= 400, `day 2 gold ${t[1].gold}`);
});

test('the Gold catalogue is not bought out too fast, but is reachable within a month', () => {
  const total = catalogueTotals().goldCost;
  const t = simulateIncome(casual, 30);
  assert.ok(t[9].gold < total, `casual day 10 already has ${t[9].gold} of ${total}`);
  assert.ok(t[29].gold > total, `casual day 30 only has ${t[29].gold} of ${total}`);
});

test('Gems stay rare without ads: a casual player earns under 2 per day', () => {
  const t = simulateIncome(casual, 30);
  assert.ok(t[29].gems / 30 < 2, `${t[29].gems} gems in 30 days`);
  const ads = simulateIncome({ ...casual, gemAdsPerDay: 99 }, 30);
  assert.ok(ads[29].gems - t[29].gems <= 30 * 3, 'ad gems are capped at 3 per day');
});

test('premium cosmetics take weeks of Gems, not days', () => {
  const premium = catalogueTotals().gemCost;
  const t = simulateIncome(regular, 30);
  assert.ok(t[6].gems < premium / 4, `regular day 7 gems ${t[6].gems}`);
});

test('fixed achievements drop only a handful of Gems in total', () => {
  assert.ok(achievementTotals().gems <= 10);
});
