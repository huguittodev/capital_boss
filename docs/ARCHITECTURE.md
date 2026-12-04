# Architecture — Capital Boss

## 1. Layered Module Structure

```text
src/
├── app/            # Expo Router file-based routes & navigation shells
├── features/       # Screen-level UI modules (overview, businesses, investments, assets, profile)
│   └── businesses/ # Includes modular sector detail views (`sectors/` registry + `components/`)
├── components/     # Reusable UI primitives (cards, money displays, charts)
├── stores/         # Zustand state orchestration bridging UI <-> Engine <-> SQLite
├── engine/         # Pure TypeScript economic & simulation core (NO RN/Expo/DB imports)
│   └── sectors/    # Typed SectorEngineAdapter modules & registry per business sector
├── database/       # Expo SQLite client, atomic persistence & versioned migrations
├── services/       # External service abstractions (AdsService, AnalyticsService, SoundService)
├── config/         # Centralized balance constants & sector definitions
├── locales/        # i18next setup + en.json / es.json translations
├── theme/          # Design tokens (colors, typography, spacing, radii)
├── hooks/          # Centralized lifecycle hooks (useGameLoop)
└── utils/          # Pure formatting helpers (formatMoney, formatDuration)
tests/              # Jest unit tests & balance Monte Carlo simulations
docs/               # Architecture, GDD, Economy Engine & Roadmap documentation
```

## 2. Dependency Direction Rules

```text
src/app ──▶ src/features ──▶ src/components
                │                  │
                ▼                  ▼
           src/stores ──────▶ src/theme & src/locales
           │        │
           ▼        ▼
     src/engine   src/database & src/services & src/config
```

- `src/engine/` MUST NEVER import from `src/stores`, `src/database`, `src/services`, `src/features`, `src/app`, `react`, `react-native`, or `expo*`.
- `src/config/` may be imported by `src/engine/` and `src/stores/` as pure data/constants.
- `src/services/` exposes interfaces (`AdsService`, `AnalyticsService`) and wrappers (`SoundService` via `expo-audio` + `expo-haptics` configured with `interruptionMode: 'mixWithOthers'` so background player music is never interrupted) so `src/stores/` never couples directly to Google AdMob, Firebase, or native audio details.

## 3. Domain Model Contracts (`src/engine/types.ts`)
- **`MoneyString`**: Canonical decimal string (`"1250.00"`) backed by `Decimal.clone({ precision: 40 })`.
- **`PlayerProfile`**: Balance, lifetime earnings, tap metrics, and `claimedRewardIds` for idempotency.
- **`BusinessEntity`**: Sector ID, level, headcount, hourly revenue/expense baselines, reputation, market share, debt, valuation, and growth strategy.
- **`EconomySnapshot`**: Current macro cycle (`expansion | peak | contraction | recovery`), inflation/interest rates, labor cost index, sector multipliers, and active `MarketEvent` entries.
- **`GameState`**: Versioned root snapshot (`schemaVersion: 2`) containing `profile`, `businesses` (with optional `taxiState`, `itState`, `shopPricingMode`), `ownedFacilities`, `ownedItems`, `ownedCollectionIds`, `selectedCardId`, `economy`, `rng`, `lastTickAtMs`, and `lastSavedAtMs`.

## 4. Persistence & App Lifecycle Strategy
- **Local Storage:** `expo-sqlite` stores serialized `GameState` snapshots in `save_slots` and append-only ledger rows in `transactions`, governed by `DATABASE_MIGRATIONS` (`src/database/migrations.ts`).
- **Atomic Saves:** Updates to `save_slots` and corresponding `transactions` execute inside a single SQLite transaction (`withTransactionAsync`).
- **Background / Offline Handling:**
  - When `AppState` moves to `background`/`inactive` or every `AUTOSAVE_INTERVAL_MS` (10s), the current state is persisted with `lastTickAtMs`.
  - When returning to `active`, the engine computes offline earnings analytically over `min(nowMs - lastTickAtMs, MAX_OFFLINE_HOURS * 3600 * 1000)` without running per-second loops.
  - Clock rollback protection: if `nowMs < lastTickAtMs`, elapsed time clamps to `0`.

## 5. Testing Pyramid
1. **Unit Tests (`tests/engine/`):** Money arithmetic, rounding, overflow safety, seeded PRNG determinism, offline integration, and invariant assertions.
2. **Monte Carlo Balance Simulations (Phase 1+):** Pure Node/Jest scripts simulating 30-day player progression curves under deterministic seeds.
3. **E2E Flows (Phase 2+):** Maestro mobile UI tests on Android/iOS builds.

## 6. Local Development & Testing Workflow
- **Phase 0 & Phase 1:** Run directly in **Expo Go** on Android/iOS over Wi-Fi (`npx expo start`) because only Expo Go-compatible modules are installed.
- **Phase 2+ (Native AdMob / Firebase):** Transition to **Expo Development Build** (`expo-dev-client`), compiling APKs via **EAS Build** in the cloud or locally with Android Studio.
