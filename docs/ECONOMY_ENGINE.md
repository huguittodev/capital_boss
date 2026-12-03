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
5. `elapsedMs = Math.max(0, Math.min(nowMs - lastTickAtMs, MAX_OFFLINE_MS))` protects against backward device clock manipulation and runaway offline spikes.

## 3. Analytical Offline Income Integration
Instead of ticking every second for offline periods (e.g., 8 hours = 28,800 iterations), the engine partitions `[startMs, endMs]` at active `MarketEvent` boundary timestamps (`startsAtMs`, `endsAtMs`):

$$\Delta \text{Cash} = \sum_{k} \left( \frac{t_{k+1} - t_k}{3{,}600{,}000} \right) \times \sum_{b \in \text{Businesses}} \text{NetHourlyProfit}(b, \text{Economy}(t_k))$$

Where for each business $b$ in interval $k$:

$$\text{NetHourlyProfit}(b, E) = \text{BaseRev}(b) \cdot M_{\text{cycle}}(E) \cdot M_{\text{sector}}(b, E, t_k) \cdot M_{\text{strategy}}(b) - \text{BaseExp}(b) \cdot M_{\text{labor}}(E) \cdot M_{\text{inflation}}(E)$$

This yields $O(|E_{\text{events}}| + |B|)$ time complexity regardless of whether the player was offline for 10 seconds or 8 hours.

## 4. Seeded PRNG & Reproducibility
- `src/engine/prng.ts` implements pure `Mulberry32` (`SeededRngState { seed, calls }`).
- Given identical initial `GameState` + identical timestamp sequence, any simulation produces bit-for-bit identical market events, prices, and balances.
- Enables regression testing and automated Monte Carlo balancing without stochastic flakiness.

## 5. Living Economy State Machine (Phase 2 Target)
- **Macro Cycle:** Transitions probabilistically (`expansion` → `peak` → `contraction` → `recovery`) driven by the seeded PRNG on scheduled macro ticks.
- **Interest Rates & Inflation:** Affect business debt service costs, bond yields, and operating expense multipliers.
- **Financial Newspaper Events:** Timed `MarketEvent` records referencing i18n keys (`titleKey`, `summaryKey`) and mathematical sector multipliers (`revenueMultiplier`, `expenseMultiplier`).
- **Executive Decisions:** High-impact events optionally attach a player decision prompt (e.g., *Hedge energy costs* vs. *Absorb spike & protect market share*).

## 6. Save Versioning & Migrations
- `GameState.schemaVersion` is currently `2` (`SAVE_SCHEMA_VERSION = 2`).
- Loading a v1 or partial save runs defensive normalization in `src/database/saveRepository.ts` (`ownedFacilities: []`, `ownedItems: []`, `ownedCollectionIds: []`, `selectedCardId: 'base'`) paired with SQLite schema migrations in `src/database/migrations.ts`.
