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
5. Sector lifecycle & automation boundaries (`gameStudio.ts` peak/maturity/catalog phase steps, review reveals, boost expiries, and `saas.ts` 5m Live-Ops/executive automation & B2B SLA contract expiries).
6. Segment cash + sub-cent carry settlement occurs *before* the boundary transition at $t_{k+1}$, ensuring stock dividends and Game Studio / SaaS rates respond identically between `3600 × 1s` and `1 × 3600s` (and `8 × 1h` vs `1 × 8h`).
7. When elapsed offline time exceeds `MAX_OFFLINE_HOURS` (`8h`), simulation advances `[start, start + 8h]` and shifts timeline anchors forward cleanly to `nowMs` so dead time is never re-simulated.

## 4. Domain-Separated Seeded PRNG & Transaction Sequencing
- `src/engine/prng.ts` provides `DomainRngStreams` (`market`, `economy`, `gameplay`) derived cleanly from the base Mulberry32 seed (`createDomainRngStreams`).
- Player actions/UI choices use `gameplay`, market ticks use `market`, and macro cycles/events/crises use `economy`, preventing player taps or purchases from perturbing market or macro sequences.
- `src/engine/txHelpers.ts` assigns transaction IDs via monotonic `profile.nextTxSeq` (`tx-s1`, `tx-s2`, ...) without consuming any PRNG state.

## 5. Living Economy State Machine (Phase 2 Target)
- **Macro Cycle:** Transitions probabilistically (`expansion` → `peak` → `contraction` → `recovery`) driven by the seeded PRNG on scheduled macro ticks.
- **Interest Rates & Inflation:** Affect business debt service costs, bond yields, and operating expense multipliers.
- **Financial Newspaper Events:** Timed `MarketEvent` records referencing i18n keys (`titleKey`, `summaryKey`) and mathematical sector multipliers (`revenueMultiplier`, `expenseMultiplier`).
- **Executive Decisions:** High-impact events optionally attach a player decision prompt (e.g., *Hedge energy costs* vs. *Absorb spike & protect market share*).

- **Storage vs Simulation Limits:** `ECONOMY_CONFIG.MARKET_HISTORY_LENGTH` (`128` points per asset) bounds only stored chart samples using a circular ring buffer inside `advanceMarketPrices` / `advanceSimulationTo` — it never truncates simulated price ticks. Separately, background/offline progression is capped at `ECONOMY_CONFIG.MAX_OFFLINE_HOURS` (`8` hours per offline gap), after which timeline anchors advance cleanly to `nowMs` so skipped time is never re-credited.
- **Hot-Path Caching & Safe-Haven Commodities:** `advanceSimulationTo` precomputes `MoneyDecimal` step bounds (`PRECOMPUTED_STOCK_SPECS`, `PRECOMPUTED_CRYPTO_SPECS`, `PRECOMPUTED_COMMODITY_SPECS`) once and caches `businesses` hourly net profit between boundaries where neither macro cycle nor active events changed. Vault commodities incorporate macro `cycleDrift` (safe-haven bullish drift on `gold`/`silver` in `contraction`, luxury upside on `diamond` in `expansion`/`peak`).

## 6. Save Versioning & Migrations
- `GameState.schemaVersion` progression follows monotonic, non-reused versions:
  - `v1`: Phase 0 initial schema.
  - `v2`: Phase 1 / 2A facilities, items, cards, and initial investment portfolios.
  - `v3`: Phase 2B / 2C original 5 sectors, living economy, newspaper, crises, and base residence vault.
  - `v4`: Block 3.0 domain-separated `rngStreams`, monotonic `profile.nextTxSeq`, and `clockMeta`.
  - `v5`: Block 3A Visual Vault v2 independent chambers (`gold`/`silver`/`diamond`) and `market.commodities`.
  - `v6`: Block 3B progressive Game Studio lifecycles (`30` archived + permanent compact summary + franchises/DLC/boost/patch) and Cloud SaaS Live-Ops (`MRR` vs `MRR/720`, safe offline floor, modules, B2B SLA contracts, and bounded CTO/VP Sales/CEO automation).
  - `v7`: Block 3C.1 irreversible Empire Ranks (`5 / 8 / 12 / 18 / 25` slots preserving legacy capacity), non-destructive `HoldingEntity` groups (0 extra slots, zero double counting), and capped Ecosystem Links.
  - `v8`: Block 3C.2 `auction_house` active bidding, inspection, selective restoration, timed/auto-settled sales, non-duplicated Private Gallery curation, and unique interactive `mergerOps` operations for merged corporations.
  - `v9`: Block 3C.3 `global_airline` 6 regions, 18 airports, 4 aircraft classes with batch buying, Low-Cost / Executive / Cargo route models, safe offline fleet wear floor (65%), and Operations Director automation.
  - `v10`: Block 3C.4 `neobank` double-entry balance sheet (customer deposits strictly excluded from net worth/player balance), deposit/loan spreads, credit tiers with >=18% liquidity reserve floor, 4 fintech products, equity injections, Charter upgrades, and Lv 2 Chief Risk Officer contraction auto-shield.
  - `v11`: Block 3D `property_developer`, `fashion_house`, `ai_lab` + Coffee Franchise scaling (`0..5`) & EV Market Strategy / Supercharger Network (`0..5`).
  - `v12`: Block 3E Business Empire pacing (`pendingUpgrade` multi-minute/hour/day upgrade queues with `-50%` rewarded speedup), `adBoosts` (`6x` 30s click boost with 90s cooldown, `+40%` 4h business income boost, idempotent `2x` offline ad double), hard clicker curve, monotonic 11-sector progression ladder, actionable badges/selectors, and interactive launch readiness telemetry.
  - `v13`: Phase 1 Dynamic Daily Contracts (`dailyContracts` with frozen `referenceNetWorth` snapshots at UTC day generation, 3 difficulty tiers: `EASY 0.10%` / `MEDIUM 0.20%` / `HARD 0.30%` of `getNetWorth()` floored at `$150/$250/$400`, incremental 7-day streak bonus `+5%`→`+20%` of the 3-contract sum, arbitrary-precision `MoneyDecimal` cash targets/progress, strict eligibility checks preventing impossible contracts, UTC day rotation guarded by `clockMeta.maxObservedWallClockMs`, and idempotent `claimedRewardIds` tracking), Permanent Achievements (`achievements` with counters, Play Games sync queue readiness, and retroactive evaluation on load/migration), and 6 Exclusive Achievement-unlocked Bank Cards (`obsidian_apex`, `gilded_gavel`, `bullion_noir`, `crimson_executive`, `royal_amethyst`, `aurora_obsidian`).
  - `v14`: Expanded 70-achievement Obsidian catalog with 6 rarity tiers (`common..mythic`), 8 categories (including `earnings`, `contracts`, `secrets`), persistent monotonic historical telemetry (`peakNetWorth`, exact cost-basis-deducted `realizedInvestmentProfit`/`peakRealizedInvestmentProfit`, `profitableInvestmentSales`, `excellentGamesReleased`, `profitableRestoredAuctions`, `propertyProjectsCompleted`, `fashionCollectionsLaunched`, `positiveCrisesResolved`, `fullContractDaysCompleted`), domain-scoped evaluation (`evaluateAchievements(..., { domains })` skipping expensive full sweeps during 10-CPS tap batches), single-summary retroactive migration toasts, and centralized `getDailyContractsSummary` selector powering `DailyContractsSummaryCard` on `EarningsScreen`. See [`docs/ACHIEVEMENTS_SYSTEM.md`](./ACHIEVEMENTS_SYSTEM.md).
- Pure incremental migrations (`migrateRawGameState` in `src/engine/migrations.ts`) upgrade `v1 -> v2 -> ... -> v14` (lossless `platinum_ingot -> silver` `1:20` conversion + fair-anchored `market.commodities` initialization + lossless Block 3B Game Studio & SaaS field normalization + pre-v7 slot preservation + `holdings`/`ecosystemLinks` + `auction_house` + `global_airline` + `neobank` + Block 3D normalization + `pendingUpgrade`/`adBoosts` normalization + `dailyContracts`/`achievements` v14 counter normalization & retroactive unlock summary) and reject future unknown versions (`incompatible_version`) or malformed payloads (`corrupted`).

## 7. Sweet-Spot Difficulty, Tap Rate Limiting & 11-Sector Progression Ladder
- **Balanced Clicker Curve (`ECONOMY_CONFIG`):** Starts at `$1.00/tap` (Lv 1 -> Lv 2 costs `$150`, rewarding early Session-1 progress in ~40s without ads; Lv 5 pays `$9.00/tap` at `$9.5K` cumulative cost, mid-tier Lv 4–10 scale +56%–64% per level, and Lv 11–20 scale by `1.50x` reward / `3.00x` cost up to `$5,074.52/tap` at Lv 20). `migrateRawGameState` always synchronizes `profile.baseTapReward` from `getTapReward(tapLevel)` on load so existing saves reflect curve updates cleanly. One 30s `6x` rewarded click ad yields ~$750–$900 at ~5 CPS or up to ~$1,824 at max sustained speed, creating strong voluntary incentive while still taking meaningful progress or smart upgrades to open the `$3,500` first business without forcing ads.
- **Centralized Monotonic Tap Rate Limiter (`src/engine/tapRateLimiter.ts`):** Preserves 4-finger multitouch fluidity (`TAP_BURST_CAPACITY: 4`) while enforcing a global `MAX_TAPS_PER_SECOND: 10` sustained cap using monotonic time (`sessionClock.monotonicNowMs()`). Rejected taps return `accepted: false` with zero reward, zero `totalTaps` increment, and zero UI particles. `performTap` intentionally leaves `lastTickAtMs` untouched so continuous tapping never drops passive business income, dividends, rent, or timed settlements.
- **Upgrade Wait Timers (`src/config/upgradeTimers.ts`):** `5m -> 48h` (Starter), `10m -> 72h` (Mid), `15m -> 96h / 4d` (Late / Holdings), paired with `-50%` rewarded ad speedups (minimum 30m cut).
- **Monotonic 11-Sector Ladder:**
  1. Coffee Chain (`$3.5K` open, ~$414/h Lv 1 -> ~$54.6K/h max)
  2. Auction House (`$15K` open, ~$1.32K/h Lv 1 -> ~$162K/h passive + flips)
  3. Game Studio (`$65K` open, ~$4.4K/h Lv 1 Indie -> ~$2.2M/h max)
  4. Cloud SaaS (`$300K` open, ~$12K/h Lv 1 -> ~$12.8M/h max)
  5. EV Automaker (`$1.4M` open, ~$44K/h Lv 1 -> ~$48.5M/h max)
  6. Esports Club (`$5M` open, ~$98K/h Lv 1 -> ~$67M+/h max)
  7. Property Developer (`$16M` open, ~$315K/h Lv 1 -> ~$257M/h max)
  8. Fashion House (`$50M` open, ~$839K/h Lv 1 -> ~$321M–$590M/h max)
  9. Global Airline (`$125M` open, ~$1.52M/h Lv 1 -> ~$900M+/h max)
  10. Digital Neobank (`$300M` open, Charter Lv 1..20, ~$1.90M/h Lv 1 -> ~$650M–$1.1B/h mid-late Lv 15–16 -> ~$3.2B+/h max)
  11. AI Lab (`$900M` open, Cluster Lv 1..15 + Frontier AI, ~$5.9M/h Lv 1 -> ~$10B–$13.9B/h max)
- **Empire Rank Milestones (`EMPIRE_RANKS_CATALOG`):** `$0` (5 slots) -> `$150K` (8) -> `$10M` (12) -> `$1.5B` (18) -> `$300B` (25 slots).
