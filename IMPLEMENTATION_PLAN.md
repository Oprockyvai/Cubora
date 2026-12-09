# Block Clash — IMPLEMENTATION_PLAN.md

Based on `AUDIT_REPORT.md`. Nothing below has been implemented yet. Locked product rules from the master prompt stay unchanged (block puzzle, 3 modes, 4 worlds, level map, offline-first, progress preserved, no pay-to-win, no copied Candy Crush assets).

## Status (updated)
- **Phase 0.5 hygiene: done** (lint passes, `npm ci` works, esbuild declared, docs corrected, bundle regenerated). Still open: privacy-policy contact email, `bun.lock` removal, cloud-save on/off (D3).
- **Phase 1 level system: mostly done** — Hard config, colour-goal fix, map badge, Hard intro panel, tests. Open: bot-based difficulty calibration (current colour-level numbers are an upper bound).
- **Phase 2 modifiers: Crate + Ice done.** Crate: 2-4 per Hard level, wooden = 1 hit, steel = 2 hits, power-ups destroy them. Ice (from level 24): empty cell that can't be filled, melts when a line clears next to it, power-ups don't affect it. Both verified end-to-end in a browser (row clear -> crate hit -> ice melt). Not started: Target cells, Key & Lock, Combo challenge, Bomb countdown.
- **Phase 3 economy: done** (Gold + Gems, wallet + ledger, save v3 migration, Gold/Gems prices, wallet HUD, wallet history, `ECONOMY_DESIGN.md` with simulation). Not done: Golden Bonus Cells, server-side verification, balance tuning on real player data.
- **Phase 4 visual: partly done.** The only 3 symbol characters are now SVG icons and a test (`noEmoji.test.ts`) keeps emoji/symbols out; original Gold coin added; automated layout audit of Home, Missions, Awards, Collection, Stats, Daily and Level Map at 360/390/430 px found and fixed 3 real issues (wallet pill squeezing the profile pill, Stats milestone strip overflowing, XP bar overflowing). Not audited yet: in-game screen, Win/Fail/Tools modals, Settings, Profile, and no pixel-level polish pass or real-device check.
- **Phase 5 performance: tooling done, device numbers missing.** Quality tiers + auto downgrade + Settings control + dev frame meter are in (`PERFORMANCE_REPORT.md`); sandbox measurements only (animation counts, particle counts, auto-downgrade test). No real-device FPS yet and map DOM windowing (~7,500 nodes) is not done.
- **Phase 6 monetization: built, NOT production-complete.** Shop, Gold/Gem packs, Remove Ads, VIP (no interstitials + daily Gold), restore, purchase history, idempotent grants/refund handling, native entitlements. Pure Dart logic verified with the real Dart SDK; the Flutter billing service was checked against the real plugin source but **not compiled**, and there is **no verification backend** (release builds sell nothing until `BILLING_VERIFY_URL` is set). See `PLAY_BILLING_SETUP.md`.
- **Phase 7 QA/release: checklist written, gates partly run.** `RELEASE_CHECKLIST.md` lists what ran in the sandbox and what must still pass (Flutter analyze/test/build, device tests, real purchases, privacy policy contact, rollout and rollback plans). Also added a sample Play verification Worker in `backend/play-verify-worker/` (10 tests; never run against the real Google API).

## Decisions needed before coding

| # | Question | Why it matters | Default if you say "your call" |
|---|---|---|---|
| D1 | Levels beyond 83: keep the endless world cycle, or cap at 83? | "2–3 Hard per world" must hold on every repeat. | Keep cycling; Hard levels repeat at the same offsets in each cycle (per-world offsets stored in one config). |
| D2 | Approve fixing colour-goal levels (§2.1 of the audit)? | Levels 16+ of that type are ≈0–2% winnable today. | Yes: bias tray colours towards the goal colour and cap targets so a normal player wins ≥85% of normal levels (verified by simulation test). |
| D3 | Publish with cloud save ON (current Codemagic setting) or OFF? | Decides which privacy policy + Data Safety answers are correct. | Keep code, set `CLOUD_API_URL` empty until backend access is confirmed; update docs either way. |
| D4 | Do you have the `cubora-backend` repo / can I design a purchase-verify endpoint for it? | Paid entitlements must be verified server-side (Play Developer API). | Build billing with a clearly marked dev/test adapter; production verification marked **incomplete**. |
| D5 | Commit an `android/` folder (generated + patched), or keep the CI bootstrap? | Billing + manifest changes are safer if reviewable. | Commit it after the first successful Flutter build on your machine/CI. |

## Phase 0.5 — Hygiene (no gameplay change)
- `src/components/CloudSaveSection.tsx`: remove unused `React` import; rename `useCloudCopy` (in `cloudSync.ts`) to a non-hook name → lint passes.
- `package.json`, `package-lock.json` (delete or regenerate), `bun.lock` (pick one lockfile): add `esbuild` to devDependencies; make `npm ci` work.
- `assets/game/index.html`: stop treating it as hand-edited; regenerate via `npm run build:android`; add a CI check that it matches the source build.
- `docs/AUDIT.md`, `README.md`, `store/privacy_policy*.html`, `store/play_console_answers.md`: correct the contradictions listed in audit G5/G10; replace `support@example.com` (needs your real contact).
- Delete or document unused `src/assets/images/*` and `public/assets/aistudio/*` (your call — nothing references them).

## Phase 1 — Level system
New: `src/data/levelConfig.ts` (single source of truth: per-world Hard list, difficulty tier, rules), `src/utils/levelDifficulty.ts`, tests `levelConfig.test.ts`, `levelSolvability.test.ts`.
Edit: `src/types/game.ts` (`LevelDef.difficulty`, optional `modifiers`), `src/utils/levelLogic.ts` (`makeLevel` reads config; colour-goal fix), `src/components/LevelMap.tsx` (Hard badge, preview panel entry), `src/components/Modals.tsx` (level preview + Hard intro), `src/components/Icons.tsx` (shield/crest Hard badge), `src/styles/cubora.css`.
**Proposed Hard levels (draft — final numbers set after solvability simulation):** Crystal Valley 9, 17 · Cloud City 24, 30, 38 · Volcano 46, 53, 60 · Abyss 69, 76, 83. No two adjacent; world finales are Hard; ≥5 easy levels between.
Compatibility: `qbp {u, s}` untouched; config keyed by level number only.

## Phase 2 — Gameplay modifiers
Introduce in order: Stone/Crate → Frozen Cells → Target/Golden cells → Key & Lock → Combo challenge → Bomb countdown (Hard only; max 2–3 per Hard level). New `src/utils/modifiers/*.ts` (pure, deterministic), board overlay in `GameBoardView.tsx`, one-screen tutorial per modifier in `TutorialModal.tsx`, `ResumeSnapshot` gets a versioned optional `modifiers` field (old snapshots stay valid). Each modifier gets unit tests + a solvability check.

## Phase 3 — Economy (Gold common, Gems rare)
New: `src/data/economy.ts` (every reward/cost/cap), `src/utils/wallet.ts` (earn/spend/ledger, idempotent grant ids), `ECONOMY_DESIGN.md` with 1/7/30-day simulation.
Edit: `SaveState` adds `gold`, `ledger` (bounded), `saveVersion: 3`; `storage.ts` migration keeps `gems` **exactly** as the premium Gems balance, `gold` starts at 0; replace every site listed in audit §2 (App.tsx ~1129, 1378, 1916, 1929, 1951, 2001, 2386, 2411; progressionManager; powerUpManager); rename misleading `coinsEarned` display via migration-safe alias; HUD + Shop show both currencies; fix hard-coded `10` revive cost.
Gems stay scarce: ad-for-gems cap re-evaluated (currently up to 25 gems/day) and clock/storage exploit notes documented.

## Phase 4 — Visual quality
Small icon scope (only 3 symbol characters found): replace `★` / `↗` / `✓` with SVG; add original Gold coin, Gem, Hard badge, heart, trophy etc. to `Icons.tsx`; polish screens listed in Part 9 one at a time with 360/390/430 px checks; add a Unicode/emoji lint test.

## Phase 5 — Performance (measure first)
Add a dev-only frame-time monitor; adaptive quality tiers (High/Balanced/Low) driving particle count, shadows, ambient canvas; audit the 12 rAF vs 5 cancel sites; reduce heavy box-shadow/blur on Low; map section windowing only if profiling shows need. `PERFORMANCE_REPORT.md` will contain only numbers actually measured on real devices (needs you to run the profiling build on a low-end and a 90 Hz phone).

## Phase 6 — Monetization
`pubspec.yaml` (+ `in_app_purchase`), `lib/core/billing_service.dart`, `lib/core/entitlements.dart`, bridge messages in `game_bridge.dart`/`game_screen.dart`, `src/utils/billingBridge.ts`, `src/data/products.ts`, `src/components/ShopPage.tsx`, `scripts/configure-android-ci.mjs` (billing permission via plugin merge), ad gating in `ads_service.dart` for Remove Ads/VIP, Dart + TS tests for idempotency, restore, expiry. Prices come only from Play Billing product details. `PLAY_BILLING_SETUP.md`. Verification adapter clearly labelled until D4 is resolved.

## Phase 7 — QA / release
Run everything available; `RELEASE_CHECKLIST.md`; update Data Safety, privacy policy, store listing for IAP; staged rollout + rollback plan. Flutter commands I cannot run here will be listed for you with exact expected outputs.

## Deliverables status
`AUDIT_REPORT.md` ✅ · `IMPLEMENTATION_PLAN.md` ✅ · `ECONOMY_DESIGN.md` (Phase 3) · `PLAY_BILLING_SETUP.md` (Phase 6) · `PERFORMANCE_REPORT.md` (Phase 5) · `RELEASE_CHECKLIST.md` (Phase 7).
- **QUARK link fixes (game side) done on 8 Dec:** pasted "ABCD-EFGH" codes now work (`cleanQuarkCode`), the card shows the real waiting period from `GET /v1/quark/campaign` (fails soft), README/AUDIT/privacy policies/Play answers brought in line with the code, `ADS_TEST` comments added. **Backend items B1-B6 not started: the backend zip was not provided.**
