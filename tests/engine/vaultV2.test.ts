import { ECONOMY_CONFIG } from '@/config/economy';
import {
  ESTATE_CATALOG,
  VAULT_COMMODITY_CATALOG,
} from '@/config/livingEconomy';
import {
  SAVE_SCHEMA_VERSION,
  advanceMarketPrices,
  advanceSimulationTo,
  buyEstate,
  buyVaultAsset,
  createInitialGameState,
  expandVaultChamber,
  getResidenceVaultSummary,
  getVaultChamberSummary,
  getVaultLiquidationFactor,
  migrateRawGameState,
  sellVaultAsset,
  settleTimeElapsed,
  upgradeResidenceSecurity,
} from '@/engine';

import { FIXTURE_BASE_MS, RAW_V3_LEGACY_SAVE } from '../fixtures/saves';

describe('engine/vaultV2 (Block 3A)', () => {
  const START_MS = 1_700_000_000_000;

  function buildRichVaultState(seed = 2027) {
    const base = createInitialGameState(seed, START_MS, 'Vault Tycoon');
    return {
      ...base,
      profile: {
        ...base.profile,
        balance: '50000000.00',
        totalEarnedLifetime: '50000000.00',
      },
    };
  }

  it('migrates legacy v3/v4 platinum_ingot to silver 1:20 with $0.00 net worth and cost basis loss', () => {
    const legacySave = {
      ...RAW_V3_LEGACY_SAVE,
      schemaVersion: 4,
      residence: {
        estateId: 'penthouse_suite',
        securityLevel: 2,
        vaultAssets: {
          gold_bar: 3, // 3 * $50,000 = $150,000
          platinum_ingot: 4, // 4 * $250,000 = $1,000,000 -> 80 silver @ $12,500 = $1,000,000
          diamond_case: 2, // 2 * $2,500,000 = $5,000,000
        },
      },
    };

    const migrated = migrateRawGameState(legacySave, FIXTURE_BASE_MS);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;

    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.state.residence.chambers.gold.ownedUnits).toBe(3);
    expect(migrated.state.residence.chambers.gold.totalCostBasis).toBe('150000.00');
    expect(migrated.state.residence.chambers.silver.ownedUnits).toBe(80);
    expect(migrated.state.residence.chambers.silver.totalCostBasis).toBe('1000000.00');
    expect(migrated.state.residence.chambers.diamond.ownedUnits).toBe(2);
    expect(migrated.state.residence.chambers.diamond.totalCostBasis).toBe('5000000.00');

    // Capacity expands defensively so 80 silver units never exceed penthouse starter capacity (40 -> 80)
    expect(migrated.state.residence.chambers.silver.capacityUnits).toBe(80);
    expect(migrated.state.market.commodities.gold.currentPrice).toBe('50000.00');
    expect(migrated.state.market.commodities.silver.currentPrice).toBe('12500.00');
    expect(migrated.state.market.commodities.diamond.currentPrice).toBe('2500000.00');

    const summary = getResidenceVaultSummary(migrated.state.residence, migrated.state.market);
    expect(summary.vaultValue).toBe('6150000.00');
    expect(summary.totalCostBasis).toBe('6150000.00');
    expect(summary.unrealizedPnl).toBe('0.00');
  });

  it('tracks independent chamber capacities, packages, weighted cost basis, P&L, and security liquidation up to 98%', () => {
    let state = buildRichVaultState(88);
    const villaBuy = buyEstate(state, 'cliffside_villa', START_MS + 100);
    expect(villaBuy.ok).toBe(true);
    if (!villaBuy.ok) return;
    state = villaBuy.state;

    const villaSpec = ESTATE_CATALOG.find((e) => e.id === 'cliffside_villa')!;
    expect(state.residence.chambers.gold.capacityUnits).toBe(villaSpec.baseChamberCapacity.gold);
    expect(state.residence.chambers.silver.capacityUnits).toBe(villaSpec.baseChamberCapacity.silver);

    // Expanding gold chamber leaves silver and diamond capacities independent
    const expGold = expandVaultChamber(state, 'gold', 'medium', START_MS + 200);
    expect(expGold.ok).toBe(true);
    if (!expGold.ok) return;
    state = expGold.state;
    expect(state.residence.chambers.gold.capacityUnits).toBe(
      villaSpec.baseChamberCapacity.gold + 60,
    );
    expect(state.residence.chambers.silver.capacityUnits).toBe(villaSpec.baseChamberCapacity.silver);
    expect(state.residence.chambers.gold.expansionTier).toBe(1);

    // Buy at T1, advance market ticks, buy again at T2 -> check weighted avg cost & unrealized P&L
    const buy1 = buyVaultAsset(state, 'gold', 5, START_MS + 300);
    expect(buy1.ok).toBe(true);
    if (!buy1.ok) return;
    state = buy1.state;

    state = advanceMarketPrices(state, START_MS + 300 + 40 * ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS);
    const buy2 = buyVaultAsset(state, 'gold', 5, state.market.lastUpdatedAtMs + 100);
    expect(buy2.ok).toBe(true);
    if (!buy2.ok) return;
    state = buy2.state;

    const chamberSummary = getVaultChamberSummary(state.residence, 'gold', state.market);
    expect(chamberSummary.ownedUnits).toBe(10);
    expect(Number(chamberSummary.averageBuyPrice)).toBeGreaterThan(0);

    // Upgrade security to Lv.5 -> liquidation reaches 98%
    for (let lv = 2; lv <= 5; lv += 1) {
      const up = upgradeResidenceSecurity(state, START_MS + 700_000 + lv * 100);
      expect(up.ok).toBe(true);
      if (up.ok) state = up.state;
    }
    expect(getVaultLiquidationFactor(state.residence.securityLevel)).toBe('0.98');

    const sellAll = sellVaultAsset(state, 'gold', 10, START_MS + 800_000);
    expect(sellAll.ok).toBe(true);
    if (!sellAll.ok) return;
    expect(sellAll.state.residence.chambers.gold.ownedUnits).toBe(0);
    expect(sellAll.state.residence.chambers.gold.totalCostBasis).toBe('0.00');
  });

  it('applies safe-haven macro drift in contraction and matches 3600x1s vs 1x3600s for commodity prices', () => {
    const base = createInitialGameState(505, START_MS, 'Macro Gold');
    const t0 = base.lastTickAtMs;

    // Contraction lifts average gold prices compared to peak over identical ticks
    const contractionStart = {
      ...base,
      economy: { ...base.economy, cyclePhase: 'contraction' as const },
    };
    const peakStart = {
      ...base,
      economy: { ...base.economy, cyclePhase: 'peak' as const },
    };

    const goldMin =
      Number(VAULT_COMMODITY_CATALOG[0]!.fairPrice) * VAULT_COMMODITY_CATALOG[0]!.minFactor;
    const afterContraction = advanceMarketPrices(
      contractionStart,
      t0 + 40 * ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS,
    );
    const afterPeak = advanceMarketPrices(peakStart, t0 + 40 * ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS);
    expect(Number(afterContraction.market.commodities.gold.currentPrice)).toBeGreaterThanOrEqual(
      goldMin,
    );
    expect(Number(afterContraction.market.commodities.gold.currentPrice)).toBeGreaterThan(
      Number(afterPeak.market.commodities.gold.currentPrice),
    );

    // 3600 x 1s online vs 1 x 3600s offline produces identical commodity prices & histories
    let stepped = base;
    for (let s = 1; s <= 3600; s += 1) {
      stepped = settleTimeElapsed(stepped, t0 + s * 1000).state;
    }
    const jumped = advanceSimulationTo(base, t0 + 3_600_000, { logOfflineTransaction: false });
    expect(stepped.market.commodities).toEqual(jumped.state.market.commodities);
    expect(stepped.market.commodities.gold.history).toHaveLength(
      ECONOMY_CONFIG.MARKET_HISTORY_LENGTH,
    );
  });
});
