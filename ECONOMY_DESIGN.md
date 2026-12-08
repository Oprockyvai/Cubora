# Block Clash — ECONOMY_DESIGN.md (Phase 3)

All numbers live in `src/data/economy.ts` (rewards, prices, caps). Every balance change goes through
`src/utils/wallet.ts` (`earn`, `earnBundle`, `spend`) and is logged in a bounded ledger (last 40 entries).

## Currencies
| | Gold | Gems |
|---|---|---|
| Role | Common soft currency, earned by playing | Rare premium currency |
| Spent on | Boosters, lives, continue, standard cosmetics | Premium cosmetics only (today: Obsidian Gold, Sakura Twilight, Frost skin, Prism effect) |
| Needed to pass a level? | Never (continue/boosters are optional; a rewarded ad can also continue) | Never |

## Migration (existing players)
- Save version 2 → 3. The old single balance (called "gems") is kept **exactly** as the Gems balance. Gold starts at **0**; nothing is converted.
- One ledger line `migration:legacy-balance` records the carried-over Gems. Old `coinsEarned` is carried into `gemsEarnedTotal`.
- Owned/equipped themes, skins, effects and sound packs are untouched. Migration is idempotent (tested).
- Old cloud-save copies migrate the same way when restored.

## Sources
| Source | Gold | Gems | Notes |
|---|---|---|---|
| Level first clear | 20 + 5 per star (25–35) | — | Hard level: +30 Gold |
| Star improvement on replay | +10 per extra star | — | Replays with no improvement pay **0** (no farming) |
| World finale first clear (levels 17, 38, 60, 83 and each repeat) | — | +5 | Only place level play pays Gems |
| Win streak bonus | 10 / 20 / 30 / 50 | — | Old gem table ×10 |
| Combo bonus | old value ×3 | — | |
| Daily login (7-day cycle) | 30, 30, 60, 60, 100, 100, 60 | day 7: +3 | 440 Gold + 3 Gems per week |
| Daily missions | old reward ×10 (80–120) | — | |
| Score milestones (Classic, one-time) | old reward ×10 (50–500) | — | |
| Achievements (fixed) | old reward ×10 (50–300) | a few big ones drop +1 to +3 (6 total) | |
| Endless achievement tiers | old reward ×10 | **never** | Cannot farm Gems |
| Rank-up | old value ×10 (100+) | +1 every 10th rank | |
| Rewarded ad "for Gems" | — | +1 per ad, max 3 per day | Ad lives cap unchanged (3/day) |

## Sinks
| Sink | Price |
|---|---|
| Extra life | 200 Gold |
| Continue after "No Moves" | 100 Gold (or watch a rewarded ad) |
| Booster refill | Hammer 120 · Boom 220 · others 80–280 Gold (old price ×10) |
| Standard cosmetics | old price ×10 in Gold (themes 400/600/800, plus skins, effects, sound packs) — 10 items, 5,400 Gold total |
| Premium cosmetics | old price in Gems (110, 140, 95, 70) — 4 items, 415 Gems total |

## Safeguards
- Keyed grants are idempotent (`lvl:<n>:<prev>><stars>`, `daily:<date>`, `mission:<id>`, `ach:<id>`, `ms:<score>`, `rank:<level>`): a duplicate callback cannot pay twice.
- Balances can never go negative; a failed purchase charges nothing (tested).
- Gems come only from: world finales, 4 achievements, rank 10/20/…, day-7 login, capped ads.
- Ledger is shown in Stats → Wallet History.

## Simulation (expected value, conservative — `src/utils/economySim.ts`)
Ignores rank-ups, achievements, milestones and star re-improvements (all add Gold) and never spends.

| Profile | Day 1 | Day 7 | Day 30 |
|---|---|---|---|
| Casual (4 levels/day, 1 mission, no ads) | L4 · 250 G · 0 Gems | L28 · 2,070 G · 8 Gems | L120 · 8,870 G · 37 Gems |
| Regular (10 levels/day, 2 missions, 3 ads) | L10 · 570 G · 3 Gems | L70 · 4,280 G · 39 Gems | L300 · 18,290 G · 172 Gems |
| Hardcore (20 levels/day, 3 missions, 3 ads) | L20 · 1,025 G · 8 Gems | L140 · 7,525 G · 54 Gems | L600 · 32,240 G · 247 Gems |

Pacing checks enforced by tests: first Gold purchase (400) within 2 days; the Gold catalogue (5,400) not bought out before day 10 but reachable inside 30 days for a casual player; casual players earn < 2 Gems/day without ads; premium cosmetics (415 Gems) take weeks.

**Known balance risk:** after the finite cosmetic catalogue is owned, only boosters, lives and continues drain Gold, so engaged players will accumulate a surplus. Knobs, in order of preference: lower `ECONOMY.legacyRewardGoldPerUnit` (missions/milestones/achievements), lower `ECONOMY.level.*`, add new Gold sinks (new cosmetics). Real telemetry is needed to tune this; the numbers above are a model, not measured player behaviour.

## Not done / next
- Golden Bonus Cells (in-level Gold pickups) from the master prompt are **not** implemented.
- Currency values are still client-side: device-clock changes affect the daily reward and local ad caps. Fine for soft currencies; Gems that can be bought (Phase 6) must be verified server-side.
- No Gem→Gold or real-money conversion exists yet.
