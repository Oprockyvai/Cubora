# Block Clash — PLAY_BILLING_SETUP.md (Phase 6)

> **Status: billing is built but purchase verification is NOT production-complete.**
> A release build sells nothing until you configure a verification backend (section 4). Debug/profile
> builds use an insecure test adapter and label the shop "TEST STORE". Nothing here has been run
> against real Google Play: the Flutter side was checked against the real `in_app_purchase` source but
> **not compiled** (no Flutter SDK where it was written).

## 1. What exists
| Piece | File | Verified how |
|---|---|---|
| Product ids, message parsing, grant key, entitlement rules | `lib/core/billing_policy.dart` | `dart analyze` clean; 10 Dart tests passed |
| Verification adapters (Backend / Dev test / Unconfigured) | `lib/core/purchase_verifier.dart` | `dart analyze` clean; 7 Dart tests passed |
| Play Billing orchestration | `lib/core/billing_service.dart` | API signatures compared with `in_app_purchase` 3.3.1 / `in_app_purchase_android` 0.5.5 source; **not compiled** |
| Interstitial suppression | `lib/core/ads_service.dart`, `lib/ui/game_screen.dart` | **not compiled** |
| Web side: catalogue, idempotent grants, refunds, VIP daily claim | `src/data/products.ts`, `src/utils/purchases.ts` | unit tests |
| Web bridge + Shop screen | `src/utils/billingBridge.ts`, `src/components/ShopPage.tsx` | unit tests + headless-browser run against a test store |

## 2. Products (create these in Play Console → Monetize)
Naming: `blockclash_<what>_<size or period>`. Prices are set only in Play Console; the game never hard-codes one.

| Product id | Type | Grants |
|---|---|---|
| `blockclash_gold_small` | Managed product (consumable) | 1,500 Gold |
| `blockclash_gems_small` | Managed product (consumable) | 60 Gems |
| `blockclash_gems_medium` | Managed product (consumable) | 180 Gems |
| `blockclash_gems_large` | Managed product (consumable) | 450 Gems |
| `blockclash_remove_ads` | Managed product (one-time) | No full-screen ads (rewarded ads stay optional) |
| `blockclash_vip_monthly` | Subscription, 1 base plan, no offers yet | VIP: no full-screen ads + 100 Gold per day |
| `blockclash_vip_yearly` | Subscription, 1 base plan, no offers yet | same |

Amounts live in `src/data/products.ts`; kinds and ids are checked against the Dart catalogue by a test.
Subscriptions with several offers return one listing per offer; the game uses the first, so start with one base plan and no offers, or change `_refreshProducts`.
VIP promises only what is implemented: no interstitials and the daily Gold claim. Add a perk to `VIP_BENEFITS` only after it works.

## 3. Play Console steps
1. Upload a build that declares the Billing permission: `scripts/configure-android-ci.mjs` now adds `com.android.vending.BILLING` to the manifest explicitly. Confirm it in the merged manifest of the first build.
2. Create the 7 products above and activate them.
3. Add **License testers** (Settings → License testing) and use an internal-testing track; real money is never charged to testers.
4. Declare: IAP present, subscription details, **Data Safety → Purchase history** if a backend receives purchase tokens, and update the privacy policy.
5. Minimum Android version: the `in_app_purchase` README lists Android SDK 24+, the plugin's Gradle file sets 23, and current Flutter's own default `minSdk` is already 24. The CI script keeps `max(Flutter default, 23)`. Check the final value in the generated `android/app/build.gradle` and in Play Console's device catalog.
6. Dependencies were added to `pubspec.yaml` (`in_app_purchase`, `in_app_purchase_android`, `shared_preferences`, `url_launcher`). The newest `in_app_purchase` needs Flutter 3.44+ (Dart 3.12+). Run `flutter pub get`, commit the generated `pubspec.lock`, then `flutter analyze`.

## 4. Purchase verification (the part still to do)
Currency lives in the game save on the device, so the device must never be the only judge of a paid purchase.

- **Production:** build with `--dart-define=BILLING_VERIFY_URL=https://your.backend/verify` (Codemagic env var `BILLING_VERIFY_URL`). The app POSTs
  `{"productId","purchaseToken","orderId","packageName","kind"}` and grants only when the backend answers `200` with
  `{"verified":true,"productId":"<same id>","orderId":"...","active":true,"expiresAtMs":<int, subscriptions only>}`.
  The backend must check the token with the **Google Play Developer API** (`purchases.products.get` / `purchases.subscriptionsv2.get`), keep its service-account key server-side, remember used tokens, and return the combined VIP expiry.
- **Release build without that URL:** `UnconfiguredVerifier` — the shop shows "Purchases are not available in this build yet" and nothing is granted.
- **Debug/profile build without it:** `DevTestVerifier` accepts any purchase of a known product. Never ship such a build to real players.
- `cubora-backend` (Cloudflare Worker) was not available, so the verify endpoint is **not implemented**. Needed there: the verify route, and Real-time Developer Notifications for refunds/chargebacks (the page already handles `__cuboraRevoke`, which takes back unspent currency, but nothing triggers it yet).

## 5. How grants stay safe
1. Play purchase → `BillingService` → verifier → only `verified` continues.
2. Remove Ads / VIP: stored natively (`SharedPreferences`), refreshed by `restorePurchases`; ads are suppressed natively, so editing the web page's storage cannot bring them back or take them away.
3. Gold/Gem packs: native hands `{key, productId}` to the page, the page applies it **once** (`iap:<key>` grant key + purchase history), saves, and only then sends `b:ack:<key>`; native then consumes the purchase. A crash in between makes Google redeliver it and the duplicate is ignored (unit-tested, also re-tested in a browser).
4. A rejected or unreachable-backend purchase is never completed, so Google redelivers it later (and refunds unacknowledged purchases after 3 days).

## 6. Test matrix (run on a real device with a license tester)
| Case | Expected |
|---|---|
| Buy each pack | Balance rises once; history row "Delivered"; ledger line `purchase:<id>` |
| Cancel the Play sheet | No change, button re-enabled |
| Payment pending (slow payment method) | Banner "Payment pending"; granted only after it clears |
| Kill the app right after paying | Next launch: delivered exactly once |
| Same purchase redelivered | No second grant |
| Buy Remove Ads | Interstitials stop at once; rewarded ads still offered |
| Subscribe to VIP | Active until date shown; daily Gold claim works once per day |
| Reinstall / second phone → Restore purchases | Remove Ads and VIP return; packs are not re-granted |
| Cancel VIP in Play | Stays active until period end, then ads return |
| Refund Remove Ads | After the next restore it is removed (needs store reachable) |
| Offline | Shop says it needs a connection; game and saved entitlements keep working |
| Release build, no `BILLING_VERIFY_URL` | Shop sells nothing |

## 7. Not done
- Verification backend, refund/chargeback notifications (RTDN).
- Billing period and localized subscription details beyond the Play price string (the card shows "per month/year" from the product definition).
- Starter bundle, Gold packs beyond the one small pack, Gem bonus tiers, offers/trials.
- Compiling and running the Flutter side; real Play test purchases.
