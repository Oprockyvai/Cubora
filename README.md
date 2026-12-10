# Block Clash — Tactile Block Puzzle

Block Clash is an 8x8 block puzzle game: React 19 + TypeScript + Vite in `src/`, wrapped in a Flutter WebView for Android (`lib/`).
**Gameplay works offline.** Everything below that touches the network is optional and listed in "What uses the network".

## Game modes
- **Levels**: an endless journey through four themed realms (`Crystal Valley`, `Cloud City`, `Volcano`, `Abyss`, 83 levels per cycle), five goal types, limited moves, 1–3 stars. Hard levels (9, 17, 24, 30, 38, 46, 53, 60, 69, 76, 83 and each repeat) add crates and, from level 24, ice cells.
- **Timer**: 90 s / 3 min / 5 min rush; clearing lines adds +2 s.
- **Classic**: endless 8x8 play with rising difficulty and no lives. Lives (5, one regenerates every 15 minutes) apply to Level mode only.

## Currencies
- **Gold** is the common currency (levels, daily login, missions, achievements). It buys boosters, extra lives (200), continues (100) and standard cosmetics.
- **Gems** are rare (world finales, a few achievements, day-7 login, a capped rewarded ad, 1 Gem per view and 3 per day). They buy premium cosmetics. Nothing requires Gems to progress.
- All values live in `src/data/economy.ts`; see `ECONOMY_DESIGN.md`.

## What uses the network (all optional)
| Feature | What is sent | When |
|---|---|---|
| Ads (AdMob with Unity Ads mediation, UMP consent) | what the ad SDKs collect under their own policies | when an ad is requested or shown |
| Cloud save | a copy of your save under an anonymous account (random ID + recovery code, no email) | only if the build has `CLOUD_API_URL` set and the player turns it on |
| Google Sign-In (Firebase Auth + Firestore) | Google profile (`uid`, email, display name, photo URL) and optional game backup | only if the player chooses "Continue with Google" in Settings |
| QUARK link | an anonymous player ID and the level, sent by our backend, never by the app | only after the player enters a QUARK link code |
| Purchases (Google Play Billing) | payment is handled by Google Play; with a verification backend the app sends the product ID, purchase token and order ID to it | only when buying or restoring; release builds sell nothing until a verification URL is set (`PLAY_BILLING_SETUP.md`) |

QUARK secrets (`QUARK_APP_ID`, `QUARK_APP_SECRET`) exist only on the backend, never in the app or its build settings.

## Commands
- `npm run dev` — local dev server (port 3000)
- `npm run build` — production web bundle (`dist/`)
- `npm run build:android` — single-file offline bundle into `assets/game/` for the Flutter WebView
- `npm run lint` — TypeScript + ESLint
- `npm test` — game logic tests (`npx --yes tsx --test src/utils/*.test.ts src/utils/modifiers/*.test.ts`)
- `flutter pub get && flutter analyze && flutter test` — Android shell (needs the Flutter SDK)

## Optional cloud save and QUARK
Deploy the separate `cubora-backend` project and set `CLOUD_API_URL` in `codemagic.yaml` to its https URL (both Codemagic workflows currently point to `https://cubora-backend.skrifathr.workers.dev`). Leave it empty to ship a build without the anonymous cloud save / QUARK UI. The QUARK card appears only when the backend reports QUARK as enabled. When cloud or Google sign-in features are enabled, publish `store/privacy_policy_cloud.html` and update Play Data Safety (`store/play_console_answers.md`).

## More documentation
`AUDIT_REPORT.md` (audit), `IMPLEMENTATION_PLAN.md` (status), `ECONOMY_DESIGN.md`, `PERFORMANCE_REPORT.md`, `PLAY_BILLING_SETUP.md`, `docs/AUDIT.md`, `store/play_console_answers.md`.
