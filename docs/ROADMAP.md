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

## Phase 1 — Functional Prototype (Next Milestone)
**Goal:** Playable core loop in Expo Go with persistent economy and verified balance math.

### Detailed Implementation Plan
1. **Engine Core (`src/engine/`):**
   - `config/businesses.ts`: Define 3 starter businesses (`restaurant`, `supermarket`, `ecommerce`) with purchase cost, upgrade cost growth curve (`base * rate^level`), base hourly revenue, and base hourly expenses.
   - `engine/economy.ts`: Implement `createInitialGameState(seed, nowMs)`, `performTap(state, nowMs)`, `buyBusiness(state, sectorId, nowMs)`, `upgradeBusiness(state, businessId, nowMs)`, and `settleTimeElapsed(state, nowMs)` (capped at `MAX_OFFLINE_HOURS`).
   - `engine/selectors.ts`: Pure derived getters (`getNetWorth`, `getTotalHourlyNetProfit`, `getUpgradeCost`).
2. **SQLite Persistence (`src/database/`):**
   - `database/client.ts`: Open `capital_boss.db`, run `DATABASE_MIGRATIONS` idempotently on boot.
   - `database/saveRepository.ts`: Atomic `saveGameSnapshot(state, newTransactions)` and `loadLatestGameState()` with safe recovery fallback if JSON is corrupted.
3. **State Orchestration (`src/stores/useGameStore.ts`):**
   - Hydrate state on launch, compute offline earnings summary (`offlineEarned`, `elapsedSeconds`), wire actions (`tap`, `buyBusiness`, `upgradeBusiness`, `dismissOfflineModal`), run single 1s foreground tick + 10s autosave + `AppState` background save listener.
4. **UI & Formatting (`src/features/overview`, `src/features/businesses`, `src/components`):**
   - Localized compact currency formatter (`Intl.NumberFormat` + suffix formatting for `K`, `M`, `B`, `T`, `Qa`...).
   - Overview tab: Balance hero card, hourly net cashflow badge, tactile Tap-to-Earn button with Reanimated feedback, and recent activity feed.
   - Businesses tab: Starter catalog to buy + owned business cards with Level, Hourly Net Profit, and Upgrade CTA.
   - Offline Welcome Back modal showing exact time away and earned cash.
5. **Phase 1 Verification:**
   - Jest unit tests for tap, buy, upgrade, insufficient-funds rejection, clock-rollback clamp, and 8-hour analytical offline income matching second-by-second integration.
   - Manual playthrough verification in Expo Go across app kill/reopen and background/foreground transitions.

---

## Phase 2 — Launchable MVP (Feedback-First Release)
- Expand to 6–10 business sectors with staffing and growth strategies.
- Add basic fictional Investments (stocks, crypto, rental real estate).
- Activate Living Economy v1 + Financial Newspaper + Executive Crisis Decisions.
- Add Luxury Assets v1 + Achievements + Interactive Onboarding Tutorial.
- Integrate `react-native-google-mobile-ads` (rewarded opt-in only + UMP consent), Firebase Analytics, Sentry, and in-app feedback button.
- Migrate runtime testing to **Expo Development Build** (`expo-dev-client` via EAS Build) and add Maestro E2E smoke tests.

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
