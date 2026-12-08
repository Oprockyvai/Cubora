import { ACHIEVEMENTS, BLOCK_SKINS, BOARD_EFFECTS, SOUND_PACKS, THEMES } from '../data/constants';
import {
  ECONOMY,
  achievementReward,
  cosmeticPrice,
  dailyLoginReward,
  legacyToBundle,
  levelWinRewards,
  powerUpRefillPrice,
  type CosmeticKind,
} from '../data/economy';

export interface PlayerProfile {
  name: string;
  levelsPerDay: number;
  /** Average stars on a first clear; split 40% three-star / 40% two-star / 20% one-star at 2.2. */
  threeStarShare: number;
  twoStarShare: number;
  missionsPerDay: number;
  /** Rewarded "ad for Gems" views per day (cap is ECONOMY.ads.gemAdsPerDay). */
  gemAdsPerDay: number;
}

export const PROFILES: readonly PlayerProfile[] = [
  { name: 'Casual (4 levels/day)', levelsPerDay: 4, threeStarShare: 0.3, twoStarShare: 0.4, missionsPerDay: 1, gemAdsPerDay: 0 },
  { name: 'Regular (10 levels/day)', levelsPerDay: 10, threeStarShare: 0.4, twoStarShare: 0.4, missionsPerDay: 2, gemAdsPerDay: 3 },
  { name: 'Hardcore (20 levels/day)', levelsPerDay: 20, threeStarShare: 0.5, twoStarShare: 0.35, missionsPerDay: 3, gemAdsPerDay: 3 },
];

export interface DayTotals {
  day: number;
  level: number;
  gold: number;
  gems: number;
}

/** Average mission reward in legacy units (see MISSION_POOL: 8-12). */
const AVG_MISSION_LEGACY = 10;

/**
 * Deterministic expected-value model of Gold/Gems income for one profile. Conservative:
 * it ignores rank-up rewards, achievements, score milestones and star re-improvements
 * (all of which add Gold), and it never spends. Level stars are assigned by share, not randomly.
 */
export function simulateIncome(profile: PlayerProfile, days: number): DayTotals[] {
  let gold = 0;
  let gems = 0;
  let nextLevel = 1;
  const out: DayTotals[] = [];
  for (let day = 1; day <= days; day++) {
    const login = dailyLoginReward((day - 1) % ECONOMY.dailyLogin.length);
    gold += login.gold;
    gems += login.gems;
    for (let i = 0; i < profile.levelsPerDay; i++) {
      const r = (i + 0.5) / profile.levelsPerDay;
      const stars = r < profile.threeStarShare ? 3 : r < profile.threeStarShare + profile.twoStarShare ? 2 : 1;
      const w = levelWinRewards({ levelNum: nextLevel, stars, prevStars: 0 });
      gold += w.gold;
      gems += w.gems;
      nextLevel++;
    }
    gold += profile.missionsPerDay * legacyToBundle(AVG_MISSION_LEGACY).gold;
    gems += Math.min(profile.gemAdsPerDay, ECONOMY.ads.gemAdsPerDay) * ECONOMY.ads.gemsPerAd;
    out.push({ day, level: nextLevel - 1, gold, gems });
  }
  return out;
}

export interface CatalogueTotals {
  goldItems: number;
  gemItems: number;
  goldCost: number;
  gemCost: number;
}

export function catalogueTotals(): CatalogueTotals {
  const lists: [CosmeticKind, readonly { id: string; cost?: number; costGems?: number }[]][] = [
    ['theme', THEMES],
    ['skin', BLOCK_SKINS],
    ['effect', BOARD_EFFECTS],
    ['sound', SOUND_PACKS],
  ];
  const t: CatalogueTotals = { goldItems: 0, gemItems: 0, goldCost: 0, gemCost: 0 };
  for (const [kind, items] of lists) {
    for (const it of items) {
      const price = cosmeticPrice(kind, it.id, it.cost ?? it.costGems ?? 0);
      if (!price) continue;
      if (price.currency === 'gold') {
        t.goldItems++;
        t.goldCost += price.amount;
      } else {
        t.gemItems++;
        t.gemCost += price.amount;
      }
    }
  }
  return t;
}

/** One-time lifetime payout of the fixed (non-endless) achievements. */
export function achievementTotals(): { gold: number; gems: number } {
  return ACHIEVEMENTS.reduce(
    (acc, a) => {
      const r = achievementReward(a.rewardGems, false);
      return { gold: acc.gold + r.gold, gems: acc.gems + r.gems };
    },
    { gold: 0, gems: 0 }
  );
}

export function boosterRefillGold(): number {
  return powerUpRefillPrice('hammer').amount;
}
