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

## Phase 2 — Launchable MVP (In Progress • Android-First Release)
- [x] **Bloque 2A — Real Investments:** Fictional Stock Market (18 parody stocks with custom SVG brand logos, detailed 40–48 point intraday price charts, sorting pills, numeric quantity + Max trading, hourly dividends & full-company control), Global Real Estate (10 properties with architectural SVG cards, sorting, rent/hr, Lv 3 renovations & 90% resale), Cryptocurrency Exchange (8 parody coins with SVG logos, detailed charts & numeric quantity + Max trading), v3 save migration + catalog backfill, and offline yield integration.
- [x] **Bloque 2B — 5 Original Businesses, Executive UI Layout & Always-Visible Balance:** Replaced Business Empire clones with 5 original tycoon sectors: **Specialty Coffee Roastery** (branches, barista staffing quality %, artisan menu unlocks & organic reputation), **Game Studio** (name/genre/scope/creative focus synergy, custom engine, seeded critic reviews & hourly royalties), **Cloud SaaS** (server load >85% outage penalty, product quality vs Starter/Pro/Enterprise tiers, engineers & growth sprints), **EV Automaker** (gigafactory lines, Battery R&D margins, model unlocks), and **Global Esports Club** (pro roster signing, arena expansion, seeded tournaments); plus **+15% Vertical Holding Synergies**, **Active Holding Mergers**, **70% Company Resale**, edge-to-edge sector gradient executive UI with **expected profit growth preview** and sticky **always-visible balance**, and **no paid temporary boosts** (reserved strictly for rewarded ads in Bloque 2D).
- [x] **Bloque 2C — Living Economy, Financial Newspaper, Executive Crisis Decisions & Residence Vault:** Rotating macro cycles (`recovery -> expansion -> peak -> contraction`), timed sector shocks integrated cleanly into `settleTimeElapsed`, chronological Financial Newspaper wire (*Capital Chronicle* `/newspaper`), CEO Crisis Dilemma modal (`ExecutiveCrisisModal`) with zero soft-locks, Luxury Estates + Security Upgrades + Bullion Vault Reserves (`95%` liquidity in `/residence`), and `Residence` fortune breakdown integration.
- [ ] **Bloque 2D / 4 — Release Readiness (Offline-First):** Short interactive tutorial, achievements, feedback flow, licensed BGM/SFX, `react-native-google-mobile-ads` (strictly voluntary rewarded opt-in + UMP consent; zero permanent banners or intrusive interstitials), lightweight analytics + crash reporting, custom art assets, trademark/name audit, and **Expo Development Build / APK** via EAS Build for Android closed beta.

---

## Phase 3 — Modularization, Expansion & Early Closed Beta (Approved Roadmap)
- [x] **Bloque 3.0 — Modularization, Chronological Determinism, Clock Safety & Hardened Persistence:**
  - `3.0.1`: Baseline save fixtures (`v1`/`v2`/`v3`) & behavior capture tests (`tests/fixtures/saves.ts`, `tests/engine/regressionBaseline.test.ts`).
  - `3.0.2`: Modularize `src/engine/economy.ts` and `selectors.ts` sectors (`src/engine/sectors/` + typed registry) with zero behavior change.
  - `3.0.3`: Modularize `BusinessDetailScreen` sector UIs (`src/features/businesses/sectors/`, `src/features/businesses/components/`) with zero behavior/visual change.
  - `3.0.4`: Unified chronological `advanceSimulationTo` / `settleTimeElapsed`, domain-separated PRNGs (`market`, `economy`, `gameplay`), monotonic `nextTxSeq`, removal of 5-step market cap, multi-cycle processing, and pure `v1->v2->v3->v4` migrations (`tests/engine/determinism.test.ts`).
  - `3.0.5`: Backward clock skew protection (`src/engine/clockGuard.ts`) + monotonic active-session clock (`src/services/sessionClock.ts`) (`tests/engine/clockProtection.test.ts`).
  - `3.0.6`: Hardened SQLite persistence with atomic `main_backup` rotation, explicit 7-status load states, autosave blocking on corruption/read errors, and integrity-checksum validated export/import with `pre_import_backup` (`src/database/saveCodec.ts`, `tests/database/saveRepository.test.ts`).
  - `3.0.7`: Full Block 3.0 verification & documentation sync.
- [x] **Bloque 3A — Visual Vault & Residence v2:** 3 independent vault chambers (`gold`, `silver`, `diamond`) with lossless Platinum migration (`1:20`), `DetailedPriceChart` price histories, safe-haven macro dynamics, 3 expansions per chamber, 120-block visual grid, and `Items` dual Residence card (`SAVE_SCHEMA_VERSION = 5`).
- [x] **Bloque 3B — Progressive Game Studio & Cloud SaaS Live-Ops:** Hybrid lifecycle curve by scope (`indie`, `aa`, `aaa`, `mega`) + non-inflationary catalog decay + 30 detailed archived games + permanent compact summary + franchises/followers + offline digest; SaaS MRR vs hourly net separation (`MRR/720 + B2B`), Live-Ops sprints with safe offline floor (`uptime >= 75%`), 6 product modules, B2B SLA contracts, and progressive CTO/VP Sales/CEO strategies with strict hourly spend caps (`SAVE_SCHEMA_VERSION = 6`).
- [ ] **Bloque 3C — Progressive Ranks/Slots, Global Airline & Digital Neobank:** Irreversible ranks (`5 / 8 / 12 / 18 / 25` slots preserving legacy slot capacity), Global Airline (6 hubs, 20 routes, 4 aircraft classes, batch buy/sell, soft maintenance), and Digital Neobank (deposit/loan spread, default risk, liquidity).
- [ ] **Early Closed Beta Target (After Bloque 3C):** Pre-beta minimums: 1/7/30-day economic balance simulations, interactive tutorial, feedback flow, retention/progression analytics, verified persistence recovery, real Android device testing, and tester build distribution (rewarded opt-in ads only; zero permanent banners or intrusive interstitials).
- [ ] **Bloque 3D / v1.1 Expansion:** Cinema & Streaming, Aerospace Corp, controlled Coffee/EV/Esports enhancements, capped Vertical Synergies, and non-destructive `HoldingEntity` groups (single-holding rule, zero double counting, real efficiency gains).
- [ ] **Bloque 3E / Full Simulation & Performance:** Automated 1, 7, 30, and 365-day strategy simulations + performance profiling.

---

## Key Risks & Mitigations
| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Scope creep before playable loop | Delays user validation | Strictly gate Investments, Ads, and Advanced Sectors to Phase 2/3. |
| Late-game inflation / boring numbers | Poor D14+ retention | Run automated progression sims in Jest; introduce Executive Decisions & Holding Synergies. |
| Float64 precision bugs / save corruption | Lost player trust | Enforce `MoneyDecimal` + canonical `MoneyString` + atomic SQLite transactions + `schemaVersion` migrations. |
| Expo Go native module lock-in | Build surprises in Phase 2 | Keep Phase 0–1 Expo Go compatible; abstract AdMob/Analytics behind interfaces for clean `expo-dev-client` switch in Phase 2. |
