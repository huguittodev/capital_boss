# Roadmap — Capital Boss

## Phase 0 — Foundations (Current Milestone ✅)
- [x] Initialize Expo SDK 58 + React Native + strict TypeScript project.
- [x] Configure modular layered architecture (`src/engine`, `src/stores`, `src/database`, `src/services`, `src/features`, `src/app`, `src/locales`, `src/theme`).
- [x] Implement pure TypeScript `MoneyDecimal` (`src/engine/money.ts`), seeded `Mulberry32` PRNG (`src/engine/prng.ts`), and domain contracts (`src/engine/types.ts`).
- [x] Configure `i18next` + `expo-localization` (`en` primary, `es` initial) with zero hardcoded UI strings.
- [x] Define `AdsService`, `AnalyticsService`, and v1 SQLite `DATABASE_MIGRATIONS`.
- [x] Add Jest unit tests for monetary precision and PRNG determinism.
- [x] Create engineering documentation (`AGENTS.md` and `docs/*`).

---

## Phase 1 — Functional Prototype (Completed & Redesigned ✅)
**Goal:** Playable core loop in Expo Go with clean light Business Empire ergonomics, multi-mechanic businesses, functional items, and verified balance math.

### Implemented Scope
1. **Engine Core (`src/engine/` & `src/config/`):**
   - `config/economy.ts`, `config/businesses.ts`, `config/items.ts`, `config/cards.ts`, `config/forbs.ts`: `$0.00` start, `$1.00` Level 1 tap curve, 4 distinct business sectors (`shop` with 3 subtypes + pricing modes, `taxi` with fleet cars/slots/tariffs, `it_company` with staff salaries & timed contracts, `charter_airline` synced to Hangar aircraft), parody luxury items with 85% resale, 5 unlockable Bank Cards, and 15 Forbs NPCs.
   - `engine/economy.ts` & `engine/selectors.ts`: pure deterministic transitions + piecewise analytical `settleTimeElapsed` with sub-cent carry (`accruedFraction`) and 8h offline cap.
2. **SQLite Persistence, Audio & Store:**
   - `database/saveRepository.ts`: atomic snapshot/transaction persistence + backward-compatible v1→v2 normalization.
   - `services/sound.ts` + 5 placeholder `.wav` SFX + `stores/useGameStore.ts` + `hooks/useGameLoop.ts`.
3. **Redesigned Light UI (`src/app/`, `src/features/`, `src/components/`):**
   - 5 tabs in Business Empire order (`Investing`, `Business`, center `Earnings`, `Items`, `Profile`) + `AdBannerSlot` placeholder.
   - `EarningsScreen`: hero gradient, tappable bank card (`/cards`), level progress bar, white tap zone with Reanimated green edge glow & floating coin particles.
   - `BusinessesScreen`, `NewBusinessScreen`, `BusinessDetailScreen`, `MergersScreen`: tailored UI per sector mechanic.
   - `ItemsScreen`, `ItemsCategoryScreen`, `InvestingScreen`, `ProfileScreen`, `ForbsScreen`.
4. **Automated Tests:**
   - `tests/engine/economy.test.ts`, `tests/engine/items.test.ts`, `tests/engine/money.test.ts`, `tests/engine/prng.test.ts`, `tests/utils/format.test.ts`.

---

## Phase 2 — Launchable MVP (Next Milestone • Android-First Release)
- Expand to 6–10 business sectors with staffing and growth strategies.
- Add basic fictional Investments (stocks, crypto, rental real estate).
- Activate Living Economy v1 + Financial Newspaper + Executive Crisis Decisions.
- Add Luxury Assets v1 + Achievements + Interactive Onboarding Tutorial.
- Add optional **Google Sign-In + Supabase** cloud backup (keeping local SQLite guest mode default) + final licensed audio/BGM (`bgm_main.mp3`, `news_alert.mp3`).
- Integrate `react-native-google-mobile-ads` (rewarded opt-in only + UMP consent), Firebase Analytics, Sentry, and in-app feedback button.
- Migrate runtime testing to **Expo Development Build** (`expo-dev-client` via EAS Build) for Google Play closed beta + `itch.io` Android APK distribution, plus Maestro E2E smoke tests.

---

## Phase 3 — Post-MVP Expansion (Iterative Growth)
- Advanced financial & industrial sectors (banks, AI labs, airlines, energy, sports clubs).
- Vertical Holding Synergies & Market Foresight Signals.
- Simulated competitors, custom product R&D, M&A, and IPOs.
- Optional Supabase integration for cloud saves, cross-device sync, and validated seasonal leaderboards.

---

## Key Risks & Mitigations
| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Scope creep before playable loop | Delays user validation | Strictly gate Investments, Ads, and Advanced Sectors to Phase 2/3. |
| Late-game inflation / boring numbers | Poor D14+ retention | Run automated progression sims in Jest; introduce Executive Decisions & Holding Synergies. |
| Float64 precision bugs / save corruption | Lost player trust | Enforce `MoneyDecimal` + canonical `MoneyString` + atomic SQLite transactions + `schemaVersion` migrations. |
| Expo Go native module lock-in | Build surprises in Phase 2 | Keep Phase 0–1 Expo Go compatible; abstract AdMob/Analytics behind interfaces for clean `expo-dev-client` switch in Phase 2. |
