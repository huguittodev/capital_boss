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

## 8. Auction House Economy Rebalance (Phase 1.6.2 / 1.6.2.1 — Refined Candidate D3.2)

### Approved D3.2 Configuration (`src/config/auctionHouse.ts`)
- **Pricing & Fees:** `LISTED_SALE_BASE_FACTOR = '1.04'`, `LISTED_SALE_COMMISSION_RATE = '0.09'` (9%), `INSTANT_SALE_FACTOR = '0.78'` (0% commission).
- **Market Cadence & Progression:** `MARKET_REFRESH_COOLDOWN_MS = 75_000` (75s), `EXPRESS_REFRESH_BASE_COST = '1800.00'` (`1.75x/lvl`), `UPGRADE_BASE_COST = '22000.00'` (`2.25x/lvl`).
- **Reputation Scaling:** `MARKET_REPUTATION_BONUS_PER_POINT = 0.0004`, `LISTED_REPUTATION_BONUS_PER_POINT = 0.0003`.
- **Opportunity Archetypes:** `overpriced_trap` (26%, ask `1.18–1.40`, `highConditionTrap: true` parts `74–95`), `fair_tight` (40%, ask `0.96–1.10`), `solid_value` (25%, ask `0.82–0.94`), `hidden_gem` (9%, ask `0.62–0.74`).
- **Negotiation:** `NEGOTIATION_COUNTER_STICKINESS = '0.72'`, `walkawayPrice` clamped to `min(rawWalkawayRatio, reserveRatio * 0.84)`.
- **Appraisal & UX:** Deterministic FNV-1a appraiser bias `APPRAISAL_UNCERTAINTY_MAX_BIAS = 0.10` (`±10%` on `offer.id`, zero `Math.random()` or PRNG drift) with `APPRAISAL_DISPLAY_SPREAD = 0.08` (`±8%` displayed range). `getInspectedOfferVerdict` reads strictly player-visible fields (`inspected`, `askingPrice`, `estimatedMin`, `estimatedMax`) and renders `Above` / `Near` / `Below Appraisal` (explicit `"Hidden Gem"` spoiler removed). Restoration shows qualitative impact bands (`high` / `moderate` / `low`). Lightweight dismissible contextual tips appear while `auction.lotsSold < 3`.
- **Accounting:** `inspectionSpent` is recorded on acquisition and included in `totalCost` / `netProfit` without double-charging `profile.balance`. `sellAuctionLotInstant` and `claimAuctionListedLot` return full breakdown fields powering the dismissible Sale Summary card.
- **Category Unlock Levels:** `electronics` (`1`), `mobility` (`1`), `vehicles` (`2`), `watches_jewelry` (`4`), `fine_art` (`6`), `classic_luxury` (`8`).

### Backward Compatibility & Existing Category Access Policy
- `SAVE_SCHEMA_VERSION` remains **`16`** using strictly optional fields: `walkawayPrice`, `inspectionSpent`, `listedGrossPrice`, `listedCommissionFee`, `inspectionCost`, `grossSalePrice`, and `commissionFee`.
- `migrateAuctionHouseState` preserves `profitableRestoredLotsSold` (fixing the pre-existing normalization drop bug) and `playGamesSync` ownership metadata across SQLite save/load, backup recovery, export/import, and `v14 -> v15 -> v16` migrations.
- **Legacy Pending Listings:** Pre-update listed lots with a committed `listedEstimatePrice` and no `listedGrossPrice`/`listedCommissionFee` settle at the exact committed payout with `$0.00` retroactive commission.
- **Previously Unlocked Categories:** Existing owned items and pending offers/listings from `watches_jewelry`, `fine_art`, or `classic_luxury` remain 100% usable, restorable, listable, and claimable regardless of showroom level. Newly generated market lots after refresh enforce the updated `1/1/2/4/6/8` unlock levels.

### Simulation Methodology & Evidence (`scripts/simulate-auction-economy.js`)
- Runs the real `src/engine/` and `src/config/auctionHouse.ts` modules with realistic mobile interaction timings (`inspect 5s`, `negotiate 7s`, `buy 4s`, `restore 4.5s`, `list 4s`, `instant 3.5s`, `claim 3s`, `refresh 3.5s`, `upgrade 4s`), showroom passive net profit included, and strictly player-visible inputs for profiles `A`, `A2`, `B`, `C`, `D` (`E` omniscient kept strictly separate as a diagnostic upper bound).
- Independent validation seeds **`5001..5100`** (100 seeds, separate from tuning seeds `1001..1100`).

**Apples-to-Apples Comparison (Profile C, 60 independent seeds `5001..5060`, realistic timing):**

| Version | 30m Profit / NW / Lv | 60m Profit / NW / Lv | `loss%` | `exc50/s` | `exc50/g` | `medROI` |
|---|---:|---:|---:|---:|---:|---:|
| Pre-D3 Baseline | `$678.5K` / `$402.1K` / Lv 5 | `$9.25M` / `$7.34M` / Lv 9 | `0.0%` | `98.3%` | `74.4%` | `110.0%` |
| Initial D3 | `$50.6K` / `$52.6K` / Lv 2 | `$314.5K` / `$208.3K` / Lv 3 | `0.0%` | `60.5%` | `22.7%` | `55.5%` |
| **Refined D3.2** | **`$38.3K` / `$49.9K` / Lv 1** | **`$152.9K` / `$123.0K` / Lv 3** | **`0.4%`** | **`39.4%`** | **`14.9%`** | **`44.7%`** |

*(Reductions D3.2 vs Pre-D3: `-94.4%` at 30m, `-98.3%` at 60m.)*

**Player Profiles (30 active min, 100 independent seeds `5001..5100`, `$20K` start -> `$5K` post-open cash):**
- `A` (Blind beginner): `-$4.8K` realized | `$993` cash | `$16.0K` NW | Lv 1 | `49.8%` loss | `-0.1%` ROI.
- `A2` (Learning beginner): `+$35.8K` realized | `$33.3K` cash | `$48.3K` NW | Lv 1 | `8.0%` loss | `30.1%` ROI.
- `B` (Casual): `+$29.0K` realized | `$27.4K` cash | `$42.4K` NW | Lv 1 | `22.4%` loss | `24.9%` ROI.
- `C` (Experienced): `+$37.6K` realized | `$33.1K` cash | `$49.5K` NW | Lv 1 | `0.5%` loss | `43.8%` ROI.
- `D` (Optimizer): `+$40.1K` realized | `$31.2K` cash | `$49.5K` NW | Lv 1 | `0.7%` loss | `42.3%` ROI.
- *Diagnostic `E` (Omniscient — NOT a player profile):* `+$72.7K` realized | `$27.8K` cash | `$61.5K` NW | Lv 2 | `0.0%` loss | `54.6%` ROI.

**Appraisal A/B Test (Profile C, 100 independent seeds, 30m):**
- WITH Inspection: `$37.6K` median profit | `0.5%` loss | `43.8%` ROI.
- WITHOUT Inspection: `$26.1K` median profit | `23.4%` loss | `27.9%` ROI.
- Delta: **`+$11.5K` (+44.1%) and `-22.9pp` loss rate**.

**Compounding Isolation (Profile C, 60 seeds):**
- Primary driver is showroom upgrades + category access (`120m FULL $876.8K` Lv 5 vs `Upgrades OFF $185.6K` Lv 1, `4.7x`).
- Reputation contributes moderately (`120m Rep Frozen=50: $626.7K`, ~29%).
- Express refresh is non-exploitable (`120m Express ON: $866.3K`).

**Cross-System Progression & Affordability Distinction (Profile C from `$20K` start):**
- **30m:** `$33.1K` liquid cash / `$49.5K` NW (below `$65K` Game Studio cost).
- **60m:** **`$63,900` liquid cash** / `$120.9K` NW — eligible by net worth, **but still below the `$65,000` Game Studio acquisition cost in liquid cash** (requires finishing an active sale/waiting briefly).
- **120m:** `$332.9K` liquid cash / `$640.8K` NW (makes `$300K` SaaS Startup affordable; far below `$1.4M` EV Automaker).
- **Context Benchmarks:** Active Tapping `3/s` (`$20K` start, greedy upgrades): 60m `$30.0K` cash + `$547.9K` upgrades; `5/s`: 60m `$783.5K` cash + `$547.9K` upgrades. Coffee Chain (`$20K` start, aggressive reinvestment): 60m `$18.7K` NW. Real Estate Lisbon (`$25K`): 60m `$26.2K` NW (`+$1,150` rent). Daily Contracts: `$800/day` base at `$20K` NW (`0.60%` NW capped scaling).

**Honest Limitations:** Deterministic bot simulations verify mathematical invariants and comparative progression, not real human enjoyment, pacing perception, or permanent economic finality. Live playtesting and telemetry remain required.

### Pending Physical Android Verification (Consolidated `v1.0.4` Preview Build)
- [ ] Beginner contextual guidance (appears `< 3` sold lots, dismissible, auto-hides at `>= 3`).
- [ ] Appraisal ranges and range-based verdicts (`Above` / `Near` / `Below Appraisal`, visible only post-inspection).
- [ ] Negotiation feedback (accepted, countered, walked away, and error state).
- [ ] Qualitative restoration impact bands (`high` / `moderate` / `low`, no dollar spoiler).
- [ ] Instant sales (`0%` commission).
- [ ] Listed timed sales (`9%` commission).
- [ ] Transparent commission breakdown before listing.
- [ ] Positive and negative dismissible sale summary cards.
- [ ] Existing auction inventory preserved after update.
- [ ] Previously committed legacy listings settle with `$0.00` retroactive fee.
- [ ] Offline Auto-Seller settlement (commission + `inspectionSpent` margin floor).
- [ ] Achievement progression (`auction_master`, `collectors_eye_10`, `profitableRestoredLotsSold`).
- [ ] Save compatibility (reload, export/import, backup recovery, `playGamesSync` intact).
- [ ] English and Spanish localization parity and clarity.
- [ ] Small-screen readability (badges, buttons, commission rows, negotiation modal).
- [ ] Mobile responsiveness and double-tap protection.
- [ ] Natural gameplay session (~15–30 minutes).

## 9. Financial Market Economy Calibration (Phase 1.6.3.3 — `G8_balanced_plus`)

### Design Objectives & Root Causes Addressed
The Phase 1.6.3.1.1 baseline was reproduced exactly (`delta: 0.00` on seeds `50001..50020`, 7d continuous 60m cadence): `C_value` `+5,708.64%` (`30.95` closed cycles/wk, `100%` win rate), `E_dividend` `+506.45%` (`$472K` cash dividends vs `$42.8K` unrealized), and `D_momentum` `+92.37%` (`-$123K` trading loss bailed out by `$212.7K` dividends). Four structural causes were addressed without modifying save schema (`v17`), transaction fees (`0.40%` stock / `0.85%` crypto per side), asset IDs, `xoml.totalShares` (`120,000`), or the simplified financial UI:
1. **Volatility & Regime Cadence Calibration:** Lowered base 1-minute volatilities (`0.42×` stocks, `0.56×` crypto) so 24h swings feel meaningful (~`14%` stock / ~`52%` crypto) rather than white-noise guarantees, lengthened regime durations (`calm 35–95m`, `bull 30–85m`, `euphoria 14–38m`, `crash 22–60m`, `consolidation 35–95m`, `recovery 30–80m`, `stagnation 50–140m`), and increased post-crash stagnation/failure probabilities (`recovery` fails/stalls `42%`).
2. **Reduced Mechanical Mean-Reversion & Momentum Amplification:** Lowered `softPullStrength` (`0.0035` → `0.00025–0.00040`), `DISLOCATION_TRANSITION_NUDGE` (`1.25` → `1.05`), `MOMENTUM_BLEND` (`0.22` → `0.09`), and `MOMENTUM_CLAMP` (`0.06` → `0.03`).
3. **Geometric (Log-Space) Adaptive Reference EMA:** Switched `referencePrice` adaptation in `src/engine/marketRegimes.ts` from arithmetic EMA to geometric EMA (`refBase * Math.exp(pp.refAdaptPerMin * Math.log(priceNum / refBase))`), eliminating the Jensen-inequality upward ratchet on log-normal prices.
4. **Liquid Dividend Alignment:** Scaled `STOCK_CATALOG` `dividendHourlyRate` to `0.25×` (`0.10%/hr` `TSLO` to `0.60%/hr` `ADD`), keeping liquid passive dividends attractive yet cleanly below mid/late-game illiquid businesses (`SaaS 4.00%/h`, `EV 3.00%/h`, `Esports 1.95%/h`, `Property Dev 1.96%/h`, `Fashion 1.67%/h`, `Airline 1.43%/h`). Moved dividend highlight threshold into `FINANCIAL_MARKET_CONFIG.DIVIDEND_HIGHLIGHT_MIN_RATE` (`0.0045`) consumed by `marketSelectors.ts` and `marketPresentation.ts`.

### Canonical Closure Validation (Phase 1.6.3.4)
- **Diagnostic simulation mode:** 15-second subtick market steps with `maxElapsedMs: Infinity` for continuous multi-day runs (distinct from production 8-hour offline cap `MAX_OFFLINE_HOURS`).
- **Tick-level 30-day rotating-macro boundary occupancy** (`spec.fairPrice` × `SAFETY_BOUNDS`, 1-minute resolution, `6,739,200` asset-minutes per 6-seed cohort):
  - Original seeds `80001..80006`: `refCeilPct 2.5857%`, `refFloorPct 9.6033%`, `priceCeilPct 0.0088%`, `priceFloorPct 0.0074%`, `nonFinite 0`, `zeroOrNeg 0`.
  - Fresh closure seeds `91001..91006`: `refCeilPct 3.6142%`, `refFloorPct 6.4983%`, `priceCeilPct 0.0064%`, `priceFloorPct 0.0062%`, `nonFinite 0`, `zeroOrNeg 0`.
  - Combined 12-seed sample (`13,478,400` asset-minutes): `refCeilPct 3.1000%`, `priceCeilPct 0.0076%`, `nonFinite 0`. Note: prior Phase 1.6.3.3 prose (`2.581%`) vs archived `reference-boundary-analysis.json` (`0.4396%`) stemmed from two overlapping holdout tasks (`task-2534` and `task-2524`) finishing 118 seconds apart with different seed subsets of `80001..80100` against the same `G8_balanced_plus` code.
- **Fresh closure 7-day continuous strategy medians** (`91001..91012`, `n = 12`): `S0_cash 0.00%`, `S2_beginner_bh +65.38%` (`P10 +37.20%`, `P90 +114.87%`), `S3_diversified_stocks +67.17%` (`P10 +43.02%`), `S5_dividend_noreinv +142.40%` (`P10 +92.63%`, matching prior holdout `+142.81%`), `S4_crypto_bh +93.66%` (`P10 -39.53%`, `P90 +365.28%`), `S13_churn -39.10%` (`P10 -53.35%`).
- **Observable dip opportunities (8h session checks, 30d rotating):** stock `-20%` drawdown `99.81%–100%`, crypto `-35%` drawdown `99.44%–99.63%`.
- **Technical integrity:** buy/sell fee accounting, continuous vs chunked determinism, repeated-timestamp idempotency, save/reload round-trip, clock rollback safety, 8h offline cap, and invalid-order non-mutation all verified PASS.

### Backward Compatibility
- `SAVE_SCHEMA_VERSION` stays `17`.
- `normalizeRuntimeState` preserves valid positive integer `regimeDurationMinutes` (`1..1440`) and `regimeElapsedMinutes` from existing v17 saves prospectively, without resetting active regimes or clamping existing asset prices.
- Existing balances, holdings, cost basis, dividend carry, watchlists, and all 70 achievements remain untouched.

### Limitations & Future Work
- Deterministic bot simulations validate comparative economic behavior and invariants across modest seed counts, not full long-term global economic balance or real human retention. Small-sample variance explains why fresh 6-seed rotating-macro `refCeilPct` (`3.6142%`) exceeded the Phase 1.6.3.3 screening threshold (`3.0%`) even though hard `priceCeilPct` stayed negligible (`0.0064%`).
- Developer manually confirmed `16/16` financial gameplay checks and `20/20` UI/localization checks (`36/36` total) on a physical Android device. Independent Real Estate (Phase 1.6.4), Game Studio (Phase 1.6.5), and cross-system balancing (Phase 1.6.6) remain upcoming phases.
- Full reproducible closure scripts, seed manifests, discrepancy ledger, raw per-seed CSV, and canonical aggregates reside outside the repository under `/home/huguitto/capital-boss-research/phase-1.6.3.4/`.

## Game Studio G4 — Focused Hybrid (Phase 1.6.5.1, Provisional Balance)

- **Architecture:** Pure lifecycle, royalty integration, metrics, and sector adapter live in `src/engine/sectors/gameStudioLifecycle.ts` (breaking circular imports with `src/engine/simulation.ts`). Transactions, selectors, compatibility, fatigue/mastery, playtest, and critic scoring live in `src/engine/sectors/gameStudio.ts`.
- **Accounting Integrity (`GS-001`, `GS-002`):** All mutating actions (`hireGameStudioStaff`, `fireGameStudioStaff`, `startGameProject`, `chooseGamePlaytest`, `releaseGameProject`, `patchPublishedGame`, `boostPublishedGame`, `releaseGameDlc`, `retirePublishedGame`) validate structural inputs first, settle pending passive income via `advanceSimulationTo(state, nowMs, { logOfflineTransaction: false })`, and re-validate eligibility. Rejected actions leave the original state untouched. `getGameLifetimeRevenue(game)` equals `launchPayout + dlcLaunchPayout + totalRevenueEarned` (realized ongoing royalties only); `franchise.totalRevenueEarned`, `compactHistory[].totalRevenueEarned` (capped at `100`), and `studio.lifetimeStats` track realized totals without double-counting.
- **Creative Compatibility & Progression (`GS-004`, `GS-007`):** Provisional `GAME_STUDIO_G4_CONFIG` adds a 2-tier creative matrix (`strong` craft/critics, `promising` broad appeal/fans, `experimental` high variance & halved fatigue) across all 5 genres × 3 focuses. Recoverable fatigue penalizes rapid identical `(genre + focus)` repetition far more than varied focus within the same genre, allowing thoughtful specialists to thrive alongside bounded genre mastery.
- **Optional Playtest & Deterministic RNG (`GS-006`):** `startGameProject` assigns an isolated `projectSeed` (FNV-1a + SplitMix32) and commits `committedTrendingGenre`. Unrelated `gameplayRng` mutations never affect committed project outcomes. A single optional non-blocking playtest opens at `[40%, 100%)` (`polish_craft` adds `+12%` duration & `+0.45` quality; `launch_teaser` costs `5%` of budget for launch hype; `stay_on_schedule` is the safe offline default).
- **Publication & Post-Launch (`GS-003`, `GS-005`, `GS-008`):** Three differentiated fictional critics (`CritiScore Daily`, `Pixel Pulse`, `Arcade Insider`) yield a final score equal to their exact rounded mean, accompanied by 2–3 deterministic causal `reviewReasons` and a launch-ROI-based `commercialTier`. Provisional curves target a balanced launch/ongoing lifecycle (~50/50 at Indie 7.5). Post-launch Patch (max 1, preserves `originalScore`), Marketing (max 2, `30m` cooldown, no stacking), and DLC (max 1, `score >= 7.2`, mini-launch payout + revival curve) expose contextual advisor labels via `getPostLaunchAdvice`.
- **Legacy Compatibility:** `SAVE_SCHEMA_VERSION` stays `17` with additive optional fields. `normalizePublishedGame` preserves `wasTrendingLaunch` (`GS-006`) and grandfathers pre-G4 active projects and published games under `modelVersion: 'legacy'`, preserving legacy curves and entitlements.
- **Phase 1.6.5.2 Balance Refinement (`G4.1`) & Offline Performance (`GS-B05`):**
  - `indie` / `aa` front-loading improves early casual liquidity while keeping poor/rigid play unprofitable (`indie`: `$24,500` launch / `$6,400/h` base royalty; `aa`: `$210,000` launch / `$21,000/h` base royalty; legacy `$350/$290` payroll unchanged).
  - Playtest choices enforce genuine Pareto trade-offs: `polish_craft` (`3%` budget cost, `+18%` dev time, `+0.40` quality, `1.05x` royalty tail), `launch_teaser` (`4%` budget cost, `+0%` dev time, `1.20x` launch, `1.25x` fans), and `stay_on_schedule` (`$0`, `+0%` dev time, `+0.08` reliability bonus).
  - Contextual DLC demand scaling (`computeDlcCommercialMultiplier`, persisted as optional `dlcDemandMultApplied`) smoothly scales `g4` DLC launch payout and peak royalty (`peak: 1.00`, `maturity: 0.85`, `catalog: clamp(0.10, 0.50, (currentHourly/peakHourly) * 1.6)`), keeping peak/maturity DLCs attractive and exhausted late-catalog DLCs unprofitable while synchronizing `getPostLaunchAdvice`. Existing/legacy DLCs default to `1.0`.
  - Exact offline performance optimizations (`GS-B05`): precomputed `HALF_STEP_FACTORS` table, zero-`Decimal` integer-ms `getNextCurveBoundaryMs`, single-pass `topGross` tracking, early return in `advanceGameStudioSegment` when no whole cents accrue, and exact per-studio segment batching in `advanceSimulationTo`.
- **Global Economic Balance Boundary:** `G4.1` numerical parameters remain subject to Phase 1.6.6 cross-system calibration alongside Businesses, Auction House `D3.2`, Financial Markets `G8_balanced_plus`, and Real Estate `R2`.

## Global Economic Balance Calibration — `E4_focused_hybrid` (Phase 1.6.6.1)

- **Authorized Parameters (`src/config/markets.ts`):**
  - `REAL_ESTATE_CATALOG[*].baseHourlyRent` × `0.55` (`-45%` for newly acquired properties; estimated yields move from `3.83%–6.13%/h` to `~2.11%–3.37%/h`).
  - `STOCK_CATALOG[*].dividendHourlyRate` × `1.25` (`+25%` exact; top liquid stock `ADD` moves from `0.60%/h` to `0.75%/h`).
  - All other economic configs (`CRYPTO_CATALOG`, `FINANCIAL_MARKET_CONFIG` regimes/fees, `REAL_ESTATE_CONFIG`, `AUCTION_HOUSE_CONFIG` D3.2, `GAME_STUDIO_G4_CONFIG` G4.1, `BUSINESS_CATEGORIES`, `AD_BOOST_CONFIG`, `MAX_OFFLINE_HOURS = 8`) remain unchanged.
- **Existing-Player Compatibility (`SAVE_SCHEMA_VERSION = 17`, Zero Migration):**
  - **Real Estate (Approach A):** Existing `r2_v1` properties retain persisted `contractedBaseRent`, `rentalMultiplier`, `demandAtPurchase`, and `renovations`. Pre-R2 `legacy_v1` properties read `spec.legacyBaseHourlyRent ?? spec.baseHourlyRent` inside `getPropertyContractBaseRentDec` (`src/engine/realEstate.ts`), preserving 100% of pre-E4 rents. Renovations apply to the preserved contractual base; selling and reacquiring later creates a new E4 `r2_v1` contract (deterministic `rentalMultiplier` prevents reroll farming).
  - **Dividends (Approach B — Prospective):** Existing stock holdings, share counts, cost basis, realized profit, and historical dividends remain untouched; future ticks accrue at the updated rate. Because saves do not store an install-version timestamp, pending offline dividends at the first post-update resume settle prospectively at the active E4 rate.
- **Protected Systems:** `D3.2`, `G4.1`, `G8` price regimes/fees, `70` achievements (`$0` cash), `Play Games` mappings, and `AdMob`/`UMP` remain untouched.
- **Final Acceptance & Design Tradeoffs (Phase 1.6.6.2):**
  - Developer-reported manual acceptance: `15/15 PASS`.
  - Residual real estate compounding advantage at `30d` (`S09B` vs `S04B`: `5.96×–9.67×`; `S09B` vs `S10A`: `3.10×`; `S09C` renovation-focused: `$343.66M` from `$300K` vs `$26.66B` E0) is explicitly accepted as a provisional design exception for `v1.0.4` (`ACCEPTED_DESIGN_EXCEPTION`), not described as fully resolved.
  - Research limitations: `90d` diagnostic uses `n=5`, desktop Node.js benchmarks are not physical Android hardware measurements, and Phase `1.6.2.2` external archive is absent on disk.
  - Forward boundary: revisit global cross-system sinks and balance after **Phase 2 — Production Chains** introduces B2B procurement, inventory, and manufacturing capital requirements. Keep the current local-first economy strictly separated from any future server-authoritative multiplayer economy (never transfer local-first balances directly into shared multiplayer markets).
