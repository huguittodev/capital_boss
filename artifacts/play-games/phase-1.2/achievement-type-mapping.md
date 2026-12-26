# Achievement Type Mapping & CSV Sanitization Report (Phase 1.2)

- **Standard:** 55 (including all 11 `decimal.js` monetary milestones, `one_time`, `current_state`, `composite`, and `target = 1` counters).
- **Incremental:** 15 (strictly monotonic integer counters with `2 <= steps <= 10,000`).
- **Overflow, rounding & monotonicity rule:** `clampInt(raw, 0, maxSteps) = Math.min(maxSteps, Math.max(0, Math.floor(raw)))`. Values exceeding `maxSteps` clamp safely; calls in Phase 1.4 use idempotent `setStepsImmediate()`.

## Incremental Achievements (15)

| # | Local ID | Max Steps | Local Progress Source | Formula | Initial State |
| :---: | :--- | :---: | :--- | :--- | :---: |
| 33 | `gaming_legend` | 10 | `state.achievements.counters.excellentGamesReleased` | `clampInt(counters.excellentGamesReleased, 0, 10)` | Revealed |
| 37 | `esports_king_10` | 10 | `state.achievements.counters.esportsTournamentsWon` | `clampInt(counters.esportsTournamentsWon, 0, 10)` | Revealed |
| 38 | `auction_master` | 3 | `state.achievements.counters.auctionsWonAndSold` | `clampInt(counters.auctionsWonAndSold, 0, 3)` | Revealed |
| 39 | `collectors_eye_10` | 10 | `state.achievements.counters.profitableRestoredAuctions` | `clampInt(counters.profitableRestoredAuctions, 0, 10)` | Revealed |
| 42 | `city_builder_10` | 10 | `state.achievements.counters.propertyProjectsCompleted` | `clampInt(counters.propertyProjectsCompleted, 0, 10)` | Revealed |
| 43 | `fashion_icon_10` | 10 | `state.achievements.counters.fashionCollectionsLaunched` | `clampInt(counters.fashionCollectionsLaunched, 0, 10)` | Revealed |
| 45 | `crisis_proof` | 3 | `state.achievements.counters.crisesResolved` | `clampInt(counters.crisesResolved, 0, 3)` | Revealed |
| 55 | `taps_100` | 100 | `state.profile.totalTaps` | `clampInt(profile.totalTaps, 0, 100)` | Revealed |
| 56 | `taps_1000` | 1000 | `state.profile.totalTaps` | `clampInt(profile.totalTaps, 0, 1000)` | Revealed |
| 57 | `taps_10000` | 10000 | `state.profile.totalTaps` | `clampInt(profile.totalTaps, 0, 10000)` | Revealed |
| 63 | `contracts_claimed_10` | 10 | `state.dailyContracts.totalContractsClaimed` | `clampInt(dailyContracts.totalContractsClaimed, 0, 10)` | Revealed |
| 65 | `contracts_claimed_50` | 50 | `state.dailyContracts.totalContractsClaimed` | `clampInt(dailyContracts.totalContractsClaimed, 0, 50)` | Revealed |
| 66 | `contracts_claimed_100` | 100 | `state.dailyContracts.totalContractsClaimed` | `clampInt(dailyContracts.totalContractsClaimed, 0, 100)` | Revealed |
| 67 | `against_all_odds` | 5 | `state.achievements.counters.positiveCrisesResolved` | `clampInt(counters.positiveCrisesResolved, 0, 5)` | Hidden |
| 70 | `obsidian_legend` | 69 | `unlockedNonMetaCount` | `clampInt(unlockedNonMetaCount, 0, 69)` | Hidden |

## CSV Comma Sanitization Diff (In-App `en.json` / `es.json` Unchanged)

Google Play Console forbids raw commas inside bulk-import CSV fields. Only the exported CSV rows were sanitized:

| Local ID | Field | Original (In-App) | Exported (Play Console CSV) |
| :--- | :--- | :--- | :--- |
| `net_worth_1k` | `enDesc` | Reach $1,000 in net worth. | Reach $1K in net worth. |
| `net_worth_10k` | `enDesc` | Reach $10,000 in net worth. | Reach $10K in net worth. |
| `net_worth_100k` | `enDesc` | Reach $100,000 in net worth. | Reach $100K in net worth. |
| `first_investor` | `enDesc` | Acquire any stock, cryptocurrency, or real estate asset. | Acquire any stock / cryptocurrency or real estate asset. |
| `first_investor` | `esDesc` | Compra cualquier acción, criptomoneda o inmueble. | Compra cualquier acción / criptomoneda o inmueble. |
| `diversified_investor` | `enDesc` | Hold stocks, cryptocurrency, and real estate at the same time. | Hold stocks / cryptocurrency and real estate at the same time. |
| `diversified_investor` | `esDesc` | Posee acciones, criptomonedas e inmuebles al mismo tiempo. | Posee acciones / criptomonedas e inmuebles al mismo tiempo. |
| `elite_banker` | `enDesc` | Reach Neobank Charter Lv. 5, unlock all 4 products, and maintain >=18% liquidity reserve. | Reach Neobank Charter Lv. 5 / unlock all 4 products and maintain >=18% liquidity reserve. |
| `elite_banker` | `esDesc` | Alcanza licencia Niv. 5, los 4 productos y >=18% de reserva de liquidez en Neobanco. | Alcanza licencia Niv. 5 / los 4 productos y >=18% de reserva de liquidez en Neobanco. |
| `dream_garage_10` | `enDesc` | Own 10 different luxury vehicles (cars, jets, or yachts). | Own 10 different luxury vehicles (cars / jets or yachts). |
| `dream_garage_10` | `esDesc` | Posee 10 vehículos diferentes (coches, aeronaves o yates). | Posee 10 vehículos diferentes (coches / aeronaves o yates). |
| `wealth_sanctuary` | `enDesc` | Store gold, silver, and diamonds inside your vault at the same time. | Store gold / silver and diamonds inside your vault at the same time. |
| `wealth_sanctuary` | `esDesc` | Guarda oro, plata y diamantes en tu bóveda simultáneamente. | Guarda oro / plata y diamantes en tu bóveda simultáneamente. |
| `taps_1000` | `enDesc` | Perform 1,000 valid taps in the earnings zone. | Perform 1000 valid taps in the earnings zone. |
| `taps_10000` | `enDesc` | Perform 10,000 valid taps in the earnings zone. | Perform 10000 valid taps in the earnings zone. |
| `exclusive_acquisition` | `enDesc` | Acquire a pinnacle flagship asset (Emerald Isle, Private Citadel, Boing 747 VIP, or Lurssena Megayacht). | Acquire a pinnacle flagship asset (Emerald Isle / Private Citadel / Boing 747 VIP or Lurssena Megayacht). |
| `exclusive_acquisition` | `esDesc` | Adquiere una pieza cumbre exclusiva (Isla Esmeralda, Ciudadela Privada, Boing 747 VIP o Megayate Lurssena). | Adquiere una pieza cumbre exclusiva (Isla Esmeralda / Ciudadela Privada / Boing 747 VIP o Megayate Lurssena). |
