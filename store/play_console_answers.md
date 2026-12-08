# Play Console — Suggested Answers (Block Clash)

Always verify every Play Console form question yourself before final submission.

## Store Settings
* App or game: **Game** — Category **Puzzle** — Free.

## App Content
| Section | Suggested Answer |
|---|---|
| Privacy policy | Host and link `store/privacy_policy.html` on a public HTTPS URL |
| Ads | **Yes, my app contains ads** (optional rewarded ads + occasional interstitials via AdMob with Unity Ads mediation) |
| App access | All functionality is available without sign-in or special access |
| Target audience | **13+** (or **18+**); choosing under-13 triggers Google Play Families policies |
| Content rating (IARC) | No violence, blood, sexual content, profanity, gambling, UGC, or location sharing -> Expected: **Everyone / PEGI 3** |
| News / COVID / Government / Financial / Health | **No** |

## Data Safety
* Does your app collect or share any user data types? **Yes** - collected/shared by the advertising SDKs (Google AdMob; Unity Ads through mediation), purpose: **Advertising or marketing** (and Analytics/Fraud prevention as declared by the SDKs).
  Declare at least: **Device or other IDs** (Advertising ID), **App activity -> App interactions**, **App info and performance -> Diagnostics**, **Approximate location** (derived from IP). Game data (scores, settings, profile, gems, progress) still stays only on the device.
  Re-check this list against the current "Google Mobile Ads SDK" and "Unity Ads" data disclosure guidance before submitting.
* Advertising ID declaration: **Yes** - used for advertising (the `com.google.android.gms.permission.AD_ID` permission is merged by the ads SDK).
* Target audience / Families: if the audience includes under-13s, ads must follow Google Play Families policy and `ADS_CHILD_DIRECTED` must be set to `true` in `codemagic.yaml`; the Unity dashboard child-directed setting must match.
* In-app purchases: **Yes** (once billing ships): consumable Gold/Gem packs, a non-consumable "Remove Ads", and VIP subscriptions (monthly/yearly). Products, review steps and the required Play Console declarations are in `PLAY_BILLING_SETUP.md`. Purchases are processed by Google Play. If a verification backend is used, the purchase token and product id are sent to it: declare **Purchase history** under Data Safety and mention it in the privacy policy.
* Special Android permissions: `INTERNET`, `ACCESS_NETWORK_STATE`, `AD_ID` (all used only by the ads SDKs).

## Android Release Build Notes
* Target SDK: Configure Android packaging (`targetSdk` >= 35 / current Google Play policy requirement) with an immutable upload keystore (`key.properties`) kept outside source control.
* Note on Web-Container Environment: In environments without Flutter/Android SDK installed, build the verified production web bundle via `npm run build` (`dist/`) and package the `.aab` using your local Android Studio / Capacitor / Flutter-Android SDK toolchain before uploading to Play Console.

## If you enable Cloud save (CLOUD_API_URL is set)
Only needed when the build was made with a backend URL. If `CLOUD_API_URL` stays empty, nothing below applies.

* **Privacy policy:** publish `store/privacy_policy_cloud.html` instead of `privacy_policy.html` (backend host already filled in).
* **App access:** still "all functionality available without sign-in" (Cloud save is optional).
* **Data Safety:** additionally declare as **Collected**, **not shared**, **optional** (users can choose), purpose **App functionality**, encrypted in transit **Yes**:
  * *Personal info -> User IDs* (the random account ID)
  * *App activity -> Other user-generated content / App interactions* (game progress copy)
  * Data deletion: **Yes, users can request deletion** (in-app Settings > Cloud save > Delete cloud data).
* **Data deletion / account deletion section (App content):** the app lets people create an (anonymous) account, so Play requires an in-app deletion path (done) **and** a web link: `https://cubora-backend.skrifathr.workers.dev/account-deletion`.
* Re-check the wording of every Data Safety question yourself before submitting.

### If the QUARK Network rewards link is also enabled (backend has QUARK_APP_ID / QUARK_APP_SECRET)
* **Data Safety:** the random player ID and game level are also **shared** with a third party (QUARK Network), purpose **App functionality** (reward payout), optional (only if the player connects). Mark "Shared: Yes" for *User IDs* and the game-progress data type.
* **Privacy policy:** already covered by `store/privacy_policy_cloud.html` (QUARK bullet).
* If rewards are paid for playing, read Google Play's current policy on rewards/incentives yourself before launch; I cannot verify this for you.
