import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buyProduct,
  canSell,
  installBillingBridge,
  sanitizeBillingState,
  vipActive,
  type BillingState,
} from './billingBridge';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('sanitize keeps only known products, trims text and defaults to safe values', () => {
  const s = sanitizeBillingState({
    mode: 'production',
    storeReady: true,
    listings: [
      { id: 'blockclash_gems_small', title: 'Gems', price: '$0.99', currency: 'USD' },
      { id: 'evil_product', title: 'x', price: '$0', currency: 'USD' },
      { id: 'blockclash_remove_ads', title: 'No ads', price: '', currency: 'USD' },
      null,
      'junk',
    ],
    adsRemoved: true,
    vipUntil: 1790000000000,
    busyId: 'not_a_product',
    message: 'm'.repeat(500),
  });
  assert.equal(s.mode, 'production');
  assert.equal(s.storeReady, true);
  assert.deepEqual(s.listings.map((l) => l.id), ['blockclash_gems_small']);
  assert.equal(s.adsRemoved, true);
  assert.equal(s.vipUntil, 1790000000000);
  assert.equal(s.busyId, null);
  assert.equal(s.message?.length, 140);
  const bad = sanitizeBillingState({ mode: 'hacked', adsRemoved: 'yes', vipUntil: -4 });
  assert.equal(bad.mode, 'unavailable');
  assert.equal(bad.adsRemoved, false);
  assert.equal(bad.vipUntil, 0);
  assert.equal(sanitizeBillingState(null).mode, 'none');
  assert.equal(sanitizeBillingState('x').storeReady, false);
});

test('shop may sell only with a store answer in production or test mode', () => {
  const base: BillingState = { mode: 'none', storeReady: false, listings: [], adsRemoved: false, vipUntil: 0, busyId: null, message: null };
  assert.equal(canSell(base), false);
  assert.equal(canSell({ ...base, mode: 'production', storeReady: true }), true);
  assert.equal(canSell({ ...base, mode: 'test', storeReady: true }), true);
  assert.equal(canSell({ ...base, mode: 'unconfigured', storeReady: true }), false, 'no verification = no sales');
  assert.equal(canSell({ ...base, mode: 'production', storeReady: false }), false);
  assert.equal(vipActive({ ...base, vipUntil: Date.now() + 5000 }), true);
  assert.equal(vipActive({ ...base, vipUntil: Date.now() - 5000 }), false);
});

test('a grant is acknowledged to the native layer only after the page applied it', async () => {
  const sent: string[] = [];
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  g.window = {
    setTimeout,
    CuboraBridge: { postMessage: (m: string) => sent.push(m) },
  };
  const applied: string[] = [];
  const uninstall = installBillingBridge({
    onGrant: (key, productId) => {
      applied.push(`${key}:${productId}`);
      return key !== 'pfailing';
    },
    onRevoke: () => {},
  });
  assert.deepEqual(sent, ['b:query']);
  const w = g.window as { __cuboraGrant: (raw: unknown) => void; __cuboraBilling: (raw: unknown) => void };

  w.__cuboraGrant({ key: 'pgood1', productId: 'blockclash_gems_small' });
  w.__cuboraGrant({ key: 'pfailing', productId: 'blockclash_gems_small' });
  w.__cuboraGrant({ key: 'pbad;key', productId: 'blockclash_gems_small' });
  w.__cuboraGrant({ key: 'punknown', productId: 'free_money' });
  w.__cuboraGrant('junk');
  assert.deepEqual(applied, ['pgood1:blockclash_gems_small', 'pfailing:blockclash_gems_small']);
  assert.deepEqual(sent, ['b:query'], 'no ack yet: the page gets time to persist first');
  await sleep(450);
  assert.deepEqual(sent, ['b:query', 'b:ack:pgood1'], 'only the successful grant is acked');

  w.__cuboraBilling({ mode: 'test', storeReady: true, listings: [], busyId: null });
  assert.equal(buyProduct('blockclash_remove_ads'), true);
  assert.equal(buyProduct('not_a_product'), false);
  assert.equal(sent.at(-1), 'b:buy:blockclash_remove_ads');
  uninstall();
  delete g.window;
});
