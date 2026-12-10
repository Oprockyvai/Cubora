# Block Clash — Project Audit & Release Readiness

## 1. Architecture Summary
- **Active Web/Mobile Runtime**: React 19 + TypeScript + Vite (`src/`) with D3 ambient dust overlay (`HomeDustOverlay.tsx`), procedural Web Audio synthesizer (`src/utils/audio.ts`), and responsive mobile-first + desktop CSS design system (`src/styles/cubora.css`).
- **Offline Storage**: LocalStorage keys preserved with backward compatibility (`cb2`, `qbp`, `qbl`, `qbc`, `qbm`, `qbrv`, `bc_tut_seen`, `cb_resume_v1`, `cubora.adGems`, `cubora.adLives`, and `cubora.cloud` when cloud save is active).
- **Preserved Game Modes**:
  1. `level` (Levels): 4 cycling themed realms (`Crystal Valley`, `Cloud City`, `Volcano`, `Abyss`) with selectable map view (`All Realms` or individual realm), procedural goals (`score`, `lines`, `item`, `color`, `combo`), move limit, 1–3 star ratings, Gold on first clear and on star improvements (Gems only for world finales); authored Hard levels with crates and ice.
  2. `timer` (Timer Rush): 90s / 3m / 5m countdowns with +2s bonus per cleared line and -5s + 3-row emergency clear when out of moves.
  3. `classic` (Classic Endless): 8x8 endless placement with adaptive piece complexity scaling as score rises, 5-life regeneration (15 min per life, Level mode), 100-Gold continue, local top-10 leaderboard.

## 2. Offline & Privacy Posture
- Gameplay works offline and needs no account. Progress, settings, themes, Gold/Gems and purchase records are stored on-device.
- The Android shell shows optional rewarded ads and game-over interstitials (AdMob + Unity mediation, UMP consent, see `lib/core/ads_service.dart`). No other analytics SDKs. Interstitials are skipped with Remove Ads or VIP.
- Optional anonymous Cloud save (`src/utils/cloudSync.ts`): anonymous account + recovery code; the cloud copy holds the keys `cb2` (save incl. balances and purchase history), `qbp`, `qbrv`, `qbc`. Active when `VITE_CLOUD_API` is set at build time and the player turns it on.
- Optional Google Account Sign-In (`src/components/AccountSettingsSection.tsx`, `src/utils/firebaseAccount.ts`): Firebase Authentication + Cloud Firestore backup when a player chooses "Continue with Google" in Settings.
- Optional QUARK link: after the player enters a link code, the backend sends QUARK an anonymous player ID and the level. The app never talks to QUARK directly and never holds QUARK secrets.
- Purchases: Google Play Billing; with `BILLING_VERIFY_URL` the app sends product ID, purchase token and order ID to the verification backend (`PLAY_BILLING_SETUP.md`). Release builds sell nothing when `BILLING_VERIFY_URL` is empty.
- See `AUDIT_REPORT.md` for the initial Phase 0 audit.

## 3. Release Verification Checklist
1. Build production web bundle: `npm run build` (`dist/`).
2. Sync offline Android WebView bundle: `npm run build:android` (generates self-contained `assets/game/index.html` + `assets/game/img/*` + `assets/game/logo.png` for Flutter `loadFlutterAsset`).
3. Run pure logic unit tests: `npm test`.
4. Run TypeScript & ESLint verification: `npm run lint`.
5. Build signed Android `.aab` via Flutter SDK (`flutter build appbundle --release`):
   - Use updated `store/play_icon_512.png` (512x512) and `store/feature_graphic_1024x500.png` (1024x500).
   - Ensure release keystore + `key.properties` remain outside version control.
   - Verify target API level matches current Google Play Console policy (`>= API 35/36`) and test physical portrait ergonomics (`360px–430px`), audio pause on backgrounding, and back-button Pause/Exit flow.
