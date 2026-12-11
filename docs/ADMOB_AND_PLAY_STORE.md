# Capital Boss — AdMob, UMP Privacy & Google Play Launch Guide

This document describes the production-ready monetization architecture, environment isolation, consent management (`UMP`), and remaining manual steps in **AdMob** and **Google Play Console** prior to store release.

---

## 1. Environment Isolation (`development` / `preview` / `production`)

Build-time configuration lives in [`scripts/admobConfig.js`](../scripts/admobConfig.js), [`app.config.js`](../app.config.js), and [`eas.json`](../eas.json); runtime configuration lives in [`src/config/ads.ts`](../src/config/ads.ts).

| Profile | `EXPO_PUBLIC_APP_ENV` | `EXPO_PUBLIC_ADMOB_TEST_MODE` | Effective Android App ID & Units | Behavior on Misconfiguration |
| :--- | :--- | :--- | :--- | :--- |
| `development` | `development` | `true` (enforced) | Google Test App ID & Test Units (`3940256099942544`) | Throws build error if `TEST_MODE=false` |
| `preview` (`.apk`) | `preview` | `true` (enforced) | Google Test App ID & Test Units (`3940256099942544`) | Throws build error if `TEST_MODE=false` |
| `production` (`.aab`) | `production` | `false` (enforced) | Real AdMob App ID & Real Units from EAS env | Aborts prebuild/EAS build immediately if any ID is missing, malformed, test-mode, duplicated, or mismatched |

### Important Safeguard
- `development` and `preview` **ignore production IDs even if they exist in local `.env`**, so local or internal test APKs never generate invalid real-ad traffic against your AdMob publisher account.
- Before running a `production` build on EAS, define the production Android variables in EAS Environment Variables (never committed to Git):

```bash
eas env:create --environment production --name EXPO_PUBLIC_ADMOB_ANDROID_APP_ID --value "ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY" --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_ADMOB_ANDROID_BANNER --value "ca-app-pub-XXXXXXXXXXXXXXXX/YYYYYYYYYY" --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_ADMOB_ANDROID_REWARDED --value "ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ" --visibility plaintext
```

*(Take the exact values from your private `.env` or Google AdMob console → Capital Boss.)*

*(If iOS AdMob units are added later, run `ADMOB_VALIDATE_PLATFORM=ios` or `EAS_BUILD_PLATFORM=all` with real iOS IDs.)*

---

## 2. Effective `AndroidManifest.xml` & Previous APK Crash Fixes

Both `app.json` and `app.config.js` configure `react-native-google-mobile-ads` and `expo-build-properties`:
- `com.google.android.gms.ads.APPLICATION_ID` -> test App ID in `development`/`preview`, production App ID in `production`.
- `com.google.android.gms.ads.DELAY_APP_MEASUREMENT_INIT` -> `true` (prevents automatic ad/measurement initialization before UMP consent finishes).
- `com.google.android.gms.ads.flag.OPTIMIZE_INITIALIZATION` -> `true`.
- `com.google.android.gms.ads.flag.OPTIMIZE_AD_LOADING` -> `true`.
- `enableMinifyInReleaseBuilds: false` + `extraProguardRules` keeping `io.invertase.googlemobileads.**`, `com.google.android.gms.ads.**`, `com.google.android.gms.internal.consent_sdk.**`, `com.google.android.ump.**`, and WorkManager/Room/TurboModule specs.

Run `npm run verify:ads` at any time to validate all profiles, failure guardrails, and generated `<meta-data>` entries.

### Root Causes of the Previous APK Immediate Crash (Resolved)
1. Expo 58's default release pipeline ran R8 minification while `react-native-google-mobile-ads@17.5.0` shipped without `consumer-rules.pro`.
2. `AdBannerSlot` rendered the native banner component before `MobileAds().initialize()` completed and without an `ErrorBoundary`.
3. `preview` EAS builds had no EAS env vars and mixed test App ID with real production unit IDs that were accidentally listed in `ADMOB_TEST_IDS`.

### Android SDK Versions, EAS Image & Known Harmless Gradle Warnings
- **`expo-build-properties` (`app.json`):**
  - `minSdkVersion: 24`
  - `compileSdkVersion: 37` (**required** by Expo SDK 58 / AndroidX Compose AAR dependencies; pinning `36` triggers `:app:checkReleaseAarMetadata` failure with 30 AAR metadata issues). Never lower `compileSdkVersion` below the Expo SDK's required Android API level, and never suppress AAR metadata checks.
  - `targetSdkVersion: 36` (meets Google Play's API 36 requirement while keeping runtime behavior scoped to API 36 until explicitly raised).
  - `useLegacyPackaging: false` (keeps `.so` native libraries uncompressed and 16 KB page-aligned inside the `.aab` alongside NDK r27b and 64-bit `arm64-v8a` support).
  - `enableMinifyInReleaseBuilds: false` + `extraProguardRules` (keeps AdMob/UMP/TurboModule classes intact).
- **EAS Build Image (`eas.json`):** `production` and `preview` Android profiles explicitly pin `"image": "sdk-58"` (`ubuntu-26.04-jdk-17-ndk-r27b-sdk-58`), ensuring Android SDK 37, JDK 17, and NDK r27b are preinstalled on the build worker.
- **Expected harmless Gradle warnings during EAS Release builds (do NOT "fix" by breaking config):**
  1. **`react-native-google-mobile-ads` `android_app_id` not found in `app.json`:** Emitted by `node_modules/react-native-google-mobile-ads/android/build.gradle` for bare React Native projects. Safe to ignore because our Expo config plugin (`app.config.js`) injects `com.google.android.gms.ads.APPLICATION_ID` with `tools:replace="android:value"` directly into `AndroidManifest.xml`. Never hardcode the production App ID at the top level of `app.json`.
  2. **`expo-modules-core` ignoring prebuilt libs (`RN 0.88.1` vs installed `0.88.2`):** `expo@58.1.2` expects `react-native@0.88.2`, while `expo-modules-core` prebuilt artifacts were compiled against `0.88.1`. Gradle automatically falls back to compiling `expo-modules-core` from source via CMake; do not downgrade React Native.
  3. **Kotlin/Gradle deprecation warnings:** Non-blocking notices from upstream dependencies; do not confuse them with compilation failures.

### Pre-Build Validation & Production AAB Command
Before launching a production build on EAS:
```bash
npm run typecheck
npm run lint
npm run verify:ads
npm test -- --runInBand
eas env:exec production 'EXPO_PUBLIC_APP_ENV=production EXPO_PUBLIC_ADMOB_TEST_MODE=false npx expo config --type public'
```
Definitive command to build the signed Google Play `.aab` (uses `eas env:exec` so the initial local `expo config --json` pass run by `eas-cli` with `EXPO_NO_DOTENV=1` receives the remote EAS `production` AdMob IDs without weakening production validation):
```bash
eas env:exec --non-interactive production 'npx eas build --platform android --profile production'
```

---

## 3. Consent Management (Google UMP) & User Privacy Preferences

- Implemented in [`src/services/adConsent.ts`](../src/services/adConsent.ts) using `AdsConsent` (`RNGoogleMobileAdsConsentModule`).
- Startup sequence in [`src/app/_layout.tsx`](../src/app/_layout.tsx) calls `bootstrapAdsAndConsent()`:
  1. `AdsConsent.requestInfoUpdate({ tagForUnderAgeOfConsent: false })`
  2. `AdsConsent.loadAndShowConsentFormIfRequired()`
  3. Only when `consent.canRequestAds === true` and runtime config is valid does [`src/services/ads.ts`](../src/services/ads.ts) configure `MobileAds().setRequestConfiguration({ maxAdContentRating: 'T', tagForChildDirectedTreatment: false, tagForUnderAgeOfConsent: false })` and call `MobileAds().initialize()`.
- If the app launches offline, UMP failure falls back safely to persisted `AdsConsent.getConsentInfo()` and retries on foreground resume (`refreshAdsIfNeeded()`).
- **Revoking / Editing Consent:** Available in **Profile -> Settings & Audio -> Ad Privacy Preferences** ([`ProfileScreen.tsx`](../src/features/profile/ProfileScreen.tsx)), wired to `showAdPrivacyOptionsForm()`.

### Required Action in AdMob Console (Privacy & Messaging)
Before serving EU/EEA/UK/CH or US-state traffic:
1. Open **Google AdMob -> Privacidad y mensajes**.
2. Create and publish a **European regulations (GDPR)** consent message linked to **Capital Boss (Android)**.
3. Optionally create and publish a **US state regulations** message if you want UMP to handle US state opt-out signals automatically.

---

## 4. `app-ads.txt` Setup

Ready-to-upload file is saved at [`docs/app-ads.txt`](app-ads.txt):

```text
google.com, pub-7268796706023421, DIRECT, f08c47fec0942fa0
```

Steps required before full ad serving:
1. Verify inside AdMob (**Aplicaciones -> app-ads.txt -> Configurar app-ads.txt**) that Google shows this exact publisher line for `pub-7268796706023421`.
2. Host that exact line at `https://<your-developer-domain>/app-ads.txt` (HTTPS root domain, `text/plain`, HTTP 200).
3. In **Google Play Console -> Store presence -> Store settings** (and in your app listing), set your **Developer website** to `https://<your-developer-domain>` matching the domain hosting `app-ads.txt`.

---

## 5. Google Play Console Declarations Checklist

1. **Privacy Policy URL (Mandatory because the app uses AdMob):**
   - Publish a public HTTPS privacy policy page explaining:
     - Local game state & transaction history are stored strictly on-device (`expo-sqlite`), with optional manual JSON backup export controlled by the user.
     - No account registration, GPS location, camera, microphone, or contacts access is requested.
     - Google Mobile Ads (AdMob) and Google User Messaging Platform (UMP) collect advertising identifiers (`AD_ID`), IP-derived approximate region, diagnostics, and ad interaction data in accordance with Google's privacy policy and regional user consent choices.
   - Enter that URL in Play Console -> **App content -> Privacy policy**.

2. **Google Play Data Safety Form:**
   - **Data collected & shared by SDKs (Google Mobile Ads / UMP):**
     - **Device or other IDs** (Android Advertising ID) -> Collected & Shared for Advertising or marketing + Fraud prevention/analytics.
     - **Approximate location** (IP-derived by AdMob) -> Collected & Shared for Advertising, analytics, fraud prevention.
     - **App interactions** (ad impressions, clicks, rewarded completions via AdMob SDK) -> Collected & Shared for Advertising & analytics.
     - **Diagnostics / Crash logs** (AdMob SDK telemetry) -> Collected & Shared for Analytics & App functionality.
   - **Capital Boss first-party gameplay data:** Stored locally on the user's device only (never transmitted to a custom Capital Boss backend).
   - **In-transit encryption:** Yes (HTTPS for AdMob / UMP / connectivity verification endpoints).

3. **Advertising ID (`com.google.android.gms.permission.AD_ID`) Declaration:**
   - Answer **Yes** (the app uses Advertising ID via `react-native-google-mobile-ads`).
   - Select **Advertising or marketing** and **Analytics / Fraud prevention**.

4. **Ads Declaration:**
   - Play Console -> **App content -> Ads**: select **Yes, my app contains ads**.

5. **Target Audience & Content Rating:**
   - Target age group: **13+ / Teen and older** (not directed at children; matches `maxAdContentRating: 'T'` and `tagForChildDirectedTreatment: false`).
   - Complete the **IARC Content Rating** questionnaire in Play Console.

6. **AdMob Store Linking (After Closed/Production Release Exists on Google Play):**
   - Once **Capital Boss** (`com.capitalboss.app`) is published or discoverable on Google Play, open **AdMob -> Aplicaciones -> Capital Boss -> Añadir tienda** to link the Play Store listing and trigger AdMob app review (`Debe revisarse` -> `Listo`).
