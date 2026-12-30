# Changelog

All notable changes to **Capital Boss** (`com.capitalboss.app`) are documented in this file.

---

## [1.0.5] - Release Candidate

### Added
- **Advertisement-Free Introductory Period:** One-time 15-minute ad-free onboarding period based on accumulated active foreground gameplay for new players (existing established saves remain unaffected).
- **Daily Free Tap Boost:** One free daily 6× tap boost (30 seconds, once per UTC day) with shared 90-second cooldown and non-stackable protection against rewarded tap boosts.

### Improved
- **Banner Recovery & Lifecycle Coordination:** Added conservative low-frequency prolonged recovery (`PROLONGED_RECOVERY_INTERVAL_MS = 900_000`) after the initial 6-attempt transient failure ramp, while keeping native SDK automatic refresh primary and cancelling obsolete recovery work cleanly.
- **Voluntary Rewarded Advertisement Interactions:** Clarified rewarded ad UI states, labels, and copy across EN/ES locales without misleading duration promises.
- **New-Player Onboarding & Retention Experience:** Reduced early-session monetization friction while preserving full progression and economy integrity.

### Fixed
- **Prolonged Foreground Recovery Lockout:** Prevented transient failures beyond the initial 6-attempt ramp from permanently disabling eligible banner recovery during continuous foreground sessions.
- **Stale Callback & Instance Protection:** Added `useLayoutEffect` instance binding, `MOUNTED` dispatch tracking, and `isMountedRef` / `activeInstanceKeyRef` guards to prevent stale callbacks from mutating banner state.
- **Reward & Claim Integrity Edge Cases:** Enforced conservative UTC clock-rollback handling, atomic rejection on duplicate claims, exact expiration boundary checks, and direct offline income equivalence.

### Compatibility
- Existing player saves remain fully supported; `SAVE_SCHEMA_VERSION = 17` (no schema increment).
- Previously accepted gameplay systems and E4 global economy configuration (`×0.55` rent / `×1.25` dividends) remain unchanged.

---

## [1.0.4] - 2026-12-28 (Published)

### Added
- **Dynamic Multi-Regime Financial Markets (Stocks & Crypto):** Deterministic asset-specific market regimes covering all 18 stocks and 8 cryptocurrencies, with meaningful crashes, progressive recoveries, market news events, bounded price history, transaction fees, continuous dividend accrual, and exact arbitrary-precision accounting.
- **Simplified Casual-First Investing Experience & Interactive Charts:** Streamlined market browsing, portfolio overview, interactive price charts, and optional advanced detail views aligned with *Simple to play. Deep to master*.
- **Strategic Real Estate Ownership:** Pre-purchase rental estimate ranges, post-purchase contractual rent revelation, meaningful permanent property renovation options, and removal of purchased properties from the market listing pool.
- **Expanded Game Studio Gameplay:** Creative project choices, visible genre trends, genre specialization, audience fatigue, optional playtesting, reviews, launch payouts separated from catalog royalties, patches, marketing boosts, DLC lifecycle, and franchises.
- **Persistent Discovery Tracking:** Idempotent `ownedSectorHistory` and `ownedPropertyHistory` tracking so previously owned businesses and properties do not show the `"New"` / `"Nuevo"` badge again after sale.

### Improved
- **Auction House Risk, Appraisal & Progression:** Rebalanced opportunity archetypes, strategic appraisal uncertainty, negotiation, qualitative restoration bands, instant-sale vs listed-auction choices, transaction accounting, sale feedback, and beginner guidance.
- **Global Economic Balance:** Calibrated new-acquisition base real estate rent (`×0.55`) and stock dividend hourly rates (`×1.25`) while preserving existing property owners' contractual entitlements via `legacyBaseHourlyRent` and existing R2 contracts.
- **Compact Bottom Banner Ad Layout:** Switched the persistent bottom banner from large anchored adaptive sizing to standard `BannerAdSize.BANNER` (`320×50 dp`), reducing vertical footprint while preserving AdMob/UMP compliance and safe-area handling.
- **Responsive UI & Native-Quality Bilingual Localization:** Cross-screen responsive layout refinements, overflow/wrapping fixes, consistent EN/ES terminology, and locale-aware currency, percentage, and duration formatting.
- **Offline Simulation Performance & Stability:** Optimized offline Game Studio progression while maintaining exact economic equivalence and preserving the 8-hour offline cap.

### Fixed
- **Clock Consistency (`BusinessDetailScreen.tsx`, `BusinessesScreen.tsx`):** Replaced stale macroeconomic cycle anchor reads (`economy.lastUpdatedAtMs`) with authoritative settled simulation time (`lastTickAtMs`) and removed redundant local `Date.now()` polling.
- **Game Studio Publication & Live-Ops UX:** Added `releaseGameProjectDetailed`, automatic selection of newly published titles by stable ID, synchronous double-tap guarding, immediate localized feedback, and separate `launchPayout` accounting.
- **Discovery Badge Accuracy:** Resolved tab badge conflicts (`resolveBusinessesTabBadge`) so actionable upgrade counts remain visible alongside discovery indicators.
- **Financial Precision & Accounting Integrity:** Fixed asset price precision, transaction fee rounding, state immutability, and working-buffer isolation across market ticks and persistence.
- **Existing-Player Property Compatibility:** Protected legacy pre-R2 property rental income on update while ensuring sold-and-reacquired properties use current acquisition terms.

### Save & Economic Compatibility
- **Save Schema Version:** `SAVE_SCHEMA_VERSION = 17` (no schema increment required for `1.0.3 → 1.0.4`; includes historical `v14 → v15 → v16 → v17` migration lineage).
- **Protected Systems:** Zero changes to Google Play Games native module, Project ID (`145149838632`), 70 achievement mappings, save ownership guards, Android application ID (`com.capitalboss.app`), EAS project identity, dependency graph, AdMob/UMP consent pipeline, or rewarded ad multipliers.
- **Known Limitations:** Legacy saves predating `v16` may show `"New"` once for items sold prior to `v16`. Desktop Node.js offline timings do not measure physical Android performance. Residual long-term real estate advantage is explicitly accepted for `v1.0.4`. Production Chains, multiplayer, cloud saves, and server-authoritative economy are future scope and not included in `v1.0.4`.

### Verification & Pending Checks
- **Automated Verification (Desktop):** `typecheck`, `expo lint --no-cache`, `verify:ads` (`6/6` guardrails), `git diff --check`, and full Jest suite (`60/60` suites, `379/379` tests) verified in Phase 1.6.7.1.
- **Pending (Phase 1.6.7.2):** Developer external Console confirmations are closed (`versionCode 10` confirmed next against published `1.0.3` / `versionCode 9`). Remaining checks: signed production `.aab` artifact inspection (manifest, signing cert, 16 KB ELF/APK alignment) and physical Android release acceptance testing over Google Play-distributed `v1.0.3`.

---

## [1.0.3] - 2026-12-27

### Google Play Games Services v2 & Offline-First Achievement Sync
- **Native GPGS v2 Integration (`modules/play-games/`, `plugins/withPlayGames.js`):** Added repository-local Kotlin Expo module backed by `com.google.android.gms:play-services-games-v2:22.1.0` with non-blocking authentication, player identity lookup, explicit expected-player identity guard, and native achievements UI access (`OnActivityResult` / `OnActivityDestroys` lifecycle safe).
- **70 Mapped Achievements (`src/config/playGamesAchievementMap.ts`):** Connected all 70 existing local achievements (`55` standard, `15` incremental, `4` hidden, `1,305` XP, `en-US` default / `es-ES` secondary) using real exported Google Play Console IDs (`CgkI...`), without changing local unlock conditions, rarity, icons, or in-game rewards.
- **Explicit Save Ownership & Offline-First Synchronization (`src/engine/playGamesSync.ts`, `src/services/playGamesSyncCoordinator.ts`):**
  - Requires explicit player confirmation before binding an existing offline save to a Google Play Games account.
  - Protects cross-account switching by pausing sync and keeping local progress intact on ownership mismatch (`ownerPlayerId` mismatch or corrupted ownership metadata).
  - Uses idempotent `unlockImmediate` and absolute `setStepsImmediate` calls with leading-edge coalescing, bounded batches (`10` ops) with continuation timers, exponential backoff, foreground reconnect recovery, and stale-aware remote reconciliation (`isStale` check).
- **Save Schema Migration (`SAVE_SCHEMA_VERSION = 15`):** Lossless `v14 → v15` migration adding optional `GameState.playGamesSync` metadata. All gameplay balances, businesses, investments, contracts, timestamps, and legacy flags are preserved.
  - **Rollback Policy:** No downgrade migration is supported. If a production issue arises after players migrate to `v15`, ship a forward-fix release — never instruct players to uninstall or downgrade to a `v14` build.

---

## [1.0.2] - 2026-12-26

### Legal Compliance, AdMob Spacing & Build Hygiene Patch
- **Live Legal & Privacy Policy URLs (`src/config/legal.ts`):** Updated default developer website (`https://wildmindgames.com`) and Privacy Policy (`https://wildmindgames.com/games/capital-boss/privacy`) URLs from deprecated GitHub Pages endpoints (HTTP 404) to live HTTPS pages, with validated `EXPO_PUBLIC_*` HTTPS overrides and unit tests (`tests/config/legalConfig.test.ts`).
- **AdMob Accidental-Click Prevention (`src/features/earnings/EarningsScreen.tsx`, `src/components/AdBannerSlot.tsx`):** Increased vertical separation and strengthened hairline divider styling between the fast-tap zone and the bottom banner ad area.
- **EAS Build Hygiene (`.easignore`):** Excluded `.agents/` from EAS upload archives to prevent workspace tooling or local MCP configurations from entering build uploads.
- **Save & Gameplay Compatibility:** 100% backward-compatible with `1.0.1 (versionCode 7)`. Zero changes to gameplay, economy, the 70 achievements, daily contracts, or `SAVE_SCHEMA_VERSION = 14`.

---

## [1.0.1] - 2026-12-11

### Closed Beta Feedback — Early Game, Original Brands & UX Polish
- **Early-Game Progression & Starter Business (`street_stand` — Street Kiosk / Puesto Urbano):**
  - Added **Street Kiosk (`street_stand`)** at `$350.00` (`$157.50/h` gross, `$62.50/h` expenses, `+$95.00/h` net profit at Lv. 1) with staffing efficiency (clerks), 3 product/location upgrades (`+20%`, `+30%`, `+40%`), up to 6 stands (`$1,851/h` net maxed), and snappy early upgrade timers (`1m → 45m`).
  - Reduced time-to-first-business from ~12–16 min (`$3,500` Coffee Roastery) to ~1–3.5 min (~160–325 taps without rewarded ads), while keeping Coffee Roastery (`$3,500`) and all mid/late-game sectors intact.
  - Updated the New Business catalog (`NewBusinessScreen.tsx`) to a clean, curiosity-driven layout displaying only each sector's vibrant circular emblem, title, and starting price (`From $X`), concealing internal mechanics and financials until acquired.
- **Bank Cards Luxury Redesign & Real Estate "New" Indicator:**
  - Redesigned all 11 bank cards (`src/components/BankCardVisual.tsx`, `src/config/cards.ts`) with bespoke handcrafted vector finishes (matte carbon, brushed silver, 24K sunburst gold, amethyst platinum, black diamond prism, and 6 collector achievement editions), metallic EMV chips, contactless waves, and foil rims — rendered directly on the **Earnings** screen as well as **My Cards**.
  - Kept the metallic brushed-wave teaser peek exclusively on the next locked wealth tier and concealed all further locked cards behind an Obsidian lock vault.
  - Added the `New` / `Nuevo` indicator on the Investing bottom tab and on the Real Estate Market card title whenever at least one unowned property is affordable (`hasAffordableNewProperty`), avoiding top sub-tab crowding.
  - Upgraded all 12 business sectors and 3 holdings to distinct, harmonious circular gradient emblems (`SECTOR_ICON_THEMES`) across `NewBusinessScreen`, `BusinessesScreen`, `BusinessDetailScreen`, `MergersScreen`, and `HoldingDetailScreen`.
- **Smart Player Feedback Pop-up (Google Forms + Google Sheets):**
  - Added `FeedbackModal.tsx` with a 1–5 star fun rating and a single open input for feature ideas or bug reports, connected via `src/services/feedback.ts` to a zero-cost anonymous Google Forms → Google Sheets endpoint (`docs/FEEDBACK_SETUP.md`).
  - Automatically prompts once after opening at least 1 business and ~5 minutes of active play during calm moments (never interrupting ads, tutorials, offline modals, or crises), with 48-hour snooze, permanent dismiss, and manual access anytime from **Profile**.
- **Market Catalog & Luxury/Ranking Brands:**
  - Kept the recognizable parody stock and cryptocurrency identities (`BitCoinX`, `Etherium`, `Aple Tech`, `Nvidya AI`, `Teslo Motors`, etc.) and emblems in `src/config/markets.ts` and `src/components/BrandLogo.tsx` for instant player recognition.
  - Kept original luxury vehicle/aircraft/yacht names, retro collectibles, and the **Capital 100 Ranking** rivals while preserving 100% of persistent internal asset IDs for v1.0.0 save compatibility.
- **UI/UX Fixes:**
  - **Achievement Toast (`AchievementToast.tsx`):** Repositioned below header clearance (`safeTop + 64px`) with a quick-dismiss button and clean animation cancellation so toasts never block back navigation arrows, titles, bottom tabs, or AdMob banners.
  - **Onboarding Modal (`OnboardingTutorialModal.tsx`):** Separated scrollable content, fixed progress dots, and fixed bottom navigation buttons inside a consistent responsive card height so the `Next / Siguiente` button stays anchored at the exact same vertical coordinate across all 4 steps.
- **Internationalization (EN & ES):**
  - Replaced all mobile-unnatural `click` / `clic` / `clicker` strings with `tap` / `toque` across earnings, tutorial, contracts, achievements, profile, and ledger.
  - Replaced generic `pcs.` / `uds.` stock labels with contextual singular/plural units (`1 share` / `7 shares`, `1 acción` / `7 acciones`, `1 property` / `2 properties`, and localized crypto decimals with symbols).

### Performance & App Size Optimizations
- **Image Optimization (`assets/images/`):**
  - Removed 15 unused Expo starter/source files (`logo-emblem.png`, `logo-glow.png`, `tutorial-web.png`, `react-logo*.png`, `expo-badge*.png`, `expo-logo.png`, `tabIcons/`).
  - Converted branding screens (`loading-screen.webp`, `studio-logo.webp` preserving alpha channel) and all 51 item/property photos to WebP.
  - Compressed required Android/Expo PNG icons (`icon.png`, `android-icon-foreground.png`, `android-icon-background.png`, `android-icon-monochrome.png`, `favicon.png`) while preserving exact dimensions and PNG alpha transparency.
- **Audio Optimization (`assets/audio/`):**
  - Converted the 4 ambient background music tracks from uncompressed PCM `.wav` to `.m4a` (AAC-LC 96 kbps stereo, `+faststart`), smoothly crossfaded via the dual-deck audio engine.
  - Converted `wildmind_intro` and 41 non-tap SFX to `.m4a` (AAC-LC 64–80 kbps mono, `+faststart`).
  - Kept the 7 rapid-fire money tap effects (`tap_money_1..7.wav`) as compact 22.05 kHz mono 16-bit WAV (~3.4–4.3 KB each) for zero codec priming latency during 10 CPS multitouch sessions.
- **Font & Icon Bundle Trimming:**
  - Replaced the `@expo-google-fonts/inter` barrel import in `src/app/_layout.tsx` with direct subpath imports for the 4 active weights (`400Regular`, `500Medium`, `600SemiBold`, `700Bold`), removing 14 unused Inter `.ttf` weights from the Android bundle.
  - Added `src/components/icons.ts` using official `lucide-react-native/icons/*` subpath exports for the 93 icons actually used in the app, halving Metro module count (`3,862 → 1,918`) and reducing Hermes bytecode size.
- **Unused Native Dependencies Removed:**
  - Removed 6 unused native dependencies: `@expo/ui`, `react-native-reanimated`, `react-native-worklets`, `react-native-gesture-handler`, `expo-device`, and `expo-symbols`.
  - Replaced `SlideFromRightOverlay` with React Native's built-in `Animated` (`useNativeDriver: true`, respecting `AccessibilityInfo.isReduceMotionEnabled`) and replaced `GestureHandlerRootView` with `View`.
- **EAS Build Hygiene:**
  - Added `.easignore` preserving all `.gitignore` security exclusions (`.env`, `.env.*`, `credentials/`, `credentials.json`, `*.jks`, `*.keystore`, `*.p12`, `*.key`, `*.pem`) while excluding non-runtime folders (`marketing/`, `docs/`, `tests/`, Python scripts) and preserving `scripts/admobConfig.js`.
  - Pinned Android `compileSdkVersion: 37` (with `targetSdkVersion: 36`, `minSdkVersion: 24`) and EAS Build image `sdk-58`.

### Measured Storage Impact
- **Repository assets (`assets/`):** `17.86 MB → 3.42 MB` (`-14.44 MB`, `-80.8%`)
  - `assets/images/`: `6.53 MB → 1.82 MB`
  - `assets/audio/`: `11.32 MB → 1.60 MB`
- **Inter font assets in bundle:** `6.25 MB (18 TTFs) → 1.37 MB (4 TTFs)` (`-4.88 MB`)
- **Android Hermes bytecode (`entry.hbc`):** `7.5 MB → 4.9 MB` (`-2.6 MB`)
- **Full Android Metro export (`npx expo export --platform android`, JS + assets + fonts):** `~31.6 MB → 9.5 MB` (`-22.1 MB`, `-70%`)
- **Final `.aab` size, per-device Google Play download size, and installed size:** *Pending generation of the v1.0.1 production `.aab` via EAS Build and inspection with `bundletool` / Google Play Console.*

### Save & Upgrade Compatibility (from 1.0.0)
- **100% backward-compatible with v1.0.0 installations:** Zero changes to SQLite schema (`src/database/`), engine state contracts (`src/engine/`), migration versions, economy rules, package name (`com.capitalboss.app`), or signing credentials.
- Existing balances, net worth, businesses, holdings, investments, real estate, collections, achievements, daily contracts, streaks, audio preferences, and language settings persist seamlessly on in-place update.

### Verification & Pending Checks
- **Executed & Passed (CI/Local):** `npx expo-doctor` (20/20), `CI=1 npx expo install --check`, `npm run typecheck`, `npm run lint`, `npm run verify:ads`, `npm test -- --runInBand` (30 suites, 181 tests), `npx expo export --platform android` (9.5 MB), `.easignore` security archive simulation (292 files, 0 leaked secrets).
- **Pending (Requires Android Device / EAS AAB):** Remote production `.aab` build (`versionCode` auto-incremented on EAS), `bundletool` per-device size check, 16 KB ELF alignment verification on final `.aab`, and real-device update testing over v1.0.0 (cold boot, `.m4a` playback & music crossfade, `SlideFromRightOverlay` smoothness, SQLite save preservation, offline income, and AdMob test ads).

---

## [1.0.0] - 2026-12-11

### Initial Closed Alpha Release (Google Play)
- Complete Obsidian UI, 11 specialized business sectors, non-destructive holdings & ecosystem links, stock/crypto/real-estate markets, luxury vault & residences, daily contracts, 60 permanent achievements & exclusive bank cards, Obsidian Audio System, SQLite persistence, and AdMob + Google UMP privacy integration.
