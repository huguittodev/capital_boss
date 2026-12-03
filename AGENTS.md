# AGENTS.md — Engineering Rules for Capital Boss

This document defines mandatory engineering conventions and architectural invariants for all contributors and AI coding agents working on **Capital Boss**.

## 1. Core Architectural Rules

1. **Pure TypeScript Economic Engine (`src/engine/`)**
   - `src/engine/` MUST remain 100% pure TypeScript.
   - Zero imports from `react`, `react-native`, `expo*`, `zustand`, `src/database`, or `src/services`.
   - All simulation ticks, offline income calculations, pricing curves, and economy transitions must be pure deterministic functions taking explicit state + inputs and returning new state + results.

2. **Arbitrary-Precision Monetary Math (`MoneyString` / `MoneyDecimal`)**
   - Never use native JavaScript `number` arithmetic (`+`, `-`, `*`, `/`) for balances, prices, revenue, debt, or net worth.
   - Always use helpers from `src/engine/money.ts` backed by `MoneyDecimal` (`decimal.js`).
   - Persist and serialize all money values as canonical decimal strings (`MoneyString`, e.g., `"1250.00"`).

3. **Analytical Offline Progression (No Per-Business Timers)**
   - Never create individual `setInterval` / `setTimeout` timers per business.
   - Foreground settlement uses a single centralized loop (`ECONOMY_CONFIG.FOREGROUND_SETTLE_INTERVAL_MS`).
   - Offline/background income must be computed analytically over elapsed `[lastTickAtMs, nowMs]` intervals (capped by `MAX_OFFLINE_HOURS` and segmented across active market event boundaries).

4. **Deterministic Simulation (Seeded PRNG)**
   - Never call `Math.random()` inside `src/engine/`.
   - Use `nextFloat` / `nextInt` from `src/engine/prng.ts` with explicit `SeededRngState` stored in `GameState`.
   - Never use generative AI APIs during normal gameplay execution.

5. **Internationalization First (`i18next`)**
   - Never hardcode visible user-facing copy inside React components.
   - Add all strings to `src/locales/en.json` and `src/locales/es.json` (English is primary; Spanish is co-initial).

6. **Service Boundaries (`src/services/`)**
   - Ads (`AdsService`) and analytics (`AnalyticsService`) must stay behind typed interfaces.
   - Keep `NoopAdsService` / test AdMob unit IDs during development; never commit production ad credentials.

7. **Persistence & Transactions (`src/database/`)**
   - State snapshots and ledger entries persist locally via `expo-sqlite` using versioned migrations (`src/database/migrations.ts`) and atomic transactions.
   - Enforce idempotent `rewardId` tracking in `PlayerProfile.claimedRewardIds` to prevent duplicate rewarded ad payouts or offline claim replays.

## 2. Verification Commands

Before concluding any implementation task, run and confirm zero errors on:

```bash
npm run typecheck
npm test
npm run lint
```

## 3. Git & Delivery Discipline

- **Never run `git commit` or `git push` automatically** unless explicitly requested by the user.
- Do not introduce stubbed/mocked gameplay features presented as complete.
- Keep `docs/` synchronized whenever domain contracts, engine formulas, or roadmap phases change.
