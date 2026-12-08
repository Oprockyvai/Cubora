import { ECONOMY, type Bundle, type Currency, type Price } from '../data/economy';
import type { LedgerEntry, SaveState } from '../types/game';

/**
 * Pure wallet operations over a SaveState. Every balance change goes through here so it is
 * logged in the (bounded) ledger, and keyed grants are idempotent: replaying the same key
 * (double effect, re-render, duplicate callback) can never pay twice.
 */
export type WalletState = Pick<SaveState, 'gold' | 'gems' | 'ledger' | 'grantKeys' | 'st'>;

function pushLedger(ledger: readonly LedgerEntry[], entry: LedgerEntry): LedgerEntry[] {
  return [...ledger, entry].slice(-ECONOMY.ledgerMax);
}

export function earn<T extends WalletState>(
  cb: T,
  currency: Currency,
  amount: number,
  source: string,
  key?: string,
  now: number = Date.now()
): T {
  const n = Math.floor(amount);
  if (!Number.isFinite(n) || n <= 0) return cb;
  if (key && cb.grantKeys.includes(key)) return cb;
  const st =
    currency === 'gold'
      ? { ...cb.st, goldEarned: (cb.st.goldEarned || 0) + n }
      : { ...cb.st, gemsEarnedTotal: (cb.st.gemsEarnedTotal || 0) + n };
  return {
    ...cb,
    [currency]: cb[currency] + n,
    ledger: pushLedger(cb.ledger, { t: now, c: currency, d: n, s: source }),
    grantKeys: key ? [...cb.grantKeys, key].slice(-ECONOMY.grantKeysMax) : cb.grantKeys,
    st,
  };
}

/** Grants a Gold+Gems bundle under one source; the key (if any) guards each currency separately. */
export function earnBundle<T extends WalletState>(
  cb: T,
  bundle: Bundle,
  source: string,
  key?: string,
  now: number = Date.now()
): T {
  let next = cb;
  if (bundle.gold > 0) next = earn(next, 'gold', bundle.gold, source, key ? `${key}:gold` : undefined, now);
  if (bundle.gems > 0) next = earn(next, 'gems', bundle.gems, source, key ? `${key}:gems` : undefined, now);
  return next;
}

export function canAfford(cb: Pick<WalletState, 'gold' | 'gems'>, price: Price): boolean {
  return cb[price.currency] >= price.amount;
}

export function spend<T extends WalletState>(
  cb: T,
  price: Price,
  sink: string,
  now: number = Date.now()
): { ok: boolean; cb: T } {
  if (!Number.isFinite(price.amount) || price.amount < 0 || !canAfford(cb, price)) {
    return { ok: false, cb };
  }
  if (price.amount === 0) return { ok: true, cb };
  return {
    ok: true,
    cb: {
      ...cb,
      [price.currency]: cb[price.currency] - price.amount,
      ledger: pushLedger(cb.ledger, { t: now, c: price.currency, d: -price.amount, s: sink }),
    },
  };
}

/**
 * Takes back up to `bundle` (refunds/revocations): never below zero, never fails, each currency
 * is logged separately. Returns the new state and what was actually removed.
 */
export function clawback<T extends WalletState>(
  cb: T,
  bundle: Bundle,
  source: string,
  now: number = Date.now()
): { cb: T; removed: Bundle } {
  let next = cb;
  const removed: Bundle = { gold: 0, gems: 0 };
  for (const currency of ['gold', 'gems'] as const) {
    const take = Math.min(next[currency], Math.max(0, Math.floor(bundle[currency])));
    if (take <= 0) continue;
    removed[currency] = take;
    next = {
      ...next,
      [currency]: next[currency] - take,
      ledger: pushLedger(next.ledger, { t: now, c: currency, d: -take, s: source }),
    };
  }
  return { cb: next, removed };
}

/** Total Gold+Gems the ledger shows being earned per currency (for the history screen). */
export function describeLedgerSource(s: string): string {
  const map: Record<string, string> = {
    level: 'Level reward',
    daily: 'Daily reward',
    mission: 'Mission',
    achievement: 'Achievement',
    milestone: 'Score milestone',
    streak: 'Win streak',
    combo: 'Combo bonus',
    ad: 'Rewarded ad',
    life: 'Extra life',
    revive: 'Continue',
    booster: 'Booster refill',
    theme: 'Theme',
    skin: 'Block skin',
    effect: 'Board effect',
    sound: 'Sound pack',
    migration: 'Existing balance',
    purchase: 'Purchase',
    refund: 'Refund',
    vip: 'VIP daily Gold',
  };
  const head = s.split(':')[0];
  return map[head] ?? 'Other';
}
