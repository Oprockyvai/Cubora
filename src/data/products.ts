import type { Bundle } from './economy';

/**
 * Store catalogue: what each Google Play product GRANTS in the game.
 *
 * Prices are never defined here. They come from Google Play at runtime (localized strings), and the
 * shop shows nothing priced until the store answered. Product ids must match
 * `lib/core/billing_policy.dart` (a test checks this) and the Play Console configuration.
 */
export type ProductKind = 'consumable' | 'nonConsumable' | 'subscription';

export interface StoreProductDef {
  id: string;
  kind: ProductKind;
  /** Shop section. */
  group: 'gold' | 'gems' | 'ads' | 'vip';
  title: string;
  /** One honest line shown on the card. */
  blurb: string;
  /** Currency granted once per purchase (consumables only). */
  grants?: Bundle;
  /** Subscriptions only: label next to the Play price, e.g. "per month". */
  period?: 'month' | 'year';
}

export const STORE_PRODUCTS: readonly StoreProductDef[] = [
  {
    id: 'blockclash_gold_small',
    kind: 'consumable',
    group: 'gold',
    title: 'Gold Pack',
    blurb: '1,500 Gold',
    grants: { gold: 1500, gems: 0 },
  },
  {
    id: 'blockclash_gems_small',
    kind: 'consumable',
    group: 'gems',
    title: 'Small Gem Pack',
    blurb: '60 Gems',
    grants: { gold: 0, gems: 60 },
  },
  {
    id: 'blockclash_gems_medium',
    kind: 'consumable',
    group: 'gems',
    title: 'Medium Gem Pack',
    blurb: '180 Gems',
    grants: { gold: 0, gems: 180 },
  },
  {
    id: 'blockclash_gems_large',
    kind: 'consumable',
    group: 'gems',
    title: 'Large Gem Pack',
    blurb: '450 Gems',
    grants: { gold: 0, gems: 450 },
  },
  {
    id: 'blockclash_remove_ads',
    kind: 'nonConsumable',
    group: 'ads',
    title: 'Remove Ads',
    blurb: 'One-time purchase. No more full-screen ads between games.',
  },
  {
    id: 'blockclash_vip_monthly',
    kind: 'subscription',
    group: 'vip',
    title: 'VIP Monthly',
    blurb: 'Billed every month',
    period: 'month',
  },
  {
    id: 'blockclash_vip_yearly',
    kind: 'subscription',
    group: 'vip',
    title: 'VIP Yearly',
    blurb: 'Billed every year',
    period: 'year',
  },
];

export function getStoreProduct(id: string): StoreProductDef | undefined {
  return STORE_PRODUCTS.find((p) => p.id === id);
}

/** VIP benefits that are actually implemented. Do not list anything here that does not work. */
export const VIP_DAILY_GOLD = 100;
export const VIP_BENEFITS: readonly string[] = [
  'No full-screen ads between games',
  `${VIP_DAILY_GOLD} Gold every day`,
];

export const REMOVE_ADS_NOTE =
  'Rewarded ads stay available: you choose to watch them for extra moves, lives or a Gem.';
