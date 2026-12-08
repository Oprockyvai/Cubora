import { useSyncExternalStore } from 'react';
import { STORE_PRODUCTS, getStoreProduct } from '../data/products';

/**
 * Bridge to the native billing layer (Flutter shell: Google Play Billing).
 *
 *  JS -> native : CuboraBridge.postMessage('b:query' | 'b:buy:<id>' | 'b:restore' | 'b:manage' | 'b:ack:<key>')
 *  native -> JS : window.__cuboraBilling(state)          store + entitlement state
 *                 window.__cuboraGrant({key, productId}) a VERIFIED purchase to deliver
 *                 window.__cuboraRevoke({key, productId}) a refunded/revoked purchase
 *
 * The native layer verifies purchases and owns the entitlements that must resist tampering
 * (Remove Ads, VIP expiry); this page only displays them and applies currency grants once.
 * Outside the native shell there is no channel: `mode` is 'none' and nothing can be bought.
 */
export type BillingMode = 'none' | 'production' | 'test' | 'unconfigured' | 'unavailable';

export interface StoreListing {
  id: string;
  title: string;
  /** Localized price string exactly as Google Play returned it. */
  price: string;
  currency: string;
}

export interface BillingState {
  readonly mode: BillingMode;
  readonly storeReady: boolean;
  readonly listings: readonly StoreListing[];
  readonly adsRemoved: boolean;
  /** Epoch ms when VIP ends; 0 when not subscribed. */
  readonly vipUntil: number;
  /** Product currently being purchased. */
  readonly busyId: string | null;
  readonly message: string | null;
}

export interface BillingHandlers {
  /** Apply a verified purchase. Return true once it is applied AND saved (or was already applied). */
  onGrant(key: string, productId: string): boolean;
  onRevoke(key: string, productId: string): void;
}

interface NativeChannel {
  postMessage(message: string): void;
}

type BillingWindow = Window & {
  CuboraBridge?: NativeChannel;
  __cuboraBilling?: (raw: unknown) => void;
  __cuboraGrant?: (raw: unknown) => void;
  __cuboraRevoke?: (raw: unknown) => void;
};

const NONE: BillingState = {
  mode: 'none',
  storeReady: false,
  listings: [],
  adsRemoved: false,
  vipUntil: 0,
  busyId: null,
  message: null,
};

const MODES: readonly BillingMode[] = ['none', 'production', 'test', 'unconfigured', 'unavailable'];
const KEY_RE = /^[A-Za-z0-9]{1,40}$/;
/** Give the page time to persist the grant before the native layer consumes the purchase. */
const ACK_DELAY_MS = 350;

let state: BillingState = NONE;
let handlers: BillingHandlers | null = null;
const listeners = new Set<() => void>();

function channel(): NativeChannel | null {
  const c = (window as BillingWindow).CuboraBridge;
  return c && typeof c.postMessage === 'function' ? c : null;
}

function send(message: string): boolean {
  const c = channel();
  if (!c) return false;
  c.postMessage(message);
  return true;
}

function emit(): void {
  listeners.forEach((l) => l());
}

function clampText(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

/** Turns whatever the native layer sent into a safe state. Unknown products are dropped. */
export function sanitizeBillingState(raw: unknown): BillingState {
  if (!raw || typeof raw !== 'object') return NONE;
  const o = raw as Record<string, unknown>;
  const mode = MODES.includes(o.mode as BillingMode) ? (o.mode as BillingMode) : 'unavailable';
  const listings: StoreListing[] = [];
  if (Array.isArray(o.listings)) {
    for (const l of o.listings) {
      if (!l || typeof l !== 'object') continue;
      const r = l as Record<string, unknown>;
      const id = clampText(r.id, 60);
      const price = clampText(r.price, 40);
      if (!getStoreProduct(id) || !price) continue;
      listings.push({ id, title: clampText(r.title, 80), price, currency: clampText(r.currency, 8) });
    }
  }
  const vip = typeof o.vipUntil === 'number' && Number.isFinite(o.vipUntil) && o.vipUntil > 0 ? o.vipUntil : 0;
  const busy = typeof o.busyId === 'string' && getStoreProduct(o.busyId) ? o.busyId : null;
  const msg = clampText(o.message, 140);
  return {
    mode,
    storeReady: o.storeReady === true,
    listings,
    adsRemoved: o.adsRemoved === true,
    vipUntil: vip,
    busyId: busy,
    message: msg || null,
  };
}

function setState(next: BillingState): void {
  state = next;
  emit();
}

function parsePurchase(raw: unknown): { key: string; productId: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.key !== 'string' || !KEY_RE.test(o.key)) return null;
  if (typeof o.productId !== 'string' || !getStoreProduct(o.productId)) return null;
  return { key: o.key, productId: o.productId };
}

/** Installs the native -> JS callbacks and asks the shell for the current state. */
export function installBillingBridge(h: BillingHandlers): () => void {
  const win = window as BillingWindow;
  handlers = h;
  if (!channel() && import.meta.env.VITE_BILLING_MOCK === '1') installMockNative(win);
  win.__cuboraBilling = (raw) => setState(sanitizeBillingState(raw));
  win.__cuboraGrant = (raw) => {
    const p = parsePurchase(raw);
    if (!p || !handlers) return;
    if (handlers.onGrant(p.key, p.productId)) {
      window.setTimeout(() => send(`b:ack:${p.key}`), ACK_DELAY_MS);
    }
  };
  win.__cuboraRevoke = (raw) => {
    const p = parsePurchase(raw);
    if (p && handlers) handlers.onRevoke(p.key, p.productId);
  };
  send('b:query');
  return () => {
    handlers = null;
    delete win.__cuboraBilling;
    delete win.__cuboraGrant;
    delete win.__cuboraRevoke;
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useBilling(): BillingState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** True when the shop may sell: a native shell is present, Play answered and verification is set up. */
export function canSell(s: BillingState): boolean {
  return s.storeReady && (s.mode === 'production' || s.mode === 'test');
}

export function listingFor(s: BillingState, id: string): StoreListing | undefined {
  return s.listings.find((l) => l.id === id);
}

export function vipActive(s: BillingState, now: number = Date.now()): boolean {
  return s.vipUntil > now;
}

export function buyProduct(id: string): boolean {
  if (!getStoreProduct(id) || state.busyId) return false;
  return send(`b:buy:${id}`);
}

export function restorePurchases(): boolean {
  return send('b:restore');
}

export function manageSubscription(): boolean {
  return send('b:manage');
}

export function refreshBilling(): boolean {
  return send('b:query');
}

// ---------------------------------------------------------------------------------------------
// Browser-only fake store for UI testing. Compiled in ONLY when the build sets
// VITE_BILLING_MOCK=1 (never in the Android bundle): production builds drop this block.
// ---------------------------------------------------------------------------------------------
function installMockNative(win: BillingWindow): void {
  const MOCK_STORAGE = 'cb_mock_billing';
  const prices: Record<string, string> = {
    blockclash_gold_small: '$0.99 (test)',
    blockclash_gems_small: '$0.99 (test)',
    blockclash_gems_medium: '$2.99 (test)',
    blockclash_gems_large: '$5.99 (test)',
    blockclash_remove_ads: '$2.99 (test)',
    blockclash_vip_monthly: '$1.99 (test)',
    blockclash_vip_yearly: '$14.99 (test)',
  };
  let ent = { adsRemoved: false, vipUntil: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(MOCK_STORAGE) || '{}') as typeof ent;
    ent = { adsRemoved: saved.adsRemoved === true, vipUntil: Number(saved.vipUntil) > 0 ? Number(saved.vipUntil) : 0 };
  } catch {
    /* start empty */
  }
  const push = (busyId: string | null, message: string | null) => {
    try {
      localStorage.setItem(MOCK_STORAGE, JSON.stringify(ent));
    } catch {
      /* ignore */
    }
    win.__cuboraBilling?.({
      mode: 'test',
      storeReady: true,
      listings: STORE_PRODUCTS.map((p) => ({ id: p.id, title: p.title, price: prices[p.id], currency: 'USD' })),
      adsRemoved: ent.adsRemoved,
      vipUntil: ent.vipUntil,
      busyId,
      message,
    });
  };
  win.CuboraBridge = {
    postMessage(m: string) {
      if (m === 'b:query') {
        window.setTimeout(() => push(null, null), 50);
      } else if (m.startsWith('b:buy:')) {
        const id = m.slice(6);
        const product = getStoreProduct(id);
        if (!product) return;
        push(id, null);
        window.setTimeout(() => {
          if (product.kind === 'consumable') {
            const key = `pmock${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
            win.__cuboraGrant?.({ key, productId: id });
          } else if (product.kind === 'nonConsumable') {
            ent = { ...ent, adsRemoved: true };
          } else {
            ent = { ...ent, vipUntil: Date.now() + 31 * 86_400_000 };
          }
          push(null, 'Test purchase complete (no real money)');
        }, 700);
      } else if (m === 'b:restore') {
        window.setTimeout(() => push(null, 'Restore finished (test store)'), 400);
      } else if (m === 'b:manage') {
        push(null, 'On a real phone this opens Google Play subscriptions');
      }
    },
  };
}
