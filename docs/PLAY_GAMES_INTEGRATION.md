# Google Play Games Services v2 Integration — Capital Boss (Phase 1 Complete)

**Branch lineage:** `main` (`421fc2c` / `v1.0.1`) → `release/1.0.2` (`915b0dd`) → `feat/phase-1-play-games` (`922ab90`) → `release/1.0.3` (branched from `922ab90`)  
**SDK:** `com.google.android.gms:play-services-games-v2:22.1.0` (Expo Modules API, local Kotlin module)  
**Target release:** `1.0.3` (EAS `autoIncrement`: expected `versionCode 9` from remote `8`)  
**Phase 1.2 status:** ✅ Complete — Default locale `en-US`, secondary locale `es-ES`, 73-file bulk import accepted in Google Play Console (Draft, unpublished), **70/70 real `CgkI...` IDs** imported into `src/config/playGamesAchievementMap.ts` from `games-ids.xml`.  
**Phase 1.3 status:** ✅ Human-verified on physical Android (`preview` APK build `428b9e87-0234-41b2-9ba7-f92fab615f29`, commit `c00a903`) — **21/21 manual checks PASSED**.  
**Phase 1.4 status:** **`PHASE 1.4 — HUMAN VERIFIED & COMPLETE`** — Human-verified on physical Android (`preview` APK build `510e8996-9bd7-4f63-85f1-9f2dd0af14b2`, commit `922ab90`) — **44/44 manual checks PASSED** (A: 5/5 migration v14→v15 in-place, B: 4/4 binding declined, C: 4/4 binding accepted, D: 4/4 standard, E: 5/5 incremental, F: 5/5 offline/reconnect, G: 6/6 account switching, H: 3/3 official UI, I: 8/8 gameplay regression). **Combined physical Android checks: 65/65 PASS.**  
**Rollback policy (`SAVE_SCHEMA_VERSION = 15`):** No downgrade migration exists. Always issue a forward-fix release for post-v15 issues; never instruct players to uninstall or downgrade to a pre-v15 build.

---

## 1. Layered Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Presentation Layer                                                   │
│   ProfileScreen.tsx (connect/status/switch banner) · Achievements    │
├──────────────────────────────────────────────────────────────────────┤
│ Application Layer (Phase 1.3 Auth ✅ · Phase 1.4 Sync pending)       │
│   usePlayGamesAuthStore (non-persisted session, silent check,        │
│   manual signIn, concurrency guard, account switch detection)        │
├──────────────────────────────────────────────────────────────────────┤
│ Infrastructure Layer (Phase 1.1–1.3 ✅)                              │
│   src/services/playGames.ts (PlayGamesService, NativeAdapter, Noop)  │
│   src/config/playGamesAchievementMap.ts (70/70 real CgkI... IDs)     │
│   plugins/withPlayGames.js  (idempotent Manifest + strings.xml)      │
│   modules/play-games/       (Kotlin GPGS v2 22.1.0 auth + stubs)     │
├──────────────────────────────────────────────────────────────────────┤
│ Domain Layer (100% pure TS, untouched & GPGS-independent)            │
│   src/config/achievements.ts (70 achievements, playGamesEnvKey)      │
│   src/engine/achievements.ts (evaluateAchievements, sync helpers)    │
└──────────────────────────────────────────────────────────────────────┘
```

- **Non-blocking guarantee:** Play Games is strictly optional. Missing native module (Expo Go / Web / iOS / Jest), missing Play Console `APP_ID`, offline state, cancelled sign-in, or SDK errors degrade cleanly to `NoopPlayGamesService` / non-blocking UI status without blocking startup or gameplay.
- **Phase 1.3 authentication flow:**
  - Startup (`src/app/_layout.tsx`) and foreground resume (`AppState` → `'active'`) trigger non-blocking `usePlayGamesAuthStore.getState().checkSignInStatus()`.
  - Native Kotlin module (`CapitalBossPlayGamesModule.kt`) implements `getSignInStatusAsync` (`GamesSignInClient.isAuthenticated` → `PlayersClient.currentPlayer`) and `signInAsync` (`GamesSignInClient.signIn()` → `PlayersClient.currentPlayer`) on `Queues.MAIN` with single-resolution `AtomicBoolean` promise guards and `ApiException` / `CommonStatusCodes` mapping.
  - Achievement sync (`unlockAchievementAsync`, `setAchievementStepsAsync`, `showAchievementsUIAsync`) remains safely guarded as `not_implemented` until Phase 1.4.
  - No save schema changes (`SAVE_SCHEMA_VERSION = 14`). Auth session state is strictly in-memory in `usePlayGamesAuthStore`.
  - When a different `playerId` signs in during the session, `accountSwitched = true` and `previousPlayerId` are surfaced as a dismissible warning in Profile without altering local save ownership.

---

## 2. Existing 8-Step Achievement Lifecycle Audit

| # | Lifecycle Step | Current Status | Evidence |
| :---: | :--- | :---: | :--- |
| 1 | Player performs gameplay action | ✅ Exists | `useGameStore.ts` actions + `useGameLoop.ts` |
| 2 | Game state changes | ✅ Exists | Pure transitions in `src/engine/*` |
| 3 | Achievement conditions evaluated | ✅ Exists | `evaluateAchievements()` in `src/engine/achievements.ts` (domain-scoped + 2-pass meta `obsidian_legend`) |
| 4 | Achievement unlocked / progressed | ✅ Exists | Recorded permanently in `state.achievements.unlocked` & `counters` |
| 5 | Local state persisted | ✅ Exists | Atomic SQLite snapshots in `src/database/saveRepository.ts` (`SAVE_SCHEMA_VERSION = 14`) |
| 6 | Cosmetic rewards granted | ✅ Exists | 6 exclusive bank cards resolved from `rewardCardId` (no multipliers) |
| 7 | Play Games sync requested | ⚠️ Partial | `useGameStore.ts:682-686` calls `playGamesService.unlockAchievement(pgId)` fire-and-forget without awaiting result, checking auth, or handling incremental steps |
| 8 | Sync success / failure handled | ❌ Missing | `markAchievementsSyncedToPlayGames` & `getPendingPlayGamesAchievementIds` exist in `src/engine/achievements.ts:850-887` but are never called; no retry queue, backoff, or per-account binding |

---

## 3. Complete 70-Achievement Inventory

- **Catalog total:** 70 achievements (8 categories, 6 rarities, 4 secret/hidden, 6 cosmetic card rewards).
- **Google Play Console limits:** Max **400 achievements** lifetime (**330 slots remaining**), max **2,000 XP total** across the game, max **200 XP per achievement**, multiples of **5**. Once published, achievements **cannot be deleted**.
- **Recommended XP budget (Phase 1.2):** Allocate **~1,200–1,400 XP** across the 70 existing achievements, reserving **600–800 XP** for future Production Chains (Phase 2), Cooperative Businesses (Phase 4), Global Marketplace (Phase 5), and Virtual Stock Market (Phase 6).
- **Bulk-import CSV note (⚠️ comma):** **11 descriptions** contain commas (`enDesc` / `esDesc`). In Phase 1.2, the bulk-import generator must strip or replace commas in `AchievementsMetadata.csv` / `AchievementsLocalizations.csv` per Google Play Console CSV rules without altering the in-app `en.json` / `es.json` copy.

| # | Local ID | EN Title | ES Title | EN Description | ES Description | Condition | Progress Mode | Env Key | Icon | Recommended GPGS Type |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `net_worth_1k` | From Nothing | Desde cero | Reach $1,000 in net worth. ⚠️ comma | Alcanza tus primeros $1.000 de patrimonio neto. | targetMoney >= $1000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_1K` | `trending_up` | Standard |
| 2 | `net_worth_10k` | First Big Step | El primer gran paso | Reach $10,000 in net worth. ⚠️ comma | Alcanza $10.000 de patrimonio neto. | targetMoney >= $10000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_10K` | `trending_up` | Standard |
| 3 | `net_worth_100k` | Business Mindset | Mentalidad empresarial | Reach $100,000 in net worth. ⚠️ comma | Alcanza $100.000 de patrimonio neto. | targetMoney >= $100000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_100K` | `trending_up` | Standard |
| 4 | `net_worth_1m` | My First Million | Mi primer millón | Reach $1M in net worth. | Alcanza $1M de patrimonio neto. | targetMoney >= $1000000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_1M` | `crown` | Standard |
| 5 | `rank_investor` | Institutional Investor | Inversor Institucional | Reach the Investor Empire Rank ($10M net worth). | Alcanza el rango Inversor ($10M de patrimonio). | target = 1 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_RANK_INVESTOR` | `award` | Standard |
| 6 | `net_worth_100m` | Established Empire | Imperio consolidado | Reach $100M in net worth. | Alcanza $100M de patrimonio neto. | targetMoney >= $100000000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_100M` | `crown` | Standard |
| 7 | `net_worth_1b` | Billionaires Club | Club de los mil millones | Reach $1B in net worth. | Alcanza $1.000M de patrimonio neto. | targetMoney >= $1000000000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_1B` | `crown` | Standard |
| 8 | `rank_tycoon` | Industrial Tycoon | Magnate Industrial | Reach the Tycoon Empire Rank ($1.5B net worth). | Alcanza el rango Magnate ($1.500M de patrimonio). | target = 1 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_RANK_TYCOON` | `award` | Standard |
| 9 | `net_worth_10b` | Corporate Power | Poder corporativo | Reach $10B in net worth. | Alcanza $10.000M de patrimonio neto. | targetMoney >= $10000000000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_10B` | `crown` | Standard |
| 10 | `net_worth_100b` | Financial Dominance | Dominio financiero | Reach $100B in net worth. | Alcanza $100.000M de patrimonio neto. | targetMoney >= $100000000000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_100B` | `crown` | Standard |
| 11 | `rank_capital_boss` | Capital Boss | Capital Boss | Reach the Capital Boss rank ($300B net worth). | Alcanza el rango Capital Boss ($300.000M de patrimonio). | target = 1 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_RANK_CAPITAL_BOSS` | `crown` | Standard |
| 12 | `net_worth_1t` | The True Capital Boss | El verdadero Capital Boss | Reach $1T in net worth. | Alcanza $1 billón ($1T) de patrimonio neto. | targetMoney >= $1000000000000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_1T` | `crown` | Standard |
| 13 | `first_business` | First Company | Mi primera empresa | Open your first operating business. | Abre tu primer negocio operativo. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_FIRST_BUSINESS` | `building` | Standard |
| 14 | `business_portfolio_5` | Business Portfolio | Cartera empresarial | Own 5 operating businesses simultaneously. | Posee 5 empresas operativas simultáneamente. | target = 5 | `current_state` | `EXPO_PUBLIC_PG_ACH_BUSINESS_PORTFOLIO_5` | `building` | Standard |
| 15 | `corporate_emperor_15` | Corporate Emperor | Emperador corporativo | Own 15 operating businesses simultaneously. | Posee 15 empresas operativas simultáneamente. | target = 15 | `current_state` | `EXPO_PUBLIC_PG_ACH_CORPORATE_EMPEROR_15` | `building` | Standard |
| 16 | `diversified_portfolio` | Smart Diversification | Diversificación inteligente | Operate 5 distinct business sectors at the same time. | Opera 5 sectores empresariales distintos a la vez. | target = 5 | `current_state` | `EXPO_PUBLIC_PG_ACH_DIVERSIFIED_PORTFOLIO` | `layers` | Standard |
| 17 | `diversified_empire_all` | Diversified Empire | Imperio diversificado | Own active companies across all 11 business sectors. | Posee empresas activas de los 11 sectores disponibles. | target = 12 | `current_state` | `EXPO_PUBLIC_PG_ACH_DIVERSIFIED_EMPIRE_ALL` | `layers` | Standard |
| 18 | `business_perfection` | Business Perfection | Perfección empresarial | Fully upgrade any company to its sector's max core level. | Mejora al nivel principal máximo cualquiera de tus empresas. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_BUSINESS_PERFECTION` | `sparkles` | Standard |
| 19 | `holding_architect` | Corporate Architect | Arquitecto corporativo | Form your first corporate Holding group. | Crea tu primer grupo Holding corporativo. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_HOLDING_ARCHITECT` | `landmark` | Standard |
| 20 | `ecosystem_builder` | Synergy Network | Red de Sinergias | Establish 2 active ecosystem links between companies. | Crea 2 vínculos de ecosistema activos entre tus empresas. | target = 2 | `current_state` | `EXPO_PUBLIC_PG_ACH_ECOSYSTEM_BUILDER` | `network` | Standard |
| 21 | `everything_connected` | Everything Is Connected | Todo está conectado | Maintain 5 active ecosystem links simultaneously. | Mantén 5 vínculos empresariales activos dentro del ecosistema. | target = 5 | `current_state` | `EXPO_PUBLIC_PG_ACH_EVERYTHING_CONNECTED` | `network` | Standard |
| 22 | `first_investor` | First Investment | Mi primera inversión | Acquire any stock, cryptocurrency, or real estate asset. ⚠️ comma | Compra cualquier acción, criptomoneda o inmueble. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_FIRST_INVESTOR` | `candlestick` | Standard |
| 23 | `shareholder_5` | Shareholder | Accionista | Hold shares in 5 different stock companies at once. | Posee acciones de 5 compañías distintas simultáneamente. | target = 5 | `current_state` | `EXPO_PUBLIC_PG_ACH_SHAREHOLDER_5` | `candlestick` | Standard |
| 24 | `stock_monopolist` | 100% Buyout | Control del 100% | Acquire 100% controlling shares of a public stock company. | Adquiere el 100% de las acciones de una empresa cotizada. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_STOCK_MONOPOLIST` | `crown` | Standard |
| 25 | `intelligent_investor` | The Intelligent Investor | El inversor inteligente | Close an asset sale with positive realized profit. | Obtén beneficio neto realizado positivo al vender un activo. | target = 1 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_INTELLIGENT_INVESTOR` | `trending_up` | Standard |
| 26 | `market_wolf_1m` | Market Wolf | Lobo del mercado | Accumulate $1M in realized net investment profit. | Acumula $1M de beneficio neto realizado en inversiones. | targetMoney >= $1000000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_MARKET_WOLF_1M` | `trending_up` | Standard |
| 27 | `wall_street_master_100m` | Wall Street Master | Maestro de Wall Street | Accumulate $100M in realized net investment profit. | Acumula $100M de beneficio neto realizado en inversiones. | targetMoney >= $100000000.00 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_WALL_STREET_MASTER_100M` | `crown` | Standard |
| 28 | `digital_revolution` | Digital Revolution | Revolución digital | Own your first cryptocurrency position. | Realiza tu primera inversión en criptomonedas. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_DIGITAL_REVOLUTION` | `coins` | Standard |
| 29 | `real_estate_mogul` | Skyline Baron | Barón Inmobiliario | Own 3 investment properties simultaneously. | Posee 3 inmuebles en cartera simultáneamente. | target = 3 | `current_state` | `EXPO_PUBLIC_PG_ACH_REAL_ESTATE_MOGUL` | `home` | Standard |
| 30 | `real_estate_king_10` | Real Estate King | Rey de los inmuebles | Own 10 investment properties simultaneously. | Posee 10 propiedades inmobiliarias simultáneamente. | target = 10 | `current_state` | `EXPO_PUBLIC_PG_ACH_REAL_ESTATE_KING_10` | `home` | Standard |
| 31 | `diversified_investor` | Diversified Portfolio | Cartera diversificada | Hold stocks, cryptocurrency, and real estate at the same time. ⚠️ comma | Posee acciones, criptomonedas e inmuebles al mismo tiempo. | target = 3 | `composite` | `EXPO_PUBLIC_PG_ACH_DIVERSIFIED_INVESTOR` | `layers` | Standard |
| 32 | `coffee_empire` | Coffee Empire | Imperio del café | Reach max franchise level (Lv. 5) in a Coffee Roastery. | Alcanza el nivel máximo de franquicia (Niv. 5) en una cafetería. | target = 5 | `current_state` | `EXPO_PUBLIC_PG_ACH_COFFEE_EMPIRE` | `coffee` | Standard |
| 33 | `gaming_legend` | Gaming Legend | Leyenda de los videojuegos | Publish 10 acclaimed video games (score 8.2+). | Publica 10 videojuegos de calidad excelente (nota 8.2+). | target = 10 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_GAMING_LEGEND` | `gamepad` | Incremental |
| 34 | `software_giant` | Software Giant | Gigante del software | Unlock all 6 enterprise modules in a Cloud SaaS startup. | Desbloquea los 6 módulos disponibles en una startup Cloud SaaS. | target = 6 | `current_state` | `EXPO_PUBLIC_PG_ACH_SOFTWARE_GIANT` | `cloud` | Standard |
| 35 | `future_mobility` | Future Mobility | Movilidad del futuro | Unlock all 4 EV vehicle models in an EV Automaker. | Desbloquea los 4 modelos eléctricos en un fabricante EV. | target = 4 | `current_state` | `EXPO_PUBLIC_PG_ACH_FUTURE_MOBILITY` | `car` | Standard |
| 36 | `esports_champion` | Arena Champion | Campeón de Arena | Win your first Esports Club tournament trophy. | Consigue tu primer trofeo en el Club de Esports. | target = 1 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_ESPORTS_CHAMPION` | `trophy` | Standard |
| 37 | `esports_king_10` | Esports King | Rey de los esports | Win 10 Esports tournament trophies. | Gana 10 torneos en tu Club de Esports. | target = 10 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_ESPORTS_KING_10` | `trophy` | Incremental |
| 38 | `auction_master` | Master Auctioneer | Maestro Subastador | Sell 3 lots through your Auction House. | Vende 3 lotes en tu Casa de Subastas. | target = 3 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_AUCTION_MASTER` | `gavel` | Incremental |
| 39 | `collectors_eye_10` | Collector's Eye | Ojo de coleccionista | Complete 10 profitable sales of restored auction lots. | Completa 10 ventas rentables de lotes restaurados en subastas. | target = 10 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_COLLECTORS_EYE_10` | `gavel` | Incremental |
| 40 | `master_of_skies` | Master of the Skies | Dominio de los cielos | Unlock all 6 aviation regions in a Global Airline. | Desbloquea las 6 regiones aéreas en una Aerolínea Global. | target = 6 | `current_state` | `EXPO_PUBLIC_PG_ACH_MASTER_OF_SKIES` | `plane` | Standard |
| 41 | `elite_banker` | Elite Banker | Banquero de élite | Reach Neobank Charter Lv. 5, unlock all 4 products, and maintain >=18% liquidity reserve. ⚠️ comma | Alcanza licencia Niv. 5, los 4 productos y >=18% de reserva de liquidez en Neobanco. | target = 6 | `composite` | `EXPO_PUBLIC_PG_ACH_ELITE_BANKER` | `landmark` | Standard |
| 42 | `city_builder_10` | City Builder | Constructor de ciudades | Complete 10 property development construction projects. | Completa 10 proyectos de construcción en Promotora Inmobiliaria. | target = 10 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_CITY_BUILDER_10` | `hammer` | Incremental |
| 43 | `fashion_icon_10` | Fashion Icon | Icono de la moda | Launch 10 collections from your Fashion House. | Lanza 10 colecciones desde tu Casa de Moda. | target = 10 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_FASHION_ICON_10` | `shirt` | Incremental |
| 44 | `ai_pioneer` | AI Pioneer | Pionero de la IA | Train and unlock all 4 foundation models in an AI Lab. | Entrena y desbloquea los 4 modelos avanzados en el Laboratorio de IA. | target = 4 | `current_state` | `EXPO_PUBLIC_PG_ACH_AI_PIONEER` | `brain` | Standard |
| 45 | `crisis_proof` | Steel Nerves | Nervios de Acero | Resolve 3 executive crisis dilemmas. | Resuelve 3 crisis ejecutivas. | target = 3 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_CRISIS_PROOF` | `shield` | Incremental |
| 46 | `first_car` | First Car | Mi primer coche | Purchase your first luxury car. | Compra tu primer coche de lujo. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_FIRST_CAR` | `car` | Standard |
| 47 | `dream_garage_10` | Dream Garage | Garaje de ensueño | Own 10 different luxury vehicles (cars, jets, or yachts). ⚠️ comma | Posee 10 vehículos diferentes (coches, aeronaves o yates). | target = 10 | `current_state` | `EXPO_PUBLIC_PG_ACH_DREAM_GARAGE_10` | `car` | Standard |
| 48 | `master_of_seas` | Master of the Seas | Dueño de los mares | Purchase your first luxury yacht. | Compra tu primer yate privado. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_MASTER_OF_SEAS` | `anchor` | Standard |
| 49 | `executive_class` | Executive Class | Clase ejecutiva | Purchase your first private aircraft. | Compra tu primera aeronave privada. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_EXECUTIVE_CLASS` | `plane` | Standard |
| 50 | `first_estate` | Tycoon's Home | Hogar de magnate | Acquire your first luxury estate in Residence Vault. | Adquiere tu primera residencia de lujo en Bóveda. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_FIRST_ESTATE` | `home` | Standard |
| 51 | `wealth_sanctuary` | Wealth Sanctuary | Refugio de riqueza | Store gold, silver, and diamonds inside your vault at the same time. ⚠️ comma | Guarda oro, plata y diamantes en tu bóveda simultáneamente. | target = 3 | `composite` | `EXPO_PUBLIC_PG_ACH_WEALTH_SANCTUARY` | `gem` | Standard |
| 52 | `vault_titan` | Vault Sovereign | Titán de la Bóveda | Store 30 ingots or diamond carats inside your private vault. | Guarda 30 lingotes o quilates de diamante en tu bóveda privada. | target = 30 | `current_state` | `EXPO_PUBLIC_PG_ACH_VAULT_TITAN` | `gem` | Standard |
| 53 | `collector_elite` | Curator Elite | Coleccionista de Élite | Acquire 4 rare pieces across your luxury collections. | Consigue 4 piezas exclusivas en tus colecciones de lujo. | target = 4 | `current_state` | `EXPO_PUBLIC_PG_ACH_COLLECTOR_ELITE` | `gem` | Standard |
| 54 | `legendary_collector` | Legendary Collector | Coleccionista legendario | Complete an entire luxury collection category. | Completa íntegramente una categoría de colección de lujo. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_LEGENDARY_COLLECTOR` | `sparkles` | Standard |
| 55 | `taps_100` | The Beginning | El comienzo | Perform 100 valid taps in the earnings zone. | Realiza 100 toques válidos en la zona de ingresos. | target = 100 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_TAPS_100` | `pointer` | Incremental |
| 56 | `taps_1000` | Hard Work | Trabajo constante | Perform 1,000 valid taps in the earnings zone. ⚠️ comma | Realiza 1.000 toques válidos en la zona de ingresos. | target = 1000 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_TAPS_1000` | `pointer` | Incremental |
| 57 | `taps_10000` | Golden Hands | Manos de oro | Perform 10,000 valid taps in the earnings zone. ⚠️ comma | Realiza 10.000 toques válidos en la zona de ingresos. | target = 10000 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_TAPS_10000` | `zap` | Incremental |
| 58 | `tap_level_5` | Money Machine | Máquina de dinero | Upgrade tap earnings to Level 5. | Mejora tus ingresos por toque hasta el nivel 5. | target = 5 | `current_state` | `EXPO_PUBLIC_PG_ACH_TAP_LEVEL_5` | `zap` | Standard |
| 59 | `tap_level_10` | Earning Power | Poder adquisitivo | Upgrade tap earnings to Level 10. | Mejora tus ingresos por toque hasta el nivel 10. | target = 10 | `current_state` | `EXPO_PUBLIC_PG_ACH_TAP_LEVEL_10` | `zap` | Standard |
| 60 | `tap_level_max` | Absolute Mastery | Maestría absoluta | Reach the maximum tap earnings level (Lv. 20). | Alcanza el nivel máximo de ingresos por toque (Niv. 20). | target = ECONOMY_CONFIG.MAX_TAP_LEVEL | `current_state` | `EXPO_PUBLIC_PG_ACH_TAP_LEVEL_MAX` | `crown` | Standard |
| 61 | `contracts_claimed_1` | First Assignment | Primer encargo | Complete and claim your first daily contract. | Completa y reclama tu primer contrato diario. | target = 1 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_CONTRACTS_CLAIMED_1` | `calendar` | Standard |
| 62 | `contracts_full_day_1` | Productive Day | Día productivo | Complete and claim all 3 daily contracts on a single day. | Completa y reclama los 3 contratos de un mismo día. | target = 1 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_CONTRACTS_FULL_DAY_1` | `calendar` | Standard |
| 63 | `contracts_claimed_10` | Trusted Professional | Profesional de confianza | Claim 10 daily contracts in total. | Reclama 10 contratos diarios en total. | target = 10 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_CONTRACTS_CLAIMED_10` | `calendar` | Incremental |
| 64 | `daily_streak_7` | Perfect Week | Una semana perfecta | Complete a 7-day Daily Contracts streak. | Completa una racha de 7 días en Contratos Diarios. | target = 7 | `peak_milestone` | `EXPO_PUBLIC_PG_ACH_DAILY_STREAK_7` | `flame` | Standard |
| 65 | `contracts_claimed_50` | Disciplined Executive | Ejecutivo disciplinado | Claim 50 daily contracts in total. | Reclama 50 contratos diarios en total. | target = 50 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_CONTRACTS_CLAIMED_50` | `calendar` | Incremental |
| 66 | `contracts_claimed_100` | Business Commitment | Compromiso empresarial | Claim 100 daily contracts in total. | Reclama 100 contratos diarios en total. | target = 100 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_CONTRACTS_CLAIMED_100` | `flame` | Incremental |
| 67 | `against_all_odds` | Against All Odds | Contra todo pronóstico | Resolve 5 executive crises with decisive positive corporate impact. | Resuelve 5 crisis ejecutivas con impacto corporativo positivo. | target = 5 | `cumulative_counter` | `EXPO_PUBLIC_PG_ACH_AGAINST_ALL_ODDS` | `shield` | Incremental (Hidden) |
| 68 | `exclusive_acquisition` | Exclusive Acquisition | Mi primera adquisición exclusiva | Acquire a pinnacle flagship asset (Emerald Isle, Private Citadel, Boing 747 VIP, or Lurssena Megayacht). ⚠️ comma | Adquiere una pieza cumbre exclusiva (Isla Esmeralda, Ciudadela Privada, Boing 747 VIP o Megayate Lurssena). | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_EXCLUSIVE_ACQUISITION` | `eye` | Standard (Hidden) |
| 69 | `ultimate_rival` | The Ultimate Rival | El rival definitivo | Surpass the #1 billionaire to claim #1 on the Capital 100 ranking. | Supera al rival #1 y lidera el ranking Capital 100. | target = 1 | `one_time` | `EXPO_PUBLIC_PG_ACH_ULTIMATE_RIVAL` | `crown` | Standard (Hidden) |
| 70 | `obsidian_legend` | The Obsidian Legend | La leyenda de Obsidian | Unlock all 69 other permanent achievements in Capital Boss. | Desbloquea los otros 69 logros permanentes de Capital Boss. | target = 69 | `meta_catalog` | `EXPO_PUBLIC_PG_ACH_OBSIDIAN_LEGEND` | `star` | Incremental (Hidden) |

---

## 4. Phase 1.4 Implemented Architecture: Sync, Ownership & Save Schema v15

- **Save Schema Migration (`SAVE_SCHEMA_VERSION = 15`):**
  - SQLite table schema (`save_slots`) unchanged; added optional `GameState.playGamesSync` (`ownerPlayerId`, `ownerBoundAtMs`, `records`, `lastSuccessfulSyncAtMs`, `lastReconciledAtMs`).
  - Legacy `syncedToPlayGames` booleans are preserved intact on v14→v15 migration, but are **never trusted** as proof of sync to a newly bound account (`records` starts empty on first explicit bind).
  - **Local ownership limitation:** Local save ownership metadata protects honest players against accidental cross-account contamination; it is not tamper-proof against deliberately modified save files. Future multiplayer economy features will enforce server-authoritative validation on Supabase.
- **Approved Backup / Import Ownership Policy:**
  - Unbound imported save → remains unbound until explicit confirmation.
  - Same-owner imported save → preserves ownership and reconciles safely.
  - Different-owner imported save → preserves original ownership, keeps local progression, and blocks sync with the currently signed-in different account (no unlink/transfer bypass).
- **15 Incremental Achievements Audit (Absolute `setStepsImmediate`):**

| Local ID | Remote ID | Source | Max Steps | Conversion | Monotonic | Completion |
| :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| `gaming_legend` | `CgkIqIrr3JwEEAIQJQ` | `counters.excellentGamesReleased` | 10 | `clampInt(raw, 0, 10)` | Yes | Converges to 10 |
| `esports_king_10` | `CgkIqIrr3JwEEAIQRQ` | `counters.esportsTournamentsWon` | 10 | `clampInt(raw, 0, 10)` | Yes | Converges to 10 |
| `auction_master` | `CgkIqIrr3JwEEAIQCQ` | `counters.auctionsWonAndSold` | 3 | `clampInt(raw, 0, 3)` | Yes | Converges to 3 |
| `collectors_eye_10` | `CgkIqIrr3JwEEAIQKg` | `counters.profitableRestoredAuctions` | 10 | `clampInt(raw, 0, 10)` | Yes | Converges to 10 |
| `city_builder_10` | `CgkIqIrr3JwEEAIQPA` | `counters.propertyProjectsCompleted` | 10 | `clampInt(raw, 0, 10)` | Yes | Converges to 10 |
| `fashion_icon_10` | `CgkIqIrr3JwEEAIQPQ` | `counters.fashionCollectionsLaunched` | 10 | `clampInt(raw, 0, 10)` | Yes | Converges to 10 |
| `crisis_proof` | `CgkIqIrr3JwEEAIQBQ` | `counters.crisesResolved` | 3 | `clampInt(raw, 0, 3)` | Yes | Converges to 3 |
| `taps_100` | `CgkIqIrr3JwEEAIQIA` | `profile.totalTaps` | 100 | `clampInt(raw, 0, 100)` | Yes | Converges to 100 |
| `taps_1000` | `CgkIqIrr3JwEEAIQCw` | `profile.totalTaps` | 1000 | `clampInt(raw, 0, 1000)` | Yes | Converges to 1000 |
| `taps_10000` | `CgkIqIrr3JwEEAIQFw` | `profile.totalTaps` | 10000 | `clampInt(raw, 0, 10000)` | Yes | Converges to 10000 |
| `contracts_claimed_10` | `CgkIqIrr3JwEEAIQOQ` | `dailyContracts.totalContractsClaimed` | 10 | `clampInt(raw, 0, 10)` | Yes | Converges to 10 |
| `contracts_claimed_50` | `CgkIqIrr3JwEEAIQHw` | `dailyContracts.totalContractsClaimed` | 50 | `clampInt(raw, 0, 50)` | Yes | Converges to 50 |
| `contracts_claimed_100` | `CgkIqIrr3JwEEAIQGA` | `dailyContracts.totalContractsClaimed` | 100 | `clampInt(raw, 0, 100)` | Yes | Converges to 100 |
| `against_all_odds` | `CgkIqIrr3JwEEAIQMg` | `counters.positiveCrisesResolved` | 5 | `clampInt(raw, 0, 5)` | Yes | Converges to 5 (Hidden) |
| `obsidian_legend` | `CgkIqIrr3JwEEAIQIw` | `unlockedNonMetaCount` | 69 | `clampInt(raw, 0, 69)` | Yes | Converges to 69 (Hidden) |

- **Delivery semantics:** `unlockImmediate` and `setStepsImmediate` returning success are recorded as `sdk_accepted` (not assumed remotely persisted); `ACHIEVEMENT_UNLOCKED` status or fresh (`isStale === false`) `load()` confirmation records `remotely_confirmed`. Cached (`isStale === true`) snapshots never promote items to `remotely_confirmed`, and fresh snapshots showing missing unlocks/steps safely demote unconfirmed `sdk_accepted` records back to `pending`. Remote state never mutates local unlocks, counters, or rewards.
- **Phase 1.4.1 hardening:**
  - **Corrupted ownership lockdown:** If `ownerPlayerId` is missing/corrupted while prior binding evidence exists (`ownerBoundAtMs`, synced records, or sync timestamps), `ownershipCorrupted: true` locks the save as `owner_mismatch` to prevent silent re-binding.
  - **Durable binding order:** `bindPlayGamesOwner` persists the owner via `saveGameSnapshot` *before* mutating in-memory state or dispatching any achievement submission.
  - **Native identity guard:** `unlockAchievementAsync`, `setAchievementStepsAsync`, and `loadAchievementsAsync` verify `PlayersClient.getCurrentPlayer()` against `expectedPlayerId` before touching `AchievementsClient` (returning `account_mismatch` without logging raw IDs). Note: already-dispatched Play Services tasks cannot be cancelled retroactively by the client SDK.
  - **Batch continuation & foreground recovery:** Remaining pending items beyond `SYNC_MAX_OPS_PER_BATCH` (10) schedule a `1.5s` continuation timer so all 70 achievements converge; transient failures schedule a foreground retry timer matching exponential backoff so reconnection recovers without restarting the app. `OnActivityDestroys` resolves any pending achievements UI promise safely.

---

## 5. Google Play Console Setup Checklist (Manual Actions)

1. Open **Google Play Console → Capital Boss (`com.capitalboss.app`) → Grow users (Aumentar usuarios) → Play Games Services → Setup and management → Configuration**.
2. Choose **Yes, my game already uses Google APIs** (only if reusing the existing linked Google Cloud project) or **No, my game doesn't use Google APIs** to let Play Console create/link one cleanly. Do **not** create redundant Cloud projects.
3. Configure the **OAuth consent screen** (app name: *Capital Boss*, support email: `support@wildmindgames.com`, privacy policy: `https://wildmindgames.com/games/capital-boss/privacy`).
4. Add **Android OAuth 2.0 credentials** for package `com.capitalboss.app` with:
   - **Play App Signing SHA-1** (Play Console → *Test and release → App integrity → App signing key certificate*).
   - **EAS Upload Key SHA-1** (Play Console → *App integrity → Upload key certificate*, or `eas credentials -p android` — SHA-1 only, never private keystore!).
   - *(Optional)* Local debug keystore SHA-1 if running local debug APKs.
5. Add tester Gmail accounts under **Play Games Services → Setup and management → Testers** (mandatory before publication so sign-in works in testing).
6. Copy the public numeric **Project ID** (12 digits approx., **not** a secret) for `EXPO_PUBLIC_PLAY_GAMES_APP_ID` in Phase 1.2.
7. Update **Google Play Data Safety** before releasing Phase 1 (`1.0.3`) to declare Play Games Services player profile/ID and achievement progression data (encrypted in transit).
8. **Do NOT publish** Play Games Services configuration or achievements until Phase 1.2 is reviewed and approved.

---

## 6. Official Sources
- Play Games Services v2 Android setup: https://developer.android.com/games/pgs/android/android-start
- Play Games Services achievements (limits, XP, bulk import): https://developer.android.com/games/pgs/achievements
- `AchievementsClient` API (`unlockImmediate`, `setStepsImmediate`): https://developers.google.com/android/reference/com/google/android/gms/games/AchievementsClient
- Play Games Services v2 Maven artifact verified: `com.google.android.gms:play-services-games-v2:22.1.0`
- Expo Modules API & `ApplicationLifecycleListener`: https://docs.expo.dev/modules/overview/
