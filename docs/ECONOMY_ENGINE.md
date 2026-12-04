# Economy Engine Specification — Capital Boss

## 1. Monetary Representation & Precision
- Engine calculations use a dedicated `MoneyDecimal` constructor (`Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN, toExpPos: 1e9, toExpNeg: -1e9 })`) in `src/engine/money.ts`.
- **Why:** Standard JavaScript `number` (IEEE-754 float64) loses integer cent accuracy above ~$90 trillion (`2^53 / 100`) and exhibits `0.1 + 0.2 !== 0.3` drift. `MoneyDecimal` guarantees exact decimal math across quadrillions, quintillions, and beyond while avoiding scientific notation in canonical `MoneyString` persistence.
- **Formatting vs. Authoritative Data:** UI components format `MoneyString` into localized compact strings (`$1.42B`, `$850.50M`) at render time only. Engine state and SQLite always store full canonical `MoneyString` values.

## 2. Economic Invariants
Every engine transition MUST preserve these invariants:
1. `balance` is never `NaN`, `Infinity`, or `-Infinity`.
2. Purchases and upgrades require `gteMoney(balance, cost)`; negative spending is rejected cleanly.
3. `totalEarnedLifetime` is monotonically non-decreasing.
4. Reward payouts (`ad_reward`, `offline_claim`) check `rewardId` against `claimedRewardIds` to guarantee at-most-once execution.
5. Clock protection (`src/engine/clockGuard.ts` + `src/services/sessionClock.ts`):
   - Active foreground sessions read from monotonic `sessionClock` (`performance.now()` offset from wall-clock anchor), preventing mid-session wall-clock rollback jitter.
   - Offline/resume transitions pass OS wall time through `guardClockAdvance`: backward shifts (`nowMs < lastTickAtMs`) rebase all live timeline anchors (`lastTickAtMs`, market, economy, active events, and active GameStudio/Esports countdowns) with `$0.00` earned, preserving remaining timer durations and immediate `+1s` foreground continuity without freezing.
   - `clockMeta.maxObservedWallClockMs` prevents duplicate offline payouts across repeated backward/forward offline jumps while crediting any strictly newer time beyond `maxObservedWallClockMs`.

## 3. Analytical & Chronological Simulation (`src/engine/simulation.ts`)
`advanceSimulationTo(state, nowMs, options)` (invoked by `settleTimeElapsed` and `useGameStore`) advances every timed subsystem in strict chronological order across event/tick boundaries:

$$\Delta \text{Cash} = \sum_{k} \left( \frac{t_{k+1} - t_k}{3{,}600{,}000} \right) \times \left( \text{StockDiv}(t_k) + \text{Rent}(t_k) + \sum_{b \in \text{Businesses}} \text{NetHourlyProfit}(b, E(t_k)) \right)$$

Boundaries processed chronologically inside $[t_{\text{start}}, t_{\text{end}}]$:
1. `market.lastUpdatedAtMs + MARKET_TICK_INTERVAL_MS` (`15_000 ms`, uncapped steps, `MARKET_HISTORY_LENGTH = 128` storage bound).
2. Active `MarketEvent` `startsAtMs` and `endsAtMs` expirations.
3. Macro cycle grid boundaries `economy.lastUpdatedAtMs + ECONOMY_CYCLE_INTERVAL_MS` (`300_000 ms`, supporting multiple rotations per call).
4. Timed event spawns (`MARKET_EVENT_COOLDOWN_MS`) and executive crisis spawns (`CRISIS_COOLDOWN_MS`).
5. Segment cash + sub-cent carry settlement occurs *before* the boundary transition at $t_{k+1}$, ensuring stock dividends respond to each 15s price step and `3600 × 1s` matches `1 × 3600s` (and `8 × 1h` matches `1 × 8h`) identically.
6. When elapsed offline time exceeds `MAX_OFFLINE_HOURS` (`8h`), simulation advances `[start, start + 8h]` and shifts timeline anchors forward cleanly to `nowMs` so dead time is never re-simulated.

## 4. Domain-Separated Seeded PRNG & Transaction Sequencing
- `src/engine/prng.ts` provides `DomainRngStreams` (`market`, `economy`, `gameplay`) derived cleanly from the base Mulberry32 seed (`createDomainRngStreams`).
- Player actions/UI choices use `gameplay`, market ticks use `market`, and macro cycles/events/crises use `economy`, preventing player taps or purchases from perturbing market or macro sequences.
- `src/engine/txHelpers.ts` assigns transaction IDs via monotonic `profile.nextTxSeq` (`tx-s1`, `tx-s2`, ...) without consuming any PRNG state.

## 5. Living Economy State Machine (Phase 2 Target)
- **Macro Cycle:** Transitions probabilistically (`expansion` → `peak` → `contraction` → `recovery`) driven by the seeded PRNG on scheduled macro ticks.
- **Interest Rates & Inflation:** Affect business debt service costs, bond yields, and operating expense multipliers.
- **Financial Newspaper Events:** Timed `MarketEvent` records referencing i18n keys (`titleKey`, `summaryKey`) and mathematical sector multipliers (`revenueMultiplier`, `expenseMultiplier`).
- **Executive Decisions:** High-impact events optionally attach a player decision prompt (e.g., *Hedge energy costs* vs. *Absorb spike & protect market share*).

## 6. Save Versioning & Migrations
- `GameState.schemaVersion` is currently `4` (`SAVE_SCHEMA_VERSION = 4`).
- Pure incremental migrations `v1 -> v2 -> v3 -> v4` live in `src/engine/migrations.ts` (`migrateRawGameState`), backfilling `profile.nextTxSeq`, deriving `rngStreams`, refunding removed legacy sectors, and enforcing strict validation against future versions or corrupted payloads.
