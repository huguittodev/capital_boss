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
- [x] **Bloque 3C.1 — Foundations of the Empire (Ranks, Progressive Slots, Non-Destructive Holdings & Ecosystem Links):**
  - Centralized irreversible wealth ranks (`src/config/ranks.ts`: `entrepreneur` -> `5`, `businessman` -> `8`, `investor` -> `12`, `tycoon` -> `18`, `capital_boss` -> `25`) persisting unlocked capacity even if net worth later drops and preserving pre-v7 save capacity (`>= 10` slots) (`SAVE_SCHEMA_VERSION = 7`).
  - Non-destructive `HoldingEntity` conglomerates (`src/config/holdings.ts`, `src/engine/corporateGroup.ts`, `HoldingDetailScreen`, and upgraded `Holdings & Ecosystem` hub): group compatible subsidiaries under a customizable corporate umbrella consuming 0 extra business slots, keeping every subsidiary's employees/products/mechanics intact, enforcing single-holding membership, exposing consolidated hourly cashflow & valuation rollups without double counting, and preserving compatibility with pre-3C.1 legacy holdings.
  - Heterogeneous & capped Ecosystem Links (`studio_esports_circuit`, `saas_game_backend`, `coffee_esports_arenas`, `ev_saas_telemetry`, `coffee_ev_commuter_hub`) delivering sector-specific mechanical advantages with strict uniqueness & economic safety caps (`ECOSYSTEM_ECONOMIC_CAPS`).
- [x] **Bloque 3C.2 — Auction & Restoration House (`auction_house`), Clean Business Mergers & Unique Mega-Business Operations:** Active negotiation/bidding loop with clues, optional appraisal inspection, selective restoration (4.0x diminishing returns on >=85% parts), instant liquidation vs timed auctions, Lv 2 Auto-Seller, rare Private Gallery curation without valuation double-counting, streamlined **Business Mergers** UI (progress bars + collapsible *Potential effect* + interactive themed operations with permanent hourly output upgrades per merged corporation), subtle rank slot counter (`1/5`→`1/25`), `SAVE_SCHEMA_VERSION = 8` migration, and dedicated UI using virtual money only.
- [x] **Bloque 3C.3 — Global Airline (`global_airline`):** Visual SVG world route map across 6 regions & 18 airports, 4 unlockable aircraft classes with batch fleet buying (`+1`/`+5`/`+10`), Low-Cost / Executive / Cargo route models, range constraints, non-punishing offline fleet wear floored at 65%, Lv 2 Operations Director auto-maintenance, automatic cross-sector synergies, and `SAVE_SCHEMA_VERSION = 9` migration.
- [x] **Bloque 3C.4 — Digital Neobank (`neobank`):** Explicit double-entry style balance sheet (`Assets = Active Loans + Liquidity Reserve = Customer Deposits + Bank Equity`), customer deposits strictly isolated as liabilities (never counted in player cash or net worth), net interest spread (`depositRatePct`, `loanRatePct`, `creditRiskTier` with >=18% reserve floor), 4 fee-generating banking products, voluntary equity injection (`0.85x` valuation with zero net-worth inflation exploit), Charter Level `1..10`, Lv 2 Chief Risk Officer auto-shield during `'contraction'`, automatic cross-sector synergies (`neobank + saas_startup`, `neobank + global_airline`), and `SAVE_SCHEMA_VERSION = 10` migration.
- [x] **Bloque 3D — 12-Sector Launch Expansion (Property Developer, Fashion House, AI Lab + Coffee/EV Evolutions):** Added `property_developer` (turnkey build & sell flip vs hold passive rent), `fashion_house` (positioning + runway drops with timed hype surges), `ai_lab` (compute allocation + foundation model training), Coffee Franchise Program (`0..5`, unlocked at 4 branches), EV Market Strategy (`volume | balanced | luxury`) & Supercharger Network (`0..5`), cross-sector synergies, `SAVE_SCHEMA_VERSION = 11` migration, and clean 2-tab overflow-free UIs.
- [x] **Bloque 3E — Ritmo Business Empire, Monetización Voluntaria AdMob, Insignias de Acción y Endurecimiento Pre-Lanzamiento (`SAVE_SCHEMA_VERSION = 12`):**
  - **Nota de alcance personalizado y simplificación:** Empire Legacy (0–100%), Dynamic Forbs Rivals y los Bonos pasivos de Grupo Activo (`HOLDING_SYNERGIES`) se eliminaron explícitamente para mantener la interfaz limpia y equilibrada; en Estudio de Videojuegos se ocultaron las pistas de tendencia dentro del negocio para dar utilidad real a *El Diario Capital*.
  - **Temporizadores de mejora de horas y días (`src/config/upgradeTimers.ts`):** Mejoras de etapa escalonadas de minutos iniciales hasta 48h–72h con progreso en vivo, compleción automática en `advanceSimulationTo` y aceleración opcional `-50%` (mín. 30 min) mediante anuncio recompensado voluntario.
  - **Monetización AdMob voluntaria, anti-offline y banner inferior persistente (`src/config/ads.ts`, `src/services/ads.ts`, `src/components/AdBannerSlot.tsx`):** Impulso `6x` por clic durante 30 s no acumulable con enfriamiento oculto de 3 min en `Ingresos`, `+30%` de ingresos empresariales durante 4 h en `Negocios`, `2x` opcional en `OfflineEarningsModal`, verificación real de conectividad (`fail-closed` sin internet), y barra inferior persistente fija respaldada por `react-native-google-mobile-ads` + `.env`/`app.config.js`.
  - **Insignias e indicadores de progreso estilo Business Empire:** Insignia morada `Nuevo` en una línea para la pestaña y botón de apertura solo cuando puedes abrir un sector no poseído, contador rojo circular de acciones disponibles en cada tarjeta y en la pestaña *Negocio*, e indicador `X de Y` por empresa.
  - **Launch Readiness:** Tutorial interactivo inicial de 4 pasos (`OnboardingTutorialModal`) re-ejecutable desde Perfil, modal de feedback del jugador (`ProfileScreen`), eventos ampliados de retención/progresión en `AnalyticsService`, y simulaciones Monte Carlo deterministas de 1, 7, 30 y 365 días (`tests/engine/monteCarlo.test.ts`).
- [x] **Bloque 3F (Fase 1) — Contratos Diarios, Logros y 6 Tarjetas Exclusivas (`SAVE_SCHEMA_VERSION = 13 → 14`):**
  - **Contratos Diarios y Tarjeta en Ingresos (`src/config/dailyContracts.ts`, `src/engine/dailyContracts.ts`, `DailyContractsScreen`, `DailyContractsSummaryCard`):** 3 objetivos diarios dinámicos escalados por patrimonio neto con rotación UTC protegida frente a retrocesos de reloj (`maxObservedWallClockMs`), snapshot congelado diario, ocultación automática de contratos reclamados, racha de 7 días y tarjeta compacta de descubrimiento en `EarningsScreen` fuera de la zona multitáctil.
  - **70 Logros Permanentes con Rarezas y 6 Tarjetas Exclusivas (`src/config/achievements.ts`, `src/config/cards.ts`, `src/engine/achievements.ts`, `AchievementsScreen`, `MyCardsScreen`, `AchievementToast`):** Catálogo ampliado de 17 a **70 logros** en **8 categorías** y **6 rarezas Obsidian** (`Común` a `Mítico`), contadores históricos persistentes, 4 logros secretos enmascarados hasta desbloquearse, evaluación retroactiva en v14 con resumen único sin spam de notificaciones, `FlatList` virtualizado con filtros de categoría y estado, y 6 tarjetas bancarias exclusivas (`obsidian_apex`, `gilded_gavel`, `bullion_noir`, `crimson_executive`, `royal_amethyst`, `aurora_obsidian`). Ver [`docs/ACHIEVEMENTS_SYSTEM.md`](./ACHIEVEMENTS_SYSTEM.md).
  - **Frontera preparada para Google Play Games (`src/services/playGames.ts`):** Interfaz `PlayGamesService`, fallback seguro `NoopPlayGamesService` y cola local (`syncedToPlayGames`) listos para conectar GPGS v2 + Guardado en la Nube (Fase 2 tras publicar).
- [ ] **Bloque 3F (Fase 2 — Post-Publicación):** Módulo nativo Kotlin `modules/play-games/` (`com.google.android.gms:play-services-games-v2`) para inicio de sesión Google Play Games, logros nativos y guardado/restauración en la nube (`SnapshotsClient`) usando `saveCodec.ts`.

---

## Phase 2 Multiplayer — Cooperative Businesses (Active Milestone)
- [x] **2.3.7 — Cooperative Gameplay:** Live earnings projection, 40/20/40 launch economics, Café y Tostadero & Estudio Tech sectors, auto-payout policies (`Manual / 25% / 50% / 75%`), starter work order (`$500`), and forward-only migrations `001700`–`001800`.
- [x] **2.3.7.1 — Balancing & Functional Closure:** Economy v4 (`001900`), provisional 3-company cap, capped recurring retainers (`$250/h`), authoritative contract requirements, per-partner dividend previews, `479/479` Jest tests, local PG17 & HTTP/JWT PASS (checkpoint `d28b6a5`).
- [ ] **2.3.8 — Cloud & Human Validation (`TECHNICAL PASS — READY FOR HUMAN VALIDATION`):** Migrations `19/19` deployed fail-closed to Cloud Staging `hflwlsbqehbvjwfzzesu` (PG 17.12 logical backup verified), real Cloud HTTP/JWT `D.1–D.6` PASS (`0` ledger issues, `60–109 ms` real RPC latencies), standalone `arm64-v8a` & `x86_64` staging APKs built & verified, live emulator screenshots captured (`3` P2 visual/copy polish items logged), Advanced Testing QA wallets funded to `$6,000.00`. **Pendiente:** validación humana de 32 puntos + evaluación subjetiva (no cerrar hasta recibir resultados del propietario).
- [ ] **2.4 — Critical Economy Fix (Next):** Corrección crítica del exploit de *Runway Collections* en `fashion_house` (modo individual).
- [ ] **2.5 — Release Candidate:** Pulido P2 pre-release (`ISS-02/03/04`), revisión final de balance v4 tras feedback humano y RC v1.1.0.
- [ ] **2.6 — Multiplayer Release:** Publicación de Capital Boss v1.1.0 en Google Play.

---

## Key Risks & Mitigations
| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Scope creep before playable loop | Delays user validation | Strictly gate Investments, Ads, and Advanced Sectors to Phase 2/3. |
| Late-game inflation / boring numbers | Poor D14+ retention | Run automated progression sims in Jest; introduce Executive Decisions & Holding Synergies. |
| Float64 precision bugs / save corruption | Lost player trust | Enforce `MoneyDecimal` + canonical `MoneyString` + atomic SQLite transactions + `schemaVersion` migrations. |
| Expo Go native module lock-in | Build surprises in Phase 2 | Keep Phase 0–1 Expo Go compatible; abstract AdMob/Analytics behind interfaces for clean `expo-dev-client` switch in Phase 2. |
