# Block Clash — AUDIT_REPORT.md (Phase 0)

Audit date: 2026-12-03 · Source: `Cubora-main.zip` (149 files) · Method: read source, ran the available commands, no source edits made.

## 0. Scope and honesty notes

**Read in full:** `package.json`, `pubspec.yaml`, `vite.config.ts`, `tsconfig.json`, `eslint.config.js`, `codemagic.yaml`, both `scripts/*.mjs`, `src/data/maps.ts`, `src/utils/levelLogic.ts`, `src/utils/storage.ts`, `src/utils/adsBridge.ts`, `src/types/game.ts`, all of `lib/core/*`, `lib/ui/game_screen.dart`, `lib/main.dart`, `store/play_console_answers.md`, `store/privacy_policy.html`, `docs/AUDIT.md`, `README.md`.

**Read in part (targeted ranges/greps only):** `src/App.tsx` (2805 lines), `src/data/constants.ts`, `src/utils/progressionManager.ts`, `src/utils/cloudSync.ts`, `src/components/*`, `src/styles/cubora.css`.

**NOT verified (do not treat as audited):**
- Android project files — **`android/` is not in the repo** (see §3). Manifest, permissions, Gradle, targetSdk could not be inspected.
- `flutter analyze`, `flutter test`, `flutter build` — Flutter/Dart are not installed in this environment. Not run.
- Any real-device behaviour (FPS, frame pacing, memory, battery, thermals). All performance notes below are static-code evidence only.
- The separate `cubora-backend` (Cloudflare Worker) — not supplied.
- Exact daily-login reward amounts, full achievement list, board clear/combo internals in `GameBoardView.tsx` and `App.tsx` — partially read.

## 1. Verified architecture

| Layer | Verified fact |
|---|---|
| Game runtime | React 19 + TypeScript + Vite 6 under `src/`; Tailwind 4 plugin present; D3 used in one place (dust overlay); Web Audio synth in `src/utils/audio.ts`. |
| Packaging | `npm run build:android` → `scripts/sync-android-assets.mjs` runs `vite build --mode android`, inlines CSS, bundles JS as one IIFE via esbuild, writes `assets/game/index.html`, copies `public/img/*` + `logo.png` to `assets/game/`. |
| Shell | Flutter app (`lib/`) hosts the bundle in `webview_flutter` (Android). JS↔native via one channel `CuboraBridge`. Navigation locked to `file:`/`about:`. Portrait only, edge-to-edge. |
| Ads | `google_mobile_ads ^9.2.0` + `gma_mediation_unity ^1.11.1`. Rewarded + interstitial only. UMP consent + privacy-options entry. |
| CI | `codemagic.yaml`: two workflows (debug/test AAB, signed Play AAB). Runs `npm install`, tests, lint, build, build:android, `flutter test`, then **`flutter create` if `android/` is missing**, then `scripts/configure-android-ci.mjs` patches manifest/Gradle. |
| Billing | **None.** `pubspec.yaml` has no `in_app_purchase`. `store/play_console_answers.md` says "In-app purchases: None". |
| Cloud | Optional anonymous cloud save (`cloudSync.ts`) + QUARK link UI. **Enabled in both Codemagic workflows** via `CLOUD_API_URL=https://cubora-backend.skrifathr.workers.dev`. |

## 2. Current features — exact behaviour

**Modes (confirmed):** `level`, `timer` (90s/3m/5m, +2s per cleared line), `classic` (endless, score-based piece complexity). Board is 8×8; tray of 3 pieces; 33 shapes, average 3.82 cells.

**Maps (confirmed):** `THEMED_MAPS` = Crystal Valley 1–17, Cloud City 18–38, Volcano 39–60, Abyss 61–83 (17/21/22/23 nodes = 83).
**Correction to the prompt's assumption:** the game does **not** stop at 83. `levelLogic.worldCount` uses `WORLDS[g % 4]` and `LevelMap.tsx:296` uses `THEMED_MAPS[g % 4]`, so level 84+ re-uses Crystal Valley's layout and the map keeps adding sections. README calls this "infinite procedural level journey". → Open decision D1.

**Level generation (`makeLevel(n)`) — pure formula, no authored data:**
- Goal type = `['score','lines','item','color','item','combo'][(n-1)%6]` → over 1–83: item 28, score 14, lines 14, color 14, combo 13.
- Moves = `18 + floor(n/2)`, minus 4 when `n % 10 === 5`.
- Pre-filled cells = `min(14, floor(n/2))` (capped at 14 from level 28).
- Targets: score `moves×(4+min(n,40)×0.2)`, lines `2+floor(n/3)`, **color `5+2n`**, item `min(12, 3+floor(n/4))`, combo `min(5, 2+floor(n/10))`.
- Stars: 1/2/3 at `moves×5 / ×8 / ×12` score.
- `LevelDef` has **no** difficulty flag, obstacle, frozen cell, modifier or hard metadata. None exists anywhere in `src/`. The only "harder" signal is the `n%10===5` move trim (levels 5, 15, …, 75), which is not an authored Hard system.

### 2.1 🔴 Critical defect found: colour-goal levels are practically unwinnable

Colour levels count only blocks of the target colour from normally placed pieces (`App.tsx:1420-1425`). Piece colour is uniformly random (`createRandomPiece`: `k = floor(rng()*6)`, no bias towards the goal colour). Power-ups do not add to the counter.
Monte-Carlo (20,000 runs per level, **upper bound** — assumes every move places a piece and the board never dead-ends):

| Level | Target | Moves | Mean reached | P(reach target) ≤ |
|---|---|---|---|---|
| 4 | 13 | 20 | 13.2 | 50.1% |
| 10 | 25 | 23 | 15.2 | 11.7% |
| 16 | 37 | 26 | 17.2 | 1.6% |
| 22 | 49 | 29 | 19.2 | 0.17% |
| 28+ | 61+ | 32+ | 21+ | ≈0% |
| 82 | 169 | 59 | 39.1 | 0.00% |

Every 6th level (14 of 83) is affected. Combined with lives (5, 15-min regen, 20 gems to buy) this pushes players towards paying/watching ads to pass — the opposite of the product rule "never force money/ads to pass a level". **Fix belongs in Phase 1** (script: `/tmp/colormc.ts` approach; will become a permanent test).

**Economy (gems only — verified from source):**
- No Gold/coin wallet exists. `st.coinsEarned` is a misnamed lifetime stat that actually counts gems (`Pages.tsx:170` labels it "Gems earned"). "Gold coin" in `constants.ts` is a collectible *item* (`ITEMS`), not a currency.
- Sources: first 3-star on a level +2; win-streak bonus gems; combo bonus gems; level-up (10–15); score milestones (5/10/18/30/50); achievements (5–30 each; 18 defined in `ACHIEVEMENTS`, README says 10); daily missions; daily login (7-day cycle, amounts not itemised yet); rewarded ad +5 gems (`AD_GEMS_REWARD`), cap 5 rewards/day (`AD_GEMS_DAILY_CAP`) = up to 25 gems/day via ads.
- Sinks: life 20 gems (`LIFE_GEM_COST`), board revive 10 gems (hard-coded literal `10` in `App.tsx:1925-1929` and `Modals.tsx:701`), power-up refill 8–28, themes 0–140, block skins 0–95, effects 0–70, sound packs 0–70.
- Lives: `MAX_LIVES=5`, `LIFE_REGEN_MS=15 min`; lives apply to Level mode only.
- Gem balance mutation sites (all client-side `setCb`): `App.tsx` lines ~1129, 1378, 1916, 1929, 1951, 2001, 2386, 2411; `progressionManager.ts` ~97, 405, 430; `powerUpManager.ts:142`. No ledger, no central economy config (values spread over `constants.ts`, `progressionManager.ts`, `adsBridge.ts`, and literals).
- localStorage keys: `cb2` (main save, `v:2`), `qbp` (progress), `qbl` (lives), `qbc` (classic best), `qbm` (legacy mute), `qbrv` (last revealed level), `bc_tut_seen`, `cb_resume_v1`, `cubora.adGems`, `cubora.adLives`, plus cloud-link keys (not enumerated). `migrateSaveStatePayload` preserves `gems` and spreads unknown fields (`...o`), so adding fields is migration-safe.

**Ads (confirmed):**
- Rewarded placements: revive after loss (`handleContinueWithAd`), gems (`PowerUpModal`), life when out of lives (`Modals.tsx:852`).
- Interstitial: only `notifyGameOverForInterstitial()` from `onOverPlay` (`App.tsx:2730`), i.e. game-over → replay. Native policy (`InterstitialPolicy`): every 3rd opportunity, minimum 120 s after any full-screen ad. No banner/native ads.
- Test/live: `ADS_TEST` defaults to `true`; live unit IDs and AdMob app ID are baked in as defaults (not secrets, but they are real production IDs in source). `ADS_CHILD_DIRECTED` default `false`.
- Reward trust: reward is granted in JS after the native bridge reports `rewarded`; no server-side verification.

**Icons / emoji (confirmed):** `Icons.tsx` (1163 lines) is already a custom SVG system and screens use it. A Unicode scan of all `src/**/*.ts(x)` + `index.html` found **only 3** symbol characters: `★` (toast text, `App.tsx:1104`), `↗` (`LevelMap.tsx:1410`), `✓` (`CloudSaveSection.tsx:358`). **Correction to the prompt's assumption:** there is no widespread emoji problem; Part 8 shrinks to replacing these 3 + drawing new Gold/Gem/Hard-badge art. (Rendered-screenshot check of every screen is still pending.)

## 3. Gaps, contradictions and risks

**G1 — `android/` directory is missing.** CI regenerates it with `flutter create` every build; manifest/Gradle are patched by regex in `configure-android-ci.mjs`. Consequences: no reviewable manifest, no committed `pubspec.lock`, billing permission/dependency changes must go through the patch script, and versions drift per build.

**G2 — `package-lock.json` is out of sync with `package.json`.** `npm ci` fails (`d3`, `@types/d3` and ~30 d3 sub-packages missing from the lock). `bun.lock` also exists. CI uses `npm install`, which hides the problem. Two lockfiles = two sources of truth.

**G3 — Baseline `npm run lint` FAILS** (and so would both CI workflows, which run it): `tsc` TS6133 unused `React` import (`CloudSaveSection.tsx:1`) and ESLint `react-hooks/rules-of-hooks` — `useCloudCopy` called inside a callback (`CloudSaveSection.tsx:223`; it is a non-hook function named like a hook).

**G4 — Committed `assets/game/index.html` is stale.** Committed file 948,657 B; fresh `build:android` output 596,923 B; contents differ and the committed bundle contains none of the ads bridge (`__cuboraAdState`: 0 hits) or cloud-save strings. Shipping it without re-running `build:android` would ship a game with no ad buttons. Generated `assets/game/img/*`, `public/img/*` are duplicated copies.

**G5 — Docs contradict the code.** `docs/AUDIT.md` says "zero ads, zero analytics, zero network calls"; the code has AdMob/Unity and a cloud-sync client. `store/privacy_policy.html` says the game "does not send your progress anywhere" and lists `support@example.com` (placeholder). Both Codemagic workflows enable the cloud backend, which needs `privacy_policy_cloud.html` + extra Data Safety answers per `play_console_answers.md`. README says continue costs 10 gems and "infinite" levels; AUDIT.md says "+2 gems first 3-star" (true) but "zero ads" (false).

**G6 — Missing build dependency declaration.** `sync-android-assets.mjs` imports `esbuild` directly but it is not in `package.json` (works only through Vite's transitive dependency).

**G7 — Client-side authority over currency.** All balances, daily rewards (device clock via `getTodayKey()`) and ad caps (`localStorage`) are client-controlled → clock-change and storage-edit exploits. Acceptable for soft gems today; **not acceptable for paid entitlements** (see §6).

**G8 — Dead assets.** `src/assets/images/*` (8.2 MB, 10 JPGs) and `public/assets/aistudio/*` are not referenced by any source file. `store/screenshots` is 6.4 MB (not shipped in the app).

**G9 — Tests.** 9 TS test files / 48 tests, all passing (pure logic only). 2 Dart test files exist (not run here). Missing: level data/hard-level tests, economy/ledger tests, ad-bridge reward tests, billing tests, UI/responsive tests, emoji lint.

**G10 — Docs for store.** `play_console_answers.md` states "In-app purchases: None" and will need rewriting with billing.

## 4. Performance bottlenecks (static evidence only — no device profiling done)

- `App.tsx` is a single 2805-line file; by grep it contains 54 `useState`, 23 `useRef`, 13 `useEffect` and 38 `useCallback` references; `LevelMap.tsx` 1419 lines + `ProceduralWorldCanvas.tsx` 1162 lines render the map.
- CSS: 111 `box-shadow` rules, 91 `@keyframes`, 1 `backdrop-filter`, 1 blur filter, 8 `will-change` — candidates for adaptive quality tiers.
- 12 `requestAnimationFrame` uses vs 5 `cancelAnimationFrame` — cleanup coverage needs a per-site check.
- `visibilitychange` + `__cuboraPause/__cuboraResume` exist (good lifecycle base). Canvas DPR is capped at 1.5 (good).
- No frame-time monitor, no quality tiers, no refresh-rate handling.
- Bundle: JS 495 kB (150 kB gzip), CSS 103 kB; inlined Android HTML ≈ 583 KB; WebP world art ≈ 90–150 KB each.
- Vite warns that `./img/world*.webp` "didn't resolve at build time" — they are runtime relative URLs (works only because files are copied to `assets/game/img/`).

## 5. Compatibility risks for planned changes

1. Adding fields to `SaveState` is safe (spread merge), but `gems` must keep its exact numeric meaning → becomes the premium Gems balance; Gold starts at 0 (no conversion).
2. Level IDs/stars (`qbp: {u, s}`) must not change shape. Hard metadata must live in a separate config keyed by level number.
3. Level 84+ cycles worlds — hard-level config needs a rule for repeats (D1).
4. `makeLevel` rebalancing changes difficulty of levels already unlocked, never IDs.
5. Cloud save copies `gems` to a backend; economy migration must be applied to restored cloud copies too.
6. Any new network feature (billing verification) must not block offline start.

## 6. Monetization / billing gaps

- No Play Billing, no product catalogue, no entitlement store, no restore flow, no remove-ads, no VIP.
- No server-side purchase verification exists; the only backend (`cubora-backend`) was not provided. Production-grade verification requires a backend with Google Play Developer API credentials (kept server-side only).
- Ad gating: nothing checks entitlements yet (no "ads removed" state).
- Play Console / Data Safety / privacy docs must be updated for IAP (G10).

## 7. Recommended sequence (same phases as the master prompt, with fixes first)

0. **Phase 0.5 (hygiene, no gameplay change):** fix lint (G3), reconcile lockfiles (G2), declare `esbuild` (G6), rebuild/stop committing stale bundle (G4), correct docs/policy contradictions (G5).
1. **Phase 1:** authored difficulty config + **colour-goal fix (§2.1)** + hard badges/intro + tests.
2. Phase 2 modifiers → Phase 3 economy (Gold/Gems + ledger + central config) → Phase 4 visual (small icon work + Gold/Gem/Hard art) → Phase 5 performance (measure first) → Phase 6 monetization/billing → Phase 7 QA/release.

## 8. Commands actually run and real results

| Command | Result |
|---|---|
| `npm ci` | **FAILED** — lockfile out of sync (d3 packages missing). |
| `npm install --no-audit --no-fund` | OK — 259 packages added. (Original lockfile saved; working tree otherwise untouched.) |
| `npx tsc --noEmit` | **FAILED** — 1 error: `CloudSaveSection.tsx(1,8) TS6133`. |
| `npx eslint .` | **FAILED** — 1 error: `rules-of-hooks` at `CloudSaveSection.tsx:223`. |
| `npm run lint` | **FAILED** (stops at tsc). |
| `npx --yes tsx --test src/utils/*.test.ts` | **PASS** — 48 tests, 0 fail. |
| `npm run build` | OK — JS 495.08 kB, CSS 102.83 kB; 4 "didn't resolve at build time" warnings for `./img/world*.webp`. |
| `npm run build:android` | OK — wrote 596,923 B bundle + 5 images; **differs from the committed bundle** (restored the committed file afterwards so the tree is unchanged). |
| `flutter analyze` / `flutter test` / `flutter build appbundle` | **NOT RUN** — Flutter SDK not installed here. Developer commands: `flutter pub get && flutter analyze && flutter test` then `flutter build appbundle --release --dart-define=ADS_TEST=true`. |
| Level table (`makeLevel(1..83)`) and colour Monte-Carlo | Run with `tsx` helper scripts in `/tmp` (results in §2, §2.1). |
