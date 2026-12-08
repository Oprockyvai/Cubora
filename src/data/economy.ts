import { POWER_UP_DEFS } from './constants';
import { THEMED_MAPS } from './maps';
import { baseLevelOf, isHardLevel } from './levelConfig';
import type { PowerUpId } from '../types/game';

/**
 * Central economy configuration — every reward, price and cap lives here.
 *
 * GOLD  = common soft currency, earned by playing, spent on boosters, lives and standard cosmetics.
 * GEMS  = rare premium currency, tiny drip from milestones/world clears/ads, spent on premium cosmetics.
 * Legacy saves: the old single balance (called "gems") is kept 1:1 as the new Gems balance.
 * Gold starts at 0 and is never converted from Gems.
 */
export type Currency = 'gold' | 'gems';

export interface Price {
  currency: Currency;
  amount: number;
}

export interface Bundle {
  gold: number;
  gems: number;
}

export const NO_REWARD: Bundle = { gold: 0, gems: 0 };

/** Old single-currency values were scaled by this to create their Gold equivalents. */
export const GOLD_PER_LEGACY_GEM = 10;

export const ECONOMY = {
  ledgerMax: 40,
  grantKeysMax: 60,

  level: {
    firstClearGold: 20,
    perStarGold: 5,
    starImproveGold: 10,
    hardFirstClearBonusGold: 30,
    /** Gems for clearing a world's final level for the first time. */
    worldFinaleGems: 5,
    // Replays that do not improve stars pay nothing: no replay farming.
  },

  /** Legacy reward units (win-streak table, combo layer) converted to Gold. */
  streakBonusGoldPerUnit: GOLD_PER_LEGACY_GEM,
  comboBonusGoldPerUnit: 3,

  dailyLogin: [
    { gold: 30, gems: 0 },
    { gold: 30, gems: 0 },
    { gold: 60, gems: 0 },
    { gold: 60, gems: 0 },
    { gold: 100, gems: 0 },
    { gold: 100, gems: 0 },
    { gold: 60, gems: 3 },
  ] as const satisfies readonly Bundle[],

  /** Legacy "rewardGems" values (missions, milestones, achievements) -> Gold; big achievements add a Gem. */
  legacyRewardGoldPerUnit: GOLD_PER_LEGACY_GEM,
  achievementGemMinLegacy: 15,
  achievementGemDivisor: 10,
  achievementGemMax: 3,

  /** Rank (player level) ups: Gold always, 1 Gem on every 10th rank. */
  rankUp: { gemEvery: 10, gems: 1 },

  ads: {
    gemsPerAd: 1,
    gemAdsPerDay: 3,
  },

  prices: {
    life: { currency: 'gold', amount: 200 } as Price,
    revive: { currency: 'gold', amount: 100 } as Price,
    powerUpGoldPerLegacyGem: GOLD_PER_LEGACY_GEM,
    cosmeticGoldPerLegacyGem: GOLD_PER_LEGACY_GEM,
  },

  /** Cosmetics sold for Gems at their legacy gem price; everything else is sold for Gold. */
  premiumCosmetics: ['theme:obsidian', 'theme:sakura', 'skin:frost', 'effect:prism'] as readonly string[],
} as const;

export type CosmeticKind = 'theme' | 'skin' | 'effect' | 'sound';

export function legacyToBundle(legacy: number): Bundle {
  const n = Math.max(0, Math.floor(legacy));
  return { gold: n * ECONOMY.legacyRewardGoldPerUnit, gems: 0 };
}

/**
 * Achievements: always Gold; milestone-sized fixed ones (legacy >= 15) also drop 1-3 Gems.
 * Endless tiers (ids `e_*`) pay Gold only, so Gems cannot be farmed through them.
 */
export function achievementReward(legacyRewardGems: number, endless = false): Bundle {
  const n = Math.max(0, Math.floor(legacyRewardGems));
  const gems =
    !endless && n >= ECONOMY.achievementGemMinLegacy
      ? Math.min(ECONOMY.achievementGemMax, Math.floor(n / ECONOMY.achievementGemDivisor))
      : 0;
  return { gold: n * ECONOMY.legacyRewardGoldPerUnit, gems };
}

export function isEndlessAchievementId(id: string): boolean {
  return id.startsWith('e_');
}

/** Rank-up reward. `legacyGems` is the old per-level gem number from the level-up table. */
export function rankUpReward(level: number, legacyGems: number): Bundle {
  return {
    gold: Math.max(0, Math.floor(legacyGems)) * ECONOMY.legacyRewardGoldPerUnit,
    gems: level > 0 && level % ECONOMY.rankUp.gemEvery === 0 ? ECONOMY.rankUp.gems : 0,
  };
}

export function streakBonusBundle(unit: number): Bundle {
  return { gold: Math.max(0, Math.floor(unit)) * ECONOMY.streakBonusGoldPerUnit, gems: 0 };
}

export function comboBonusBundle(unit: number): Bundle {
  return { gold: Math.max(0, Math.floor(unit)) * ECONOMY.comboBonusGoldPerUnit, gems: 0 };
}

export function dailyLoginReward(idx: number): Bundle {
  const list = ECONOMY.dailyLogin;
  const i = Math.max(0, Math.min(list.length - 1, Math.floor(idx)));
  return { gold: list[i].gold, gems: list[i].gems };
}

const WORLD_FINALES: ReadonlySet<number> = new Set(THEMED_MAPS.map((m) => m.endLevel));

export function isWorldFinale(levelNum: number): boolean {
  return WORLD_FINALES.has(baseLevelOf(levelNum));
}

/** Rewards for finishing a level. First clear pays most; later star improvements pay a little; replays pay 0. */
export function levelWinRewards(opts: { levelNum: number; stars: number; prevStars: number }): Bundle {
  const stars = Math.max(0, Math.min(3, Math.floor(opts.stars)));
  const prev = Math.max(0, Math.min(3, Math.floor(opts.prevStars)));
  const L = ECONOMY.level;
  if (stars <= 0) return { ...NO_REWARD };
  if (prev === 0) {
    return {
      gold: L.firstClearGold + L.perStarGold * stars + (isHardLevel(opts.levelNum) ? L.hardFirstClearBonusGold : 0),
      gems: isWorldFinale(opts.levelNum) ? L.worldFinaleGems : 0,
    };
  }
  if (stars > prev) return { gold: L.starImproveGold * (stars - prev), gems: 0 };
  return { ...NO_REWARD };
}

export function lifePrice(): Price {
  return ECONOMY.prices.life;
}

export function revivePrice(): Price {
  return ECONOMY.prices.revive;
}

export function powerUpRefillPrice(id: PowerUpId): Price {
  return {
    currency: 'gold',
    amount: POWER_UP_DEFS[id].refillCost * ECONOMY.prices.powerUpGoldPerLegacyGem,
  };
}

/** Price of a catalogue cosmetic, or null when it is free. `legacyCost` is the catalogue number. */
export function cosmeticPrice(kind: CosmeticKind, id: string, legacyCost: number): Price | null {
  const n = Math.max(0, Math.floor(legacyCost));
  if (n === 0) return null;
  if (ECONOMY.premiumCosmetics.includes(`${kind}:${id}`)) return { currency: 'gems', amount: n };
  return { currency: 'gold', amount: n * ECONOMY.prices.cosmeticGoldPerLegacyGem };
}

export function formatPrice(p: Price): string {
  return `${p.amount.toLocaleString('en-US')} ${p.currency === 'gold' ? 'Gold' : 'Gems'}`;
}

/** Button/label text for a catalogue cosmetic price ("Free", "400 Gold", "140 Gems"). */
export function costLabel(kind: CosmeticKind, id: string, legacyCost: number): string {
  const p = cosmeticPrice(kind, id, legacyCost);
  return p ? formatPrice(p) : 'Free';
}

/** "250 Gold" or "250 Gold + 1 Gem" (empty string for a zero bundle). */
export function formatBundle(b: Bundle): string {
  const parts: string[] = [];
  if (b.gold > 0) parts.push(`${b.gold.toLocaleString('en-US')} Gold`);
  if (b.gems > 0) parts.push(`${b.gems.toLocaleString('en-US')} Gem${b.gems === 1 ? '' : 's'}`);
  return parts.join(' + ');
}
