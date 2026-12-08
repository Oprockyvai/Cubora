import { ECONOMY } from '../data/economy';
import { VIP_DAILY_GOLD, getStoreProduct } from '../data/products';
import type { PurchaseRecord, SaveState } from '../types/game';
import { clawback, earn, earnBundle } from './wallet';

/**
 * Applies purchases that the NATIVE billing layer has already verified. This file never decides
 * whether a purchase is real; it only makes the grant idempotent and records it.
 *
 * Entitlements that must resist tampering (Remove Ads, VIP expiry) are held natively and only
 * displayed here. Currency lives in the game save, so a paid grant is applied exactly once per
 * purchase key and logged in the wallet ledger and the purchase history.
 */
const KEY_RE = /^[A-Za-z0-9]{1,40}$/;
export const PURCHASE_HISTORY_MAX = 50;

export type GrantResult<T> =
  | { cb: T; applied: true }
  | { cb: T; applied: false; reason: 'unknown_product' | 'bad_key' | 'duplicate' };

type PurchaseHolder = Pick<SaveState, 'gold' | 'gems' | 'ledger' | 'grantKeys' | 'st' | 'purchases'>;

export function isKnownPurchase(cb: Pick<SaveState, 'purchases' | 'grantKeys'>, key: string): boolean {
  // earnBundle stores one grant key per currency (`iap:<key>:gold` / `iap:<key>:gems`).
  return (
    cb.purchases.some((p) => p.key === key) ||
    cb.grantKeys.some((k) => k === `iap:${key}` || k.startsWith(`iap:${key}:`))
  );
}

export function applyVerifiedPurchase<T extends PurchaseHolder>(
  cb: T,
  productId: string,
  key: string,
  now: number = Date.now()
): GrantResult<T> {
  const product = getStoreProduct(productId);
  if (!product) return { cb, applied: false, reason: 'unknown_product' };
  if (!KEY_RE.test(key)) return { cb, applied: false, reason: 'bad_key' };
  if (isKnownPurchase(cb, key)) return { cb, applied: false, reason: 'duplicate' };

  let next: T = cb;
  if (product.kind === 'consumable' && product.grants) {
    next = earnBundle(next, product.grants, `purchase:${productId}`, `iap:${key}`, now);
  }
  const record: PurchaseRecord = { key, productId, t: now, state: 'granted' };
  next = { ...next, purchases: [...next.purchases, record].slice(-PURCHASE_HISTORY_MAX) };
  return { cb: next, applied: true };
}

/** A refunded/revoked purchase: marks the history row and takes back what is still unspent. */
export function applyRefund<T extends PurchaseHolder>(
  cb: T,
  key: string,
  now: number = Date.now()
): { cb: T; changed: boolean } {
  const rec = cb.purchases.find((p) => p.key === key);
  if (!rec || rec.state === 'refunded') return { cb, changed: false };
  let next: T = {
    ...cb,
    purchases: cb.purchases.map((p) => (p.key === key ? { ...p, state: 'refunded' as const } : p)),
  };
  const product = getStoreProduct(rec.productId);
  if (product?.kind === 'consumable' && product.grants) {
    next = clawback(next, product.grants, `refund:${rec.productId}`, now).cb;
  }
  return { cb: next, changed: true };
}

export type VipClaimResult<T> =
  | { cb: T; claimed: true; gold: number }
  | { cb: T; claimed: false; reason: 'not_vip' | 'already_claimed' };

/** VIP perk: once per calendar day (device date) while the native layer reports VIP active. */
export function claimVipDaily<T extends PurchaseHolder & Pick<SaveState, 'vipClaimDay'>>(
  cb: T,
  vipActive: boolean,
  today: string
): VipClaimResult<T> {
  if (!vipActive) return { cb, claimed: false, reason: 'not_vip' };
  if (cb.vipClaimDay === today) return { cb, claimed: false, reason: 'already_claimed' };
  const next = { ...earn(cb, 'gold', VIP_DAILY_GOLD, 'vip:daily', `vip:${today}`), vipClaimDay: today };
  return { cb: next, claimed: true, gold: VIP_DAILY_GOLD };
}

export function describePurchaseState(state: PurchaseRecord['state']): string {
  return state === 'granted' ? 'Delivered' : 'Refunded';
}

/** Keeps the history limit in one place for tests and UI. */
export const HISTORY_LIMIT = Math.min(PURCHASE_HISTORY_MAX, ECONOMY.ledgerMax + 10);
