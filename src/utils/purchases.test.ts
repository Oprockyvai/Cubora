import test from 'node:test';
import assert from 'node:assert/strict';
import { STORE_PRODUCTS, VIP_BENEFITS, VIP_DAILY_GOLD } from '../data/products';
import { createDefaultSaveState } from './storage';
import { PURCHASE_HISTORY_MAX, applyRefund, applyVerifiedPurchase, claimVipDaily } from './purchases';
import { clawback, earn } from './wallet';

const KEY = 'pab12cd34ef56ab78';

test('a verified currency pack is granted exactly once per purchase key', () => {
  const cb = createDefaultSaveState();
  const a = applyVerifiedPurchase(cb, 'blockclash_gems_medium', KEY, 1000);
  assert.equal(a.applied, true);
  assert.equal(a.cb.gems, 180);
  assert.equal(a.cb.gold, 0);
  assert.deepEqual(a.cb.purchases, [{ key: KEY, productId: 'blockclash_gems_medium', t: 1000, state: 'granted' }]);
  assert.equal(a.cb.ledger.at(-1)?.s, 'purchase:blockclash_gems_medium');
  // the same callback delivered again (redelivery, duplicate stream event, restart)
  const b = applyVerifiedPurchase(a.cb, 'blockclash_gems_medium', KEY, 2000);
  assert.equal(b.applied, false);
  assert.equal(b.applied === false && b.reason, 'duplicate');
  assert.equal(b.cb, a.cb, 'state is returned untouched');
  assert.equal(b.cb.gems, 180);
  // a different purchase of the same product is a new grant
  const c = applyVerifiedPurchase(a.cb, 'blockclash_gems_medium', 'pffffffffffffffff', 3000);
  assert.equal(c.applied, true);
  assert.equal(c.cb.gems, 360);
});

test('duplicate protection survives losing the history row (grant key still blocks)', () => {
  const a = applyVerifiedPurchase(createDefaultSaveState(), 'blockclash_gold_small', KEY, 1);
  assert.equal(a.applied, true);
  const trimmed = { ...a.cb, purchases: [] };
  const b = applyVerifiedPurchase(trimmed, 'blockclash_gold_small', KEY, 2);
  assert.equal(b.applied, false);
  assert.equal(trimmed.gold, 1500);
});

test('unknown products and unsafe keys are refused and change nothing', () => {
  const cb = createDefaultSaveState();
  const u = applyVerifiedPurchase(cb, 'free_money', KEY);
  assert.equal(u.applied === false && u.reason, 'unknown_product');
  for (const bad of ['', 'a b', 'a"b', 'a;b', 'x'.repeat(41)]) {
    const r = applyVerifiedPurchase(cb, 'blockclash_gems_small', bad);
    assert.equal(r.applied === false && r.reason, 'bad_key', JSON.stringify(bad));
  }
  assert.equal(cb.gems, 0);
  assert.equal(cb.purchases.length, 0);
});

test('Remove Ads and VIP are recorded but pay no currency', () => {
  const cb = createDefaultSaveState();
  const a = applyVerifiedPurchase(cb, 'blockclash_remove_ads', KEY);
  assert.equal(a.applied, true);
  assert.equal(a.cb.gold + a.cb.gems, 0);
  assert.equal(a.cb.purchases.length, 1);
  const b = applyVerifiedPurchase(a.cb, 'blockclash_vip_monthly', 'p0000000000000001');
  assert.equal(b.applied, true);
  assert.equal(b.cb.gold + b.cb.gems, 0);
});

test('history is capped at 50 rows', () => {
  let cb = createDefaultSaveState();
  for (let i = 0; i < 70; i++) {
    const r = applyVerifiedPurchase(cb, 'blockclash_remove_ads', `k${i}`);
    cb = r.cb;
  }
  assert.equal(cb.purchases.length, PURCHASE_HISTORY_MAX);
  assert.equal(cb.purchases.at(-1)?.key, 'k69');
});

test('a refund marks the row and takes back at most what is still unspent', () => {
  let cb = applyVerifiedPurchase(createDefaultSaveState(), 'blockclash_gems_large', KEY, 1).cb;
  assert.equal(cb.gems, 450);
  // player spent some Gems before the refund arrived
  cb = { ...cb, gems: 100 };
  const r = applyRefund(cb, KEY, 5);
  assert.equal(r.changed, true);
  assert.equal(r.cb.gems, 0, 'never negative');
  assert.equal(r.cb.purchases[0].state, 'refunded');
  assert.equal(r.cb.ledger.at(-1)?.d, -100);
  assert.equal(r.cb.ledger.at(-1)?.s, 'refund:blockclash_gems_large');
  // a second refund signal is a no-op
  assert.equal(applyRefund(r.cb, KEY).changed, false);
  assert.equal(applyRefund(cb, 'unknownkey').changed, false);
});

test('clawback never goes below zero and logs each currency', () => {
  let cb = earn(earn(createDefaultSaveState(), 'gold', 50, 'x'), 'gems', 7, 'x');
  const r = clawback(cb, { gold: 200, gems: 3 }, 'refund:test', 9);
  assert.deepEqual(r.removed, { gold: 50, gems: 3 });
  assert.equal(r.cb.gold, 0);
  assert.equal(r.cb.gems, 4);
  assert.equal(clawback(cb, { gold: 0, gems: 0 }, 'x').cb, cb);
  cb = r.cb;
});

test('VIP daily Gold: only while VIP, once per day', () => {
  const cb = createDefaultSaveState();
  const no = claimVipDaily(cb, false, '2026-12-06');
  assert.equal(no.claimed === false && no.reason, 'not_vip');
  const a = claimVipDaily(cb, true, '2026-12-06');
  assert.equal(a.claimed, true);
  assert.equal(a.cb.gold, VIP_DAILY_GOLD);
  assert.equal(a.cb.vipClaimDay, '2026-12-06');
  const again = claimVipDaily(a.cb, true, '2026-12-06');
  assert.equal(again.claimed === false && again.reason, 'already_claimed');
  assert.equal(again.cb.gold, VIP_DAILY_GOLD);
  const nextDay = claimVipDaily(a.cb, true, '2026-12-07');
  assert.equal(nextDay.claimed, true);
  assert.equal(nextDay.cb.gold, VIP_DAILY_GOLD * 2);
});

test('catalogue is consistent with the native Dart catalogue and promises only implemented perks', () => {
  const ids = STORE_PRODUCTS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  const expected = [
    'blockclash_gold_small',
    'blockclash_gems_small',
    'blockclash_gems_medium',
    'blockclash_gems_large',
    'blockclash_remove_ads',
    'blockclash_vip_monthly',
    'blockclash_vip_yearly',
  ];
  assert.deepEqual([...ids].sort(), [...expected].sort());
  for (const p of STORE_PRODUCTS) {
    if (p.kind === 'consumable') assert.ok(p.grants && (p.grants.gold > 0 || p.grants.gems > 0), p.id);
    else assert.equal(p.grants, undefined, p.id);
    assert.ok(!/\$|€|£|USD|price/i.test(`${p.title} ${p.blurb}`), `${p.id} must not hardcode prices`);
  }
  assert.equal(VIP_BENEFITS.length, 2);
});

test('web catalogue matches the native Dart catalogue (ids and kinds)', async () => {
  const { readFileSync } = await import('node:fs');
  const dart = readFileSync('lib/core/billing_policy.dart', 'utf8');
  const nameToId = new Map<string, string>();
  for (const m of dart.matchAll(/static const String (\w+) = '([^']+)';/g)) nameToId.set(m[1], m[2]);
  const dartKinds = new Map<string, string>();
  for (const m of dart.matchAll(/BillingProduct\((\w+), ProductKind\.(\w+)\)/g)) {
    const id = nameToId.get(m[1]);
    assert.ok(id, `unknown Dart constant ${m[1]}`);
    dartKinds.set(id, m[2]);
  }
  assert.equal(dartKinds.size, STORE_PRODUCTS.length, 'same number of products');
  for (const p of STORE_PRODUCTS) {
    assert.equal(dartKinds.get(p.id), p.kind, `${p.id}: kind differs between Dart and TypeScript`);
  }
});
