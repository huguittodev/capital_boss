# Architecture — Capital Boss

## 1. Layered Module Structure

```text
src/
├── app/            # Expo Router file-based routes & navigation shells
├── features/       # Screen-level UI modules (overview, businesses, investments, assets, residence, profile)
│   ├── businesses/ # Includes modular sector detail views (`sectors/` registry + `components/`)
│   └── residence/  # Visual Vault v2 screens (`ResidenceScreen`, `VaultChamberScreen`, `VaultBlockGrid`)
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
- **`GameState`**: Versioned root snapshot (`schemaVersion: 12`) containing `profile` (with monotonic `nextTxSeq`), `businesses` (including `pendingUpgrade` construction timers, progressive `gameStudioState`, Live-Ops `saasState`, interactive `auctionState`, `airlineState`, `neobankState`, `propertyDeveloperState`, `fashionState`, `aiLabState`, plus Coffee Franchise / EV Strategy evolutions and unique `mergerOps`), `adBoosts` (`tapBoostEndsAtMs`, `tapBoostMultiplier`, `incomeBoostEndsAtMs`, `incomeBoostBonusRatio`), non-destructive `holdings` (`HoldingEntity[]`), `ecosystemLinks`, `empireProgression` (irreversible wealth rank & preserved slot capacity), `ownedFacilities`, `ownedItems`, `ownedCollectionIds`, `selectedCardId`, `market` (including `stocks`, `cryptos`, and vault `commodities`), `stockHoldings`, `ownedProperties`, `cryptoHoldings`, `economy`, `newsFeed`, `pendingCrisis`, `residence` (estate, security tier, and independent `chambers` for `gold`, `silver`, and `diamond`), domain-separated `rngStreams` (`market`, `economy`, `gameplay`), `clockMeta`, `lastTickAtMs`, and `lastSavedAtMs`.
- **UI & Monetization Shell (`src/app/_layout.tsx`, `src/components/AdBannerSlot.tsx`, `src/components/OnboardingTutorialModal.tsx`, `src/services/adConsent.ts`):** Strict environment isolation (`development` / `preview` / `production` via `scripts/admobConfig.js` and `src/config/ads.ts`), Google UMP consent initialization prior to Mobile Ads SDK init (`DELAY_APP_MEASUREMENT_INIT`), profile privacy preferences entrypoint, persistent collapsible bottom banner slot, skippable 4-step interactive onboarding modal gated on hydration, actionable navigation/company badges, and buffered retention analytics (`src/services/analytics.ts`). See [`docs/ADMOB_AND_PLAY_STORE.md`](ADMOB_AND_PLAY_STORE.md).

## 4. Persistence, Backups & App Lifecycle Strategy
- **Local Storage:** `expo-sqlite` stores serialized `GameState` snapshots in `save_slots` (`main`, `main_backup`, `pre_import_backup`) and append-only ledger rows in `transactions`, governed by `DATABASE_MIGRATIONS` (`src/database/migrations.ts`) and `src/database/saveCodec.ts`.
- **Atomic Backup Rotation:** Every `saveGameSnapshot` executes inside a single SQLite `withTransactionAsync` block: it validates the existing `main` slot before promoting it into `main_backup`, writes the new snapshot, and persists transactions atomically. Corrupted `main` data never overwrites a healthy `main_backup`.
- **Explicit Recovery States & Overwrite Protection:** `loadGameStateDetailed` separates `'ok'`, `'recovered_from_backup'`, `'empty'`, `'corrupted'`, `'read_error'`, `'incompatible_version'`, and `'migration_error'`. `useGameStore` only initializes a fresh `$0` save on `'empty'` and sets `autosaveBlocked: true` on non-empty failures so broken/unread saves are never silently erased.
- **Validated Export / Import:** `exportSaveData` and `importSaveData` verify JSON structure, a dual FNV-1a corruption/truncation integrity checksum (`computeIntegrityChecksum`), schema compatibility, and full `migrateRawGameState` validation before saving a `pre_import_backup` and updating `main`.
- **Background / Offline Handling:**
  - When `AppState` moves to `background`/`inactive` or every `AUTOSAVE_INTERVAL_MS` (10s), the current state is persisted via `sessionClock`.
  - When returning to `active`, `sessionClock.syncOnResume()` and `advanceSimulationTo` run chronological simulation capped coherently at `MAX_OFFLINE_HOURS`, while `guardClockAdvance` protects against backward OS clock jumps without freezing foreground ticks.

## 5. Testing Pyramid
1. **Unit Tests (`tests/engine/`):** Money arithmetic, rounding, overflow safety, seeded PRNG determinism, offline integration, and invariant assertions.
2. **Monte Carlo Balance Simulations (Phase 1+):** Pure Node/Jest scripts simulating 30-day player progression curves under deterministic seeds.
3. **E2E Flows (Phase 2+):** Maestro mobile UI tests on Android/iOS builds.

## 6. Local Development & Testing Workflow
- **Phase 0 & Phase 1:** Run directly in **Expo Go** on Android/iOS over Wi-Fi (`npx expo start`) because only Expo Go-compatible modules are installed.
- **Phase 2+ (Native AdMob / Firebase):** Transition to **Expo Development Build** (`expo-dev-client`), compiling APKs via **EAS Build** in the cloud or locally with Android Studio.
