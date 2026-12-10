# Achievements System — Capital Boss

Source of truth: [`src/config/achievements.ts`](../src/config/achievements.ts)  
Pure evaluator & selectors: [`src/engine/achievements.ts`](../src/engine/achievements.ts)  
Schema version: `SAVE_SCHEMA_VERSION = 14`

---

## 1. Overview & Architecture

Capital Boss features **70 permanent achievements** across **8 categories** and **6 Obsidian rarity tiers**, awarding **6 cosmetic exclusive bank cards** and feeding the future Google Play Games v2 sync queue (`syncedToPlayGames`).

- **Pure TypeScript Evaluation:** `evaluateAchievements(state, nowMs, options)` runs strictly deterministically without touching RNG streams (`rng` / `rngStreams`), without React/Zustand dependencies, and with exact `MoneyDecimal` arithmetic for monetary milestones.
- **Irreversibility:** Once an achievement unlocks, it is permanently recorded in `state.achievements.unlocked` and never relocks if cash decreases or companies/assets are sold.
- **Domain-Scoped Optimization:** Callers such as high-frequency `tap` / `tapBatch` (`10 CPS`, `4-finger multitouch`) evaluate only `['earnings']` (skipping `getNetWorth()` and unrelated domain sweeps) unless the tap delta plausibly reaches the next locked wealth threshold.
- **No Circular Dependency on Meta Achievement:** `evaluateAchievements` evaluates all **69** non-meta achievements in Pass 1 and evaluates `obsidian_legend` in Pass 2 strictly against the count of unlocked non-meta achievements.

---

## 2. Categories & Rarity System

### Categories (`AchievementCategoryId`)
| ID | English | Spanish | Count |
| :--- | :--- | :--- | :---: |
| `empire` | Empire | Imperio | 12 |
| `businesses` | Businesses | Empresas | 9 |
| `markets` | Markets | Mercados | 10 |
| `mastery` | Mastery | Maestría | 14 |
| `luxury` | Luxury | Lujo | 9 |
| `earnings` | Earnings | Ingresos | 6 |
| `contracts` | Contracts | Contratos | 6 |
| `secrets` | Secrets | Secretos | 4 |

### Obsidian Rarity Palette (`colors.rarity`)
Color is never the sole indicator — every badge pairs its token color with its localized label (`achievements.rarities.<id>`).

| Rarity | Localized ES | Color | Background |
| :--- | :--- | :--- | :--- |
| `common` | Común | `#A1A1AA` | `rgba(161, 161, 170, 0.12)` |
| `uncommon` | Poco común | `#22C55E` | `rgba(34, 197, 94, 0.12)` |
| `rare` | Raro | `#3B82F6` | `rgba(59, 130, 246, 0.12)` |
| `epic` | Épico | `#A855F7` | `rgba(168, 85, 247, 0.12)` |
| `legendary` | Legendario | `#EAB308` | `rgba(234, 179, 8, 0.14)` |
| `mythic` | Mítico | `#F43F5E` | `rgba(244, 63, 94, 0.14)` |

---

## 3. Complete 70-Achievement Catalog

### A. Empire (`empire`, 12)
| ID | Rarity | Mode | Condition | Play Games Env Key |
| :--- | :--- | :--- | :--- | :--- |
| `net_worth_1k` | `common` | `peak_milestone` | `peakNetWorth >= $1,000.00` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_1K` |
| `net_worth_10k` | `common` | `peak_milestone` | `peakNetWorth >= $10,000.00` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_10K` |
| `net_worth_100k` | `uncommon` | `peak_milestone` | `peakNetWorth >= $100,000.00` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_100K` |
| `net_worth_1m` | `uncommon` | `peak_milestone` | `peakNetWorth >= $1,000,000.00` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_1M` |
| `rank_investor` | `rare` | `peak_milestone` | Empire Rank >= `investor` (`$10M`) | `EXPO_PUBLIC_PG_ACH_RANK_INVESTOR` |
| `net_worth_100m` | `rare` | `peak_milestone` | `peakNetWorth >= $100,000,000.00` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_100M` |
| `net_worth_1b` | `epic` | `peak_milestone` | `peakNetWorth >= $1,000,000,000.00` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_1B` |
| `rank_tycoon` | `epic` | `peak_milestone` | Empire Rank >= `tycoon` (`$1.5B`) | `EXPO_PUBLIC_PG_ACH_RANK_TYCOON` |
| `net_worth_10b` | `epic` | `peak_milestone` | `peakNetWorth >= $10,000,000,000.00` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_10B` |
| `net_worth_100b` | `legendary` | `peak_milestone` | `peakNetWorth >= $100,000,000,000.00` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_100B` |
| `rank_capital_boss` | `legendary` | `peak_milestone` | Empire Rank >= `capital_boss` (`$300B`) | `EXPO_PUBLIC_PG_ACH_RANK_CAPITAL_BOSS` |
| `net_worth_1t` | `mythic` | `peak_milestone` | `peakNetWorth >= $1,000,000,000,000.00` | `EXPO_PUBLIC_PG_ACH_NET_WORTH_1T` |

### B. Businesses (`businesses`, 9)
| ID | Rarity | Mode | Condition | Cosmetic Card |
| :--- | :--- | :--- | :--- | :--- |
| `first_business` | `common` | `one_time` | Own >= 1 operating company | — |
| `business_portfolio_5` | `uncommon` | `current_state` | Own >= 5 companies simultaneously | — |
| `corporate_emperor_15` | `epic` | `current_state` | Own >= 15 companies simultaneously | — |
| `diversified_portfolio` | `rare` | `current_state` | Operate >= 5 distinct sectors | — |
| `diversified_empire_all` | `legendary` | `current_state` | Own all 11 active sectors simultaneously | — |
| `business_perfection` | `rare` | `one_time` | Any company reaches `getBusinessUpgradeCost(b) === null` | — |
| `holding_architect` | `rare` | `one_time` | Form >= 1 Holding group | `royal_amethyst` |
| `ecosystem_builder` | `uncommon` | `current_state` | Maintain >= 2 active ecosystem links | — |
| `everything_connected` | `epic` | `current_state` | Maintain >= 5 active ecosystem links | — |

### C. Financial Markets (`markets`, 10)
| ID | Rarity | Mode | Condition | Cosmetic Card |
| :--- | :--- | :--- | :--- | :--- |
| `first_investor` | `common` | `one_time` | Own any stock, crypto, or real estate | — |
| `shareholder_5` | `uncommon` | `current_state` | Hold shares in >= 5 stocks | — |
| `stock_monopolist` | `epic` | `one_time` | Own 100% shares of a listed company | `obsidian_apex` |
| `intelligent_investor` | `uncommon` | `cumulative_counter` | `profitableInvestmentSales >= 1` (`realizedProfit > $0`) | — |
| `market_wolf_1m` | `rare` | `peak_milestone` | `peakRealizedInvestmentProfit >= $1,000,000.00` | — |
| `wall_street_master_100m` | `epic` | `peak_milestone` | `peakRealizedInvestmentProfit >= $100,000,000.00` | — |
| `digital_revolution` | `common` | `one_time` | Hold any crypto position > 0 | — |
| `real_estate_mogul` | `uncommon` | `current_state` | Own >= 3 real estate properties | — |
| `real_estate_king_10` | `legendary` | `current_state` | Own 10 real estate properties | — |
| `diversified_investor` | `rare` | `composite` | Hold stock + crypto + property simultaneously | — |

### D. Sector Mastery & Crises (`mastery`, 14)
| ID | Rarity | Mode | Condition | Cosmetic Card |
| :--- | :--- | :--- | :--- | :--- |
| `coffee_empire` | `rare` | `current_state` | Coffee Roastery `franchiseLevel >= 5` | — |
| `gaming_legend` | `epic` | `cumulative_counter` | Publish 10 games with score `>= 8.2` | — |
| `software_giant` | `rare` | `current_state` | Cloud SaaS with all 6 modules unlocked | — |
| `future_mobility` | `epic` | `current_state` | EV Automaker with all 4 models unlocked | — |
| `esports_champion` | `uncommon` | `cumulative_counter` | Win >= 1 Esports tournament trophy | — |
| `esports_king_10` | `epic` | `cumulative_counter` | Win >= 10 Esports tournament trophies | — |
| `auction_master` | `rare` | `cumulative_counter` | Sell >= 3 Auction House lots | `gilded_gavel` |
| `collectors_eye_10` | `epic` | `cumulative_counter` | Complete 10 profitable sales of restored lots | — |
| `master_of_skies` | `epic` | `current_state` | Global Airline with all 6 regions unlocked | — |
| `elite_banker` | `legendary` | `composite` | Neobank `charterLevel >= 5`, all 4 products unlocked, and `reserveRatioPct >= 18%` | — |
| `city_builder_10` | `epic` | `cumulative_counter` | Complete 10 Property Developer projects | — |
| `fashion_icon_10` | `epic` | `cumulative_counter` | Launch 10 Fashion House collections | — |
| `ai_pioneer` | `legendary` | `current_state` | AI Lab with all 4 models unlocked | — |
| `crisis_proof` | `rare` | `cumulative_counter` | Resolve 3 executive crises | `crimson_executive` |

### E. Luxury, Vault & Collections (`luxury`, 9)
| ID | Rarity | Mode | Condition | Cosmetic Card |
| :--- | :--- | :--- | :--- | :--- |
| `first_car` | `common` | `one_time` | Own >= 1 car | — |
| `dream_garage_10` | `rare` | `current_state` | Own >= 10 distinct vehicles (`car` / `aircraft` / `yacht`) | — |
| `master_of_seas` | `rare` | `one_time` | Own >= 1 yacht | — |
| `executive_class` | `rare` | `one_time` | Own >= 1 private aircraft | — |
| `first_estate` | `rare` | `one_time` | Own a Residence estate | — |
| `wealth_sanctuary` | `epic` | `composite` | Own >0 Gold, >0 Silver, and >0 Diamonds in Vault | — |
| `vault_titan` | `epic` | `current_state` | Store >= 30 total vault units | `bullion_noir` |
| `collector_elite` | `rare` | `current_state` | Own >= 4 collection items | — |
| `legendary_collector` | `epic` | `one_time` | Complete 1 full collection category | — |

### F. Earnings & Clicker (`earnings`, 6)
| ID | Rarity | Mode | Condition |
| :--- | :--- | :--- | :--- |
| `taps_100` | `common` | `cumulative_counter` | `profile.totalTaps >= 100` (token-bucket valid taps only) |
| `taps_1000` | `uncommon` | `cumulative_counter` | `profile.totalTaps >= 1000` |
| `taps_10000` | `rare` | `cumulative_counter` | `profile.totalTaps >= 10000` |
| `tap_level_5` | `uncommon` | `current_state` | `profile.tapLevel >= 5` |
| `tap_level_10` | `rare` | `current_state` | `profile.tapLevel >= 10` |
| `tap_level_max` | `epic` | `current_state` | `profile.tapLevel >= ECONOMY_CONFIG.MAX_TAP_LEVEL` (20) |

### G. Daily Contracts & Consistency (`contracts`, 6)
| ID | Rarity | Mode | Condition | Cosmetic Card |
| :--- | :--- | :--- | :--- | :--- |
| `contracts_claimed_1` | `common` | `cumulative_counter` | `dailyContracts.totalContractsClaimed >= 1` | — |
| `contracts_full_day_1` | `uncommon` | `cumulative_counter` | Complete & claim all 3 contracts in one day (`fullContractDaysCompleted >= 1`) | — |
| `contracts_claimed_10` | `uncommon` | `cumulative_counter` | `dailyContracts.totalContractsClaimed >= 10` | — |
| `daily_streak_7` | `epic` | `peak_milestone` | `dailyContracts.bestStreakDays >= 7` | `aurora_obsidian` |
| `contracts_claimed_50` | `rare` | `cumulative_counter` | `dailyContracts.totalContractsClaimed >= 50` | — |
| `contracts_claimed_100` | `legendary` | `cumulative_counter` | `dailyContracts.totalContractsClaimed >= 100` | — |

### H. Secret Achievements (`secrets`, 4)
Secret achievements render masked metadata (`achievements.secretTitle` / `achievements.secretDescription`, `? / ?`) until unlocked.

| ID | Rarity | Mode | Condition |
| :--- | :--- | :--- | :--- |
| `against_all_odds` | `epic` | `cumulative_counter` | `positiveCrisesResolved >= 5` (`reputationDelta > 0`) |
| `exclusive_acquisition` | `legendary` | `one_time` | Own `island_emerald_isle`, `private_citadel`, `air_boing_vip`, or `yacht_lurssena` |
| `ultimate_rival` | `legendary` | `one_time` | Reach Rank #1 on Forbs leaderboard (surpass Eliot Misk at `$430B`) |
| `obsidian_legend` | `mythic` | `meta_catalog` | Unlock all 69 other permanent achievements |

---

## 4. Historical Counters, Migrations & Retroactive Rules

- **Counters (`state.achievements.counters`):**
  `crisesResolved`, `positiveCrisesResolved`, `auctionsWonAndSold`, `profitableRestoredAuctions`, `projectsCompletedOrLaunched`, `esportsTournamentsWon`, `excellentGamesReleased`, `propertyProjectsCompleted`, `fashionCollectionsLaunched`, `fullContractDaysCompleted`, `profitableInvestmentSales`, `realizedInvestmentProfit` (floored at `$0.00`, losses offset gains), `peakRealizedInvestmentProfit`, and `peakNetWorth`.
- **Save Migration (`v1..v13 -> v14`):**
  - Existing unlocked records, `syncedToPlayGames` flags, and bank cards are preserved intact.
  - Missing historical counters default conservatively to `0` / `'0.00'` (never fabricated for unrecorded legacy events).
  - Retroactive evaluation unlocks milestones verifiable from stored state (`net_worth_*`, ranks, owned businesses/sectors/buildings/vehicles/collections, Game Studio archived/history scores `>= 8.2`, Airline regions, Neobank charter/products/liquidity, Property Developer `completedProjects`, Fashion `collectionsLaunched`, Auction `lotsSold` & `profitableRestoredLotsSold`, `totalTaps`, `tapLevel`, `dailyContracts.totalContractsClaimed` & `bestStreakDays`).
  - Migration returns `retroactiveUnlockedIds` so `bootstrap()` displays **one consolidated summary toast** instead of spamming dozens of notifications.

---

## 5. Rules for Future Achievements & Google Play Games

1. Every new achievement MUST have a stable lowercase snake_case `id`, explicit `rarity`, `progressMode`, bilingual `en.json` + `es.json` strings, and an `EXPO_PUBLIC_PG_ACH_*` env key.
2. Never remove or rename existing IDs (preserving player unlock history and Google Play Console bindings).
3. Cosmetic rewards (`rewardCardId`) may never attach revenue or gameplay multipliers.
4. Keep `obsidian_legend` evaluated strictly after non-meta achievements using `ACHIEVEMENT_NON_META_COUNT`.
5. `PlayGamesService` (`src/services/playGames.ts`) remains decoupled behind `NoopPlayGamesService` until Phase 2 attaches native Google Play Games Services v2 post-launch.
