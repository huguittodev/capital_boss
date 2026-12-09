import { ECONOMY_CONFIG } from '@/config/economy';
import {
  advanceLivingEconomy,
  advanceMarketPrices,
  advanceSimulationTo,
  executeBusinessMerger,
  getActiveHoldingSynergies,
  getBusinessHourlyNumbers,
  getBusinessResaleValue,
  getBusinessUpgradeCost,
  getCryptoPortfolioSummary,
  getForbsLeaderboard,
  getFortuneBreakdown,
  getNetWorth,
  getNextUpgradeProfitGrowth,
  getRealEstateSummary,
  getResidenceVaultSummary,
  getStockPortfolioSummary,
  getTotalHourlyNetProfit,
  sellBusiness,
  settleTimeElapsed,
} from '@/engine';

import { FIXTURE_BASE_MS, RAW_V1_SAVE, RAW_V2_SAVE, buildFullBaselineV3GameState } from '../fixtures/saves';

describe('engine/regressionBaseline (Block 3.0.1)', () => {
  it('verifies v1, v2, and v3 save fixture shapes are valid and deterministic', () => {
    expect(RAW_V1_SAVE.schemaVersion).toBe(1);
    expect(RAW_V2_SAVE.schemaVersion).toBe(2);

    const a = buildFullBaselineV3GameState(FIXTURE_BASE_MS, 4242);
    const b = buildFullBaselineV3GameState(FIXTURE_BASE_MS, 4242);
    expect(a).toEqual(b);
    expect(a.businesses).toHaveLength(5);
    expect(a.residence.estateId).toBe('penthouse_suite');
    expect(a.residence.securityLevel).toBe(2);
    expect(a.residence.chambers.gold.ownedUnits).toBe(2);
  });

  it('captures exact current hourly metrics, synergies, upgrade costs, and valuations', () => {
    const state = buildFullBaselineV3GameState(FIXTURE_BASE_MS, 4242);
    const atMs = state.lastTickAtMs;

    const synergies = getActiveHoldingSynergies(state.businesses);
    expect(synergies).toEqual([]);

    const perBusiness = state.businesses.map((biz) => {
      const hourly = getBusinessHourlyNumbers(biz, state.economy, atMs, state.businesses);
      return {
        sectorId: biz.sectorId,
        hourlyRevenue: hourly.hourlyRevenue,
        hourlyExpense: hourly.hourlyExpense,
        hourlyNetProfit: hourly.hourlyNetProfit,
        upgradeCost: getBusinessUpgradeCost(biz),
        nextGrowth: getNextUpgradeProfitGrowth(biz, state.economy, state.businesses),
        resaleValue: getBusinessResaleValue(biz),
      };
    });

    expect(perBusiness).toEqual([
      {
        sectorId: 'coffee_chain',
        hourlyRevenue: '1719.53',
        hourlyExpense: '590.85',
        hourlyNetProfit: '1128.68',
        upgradeCost: '4536.00',
        nextGrowth: '396.06',
        resaleValue: '5971.00',
      },
      {
        sectorId: 'game_studio',
        hourlyRevenue: expect.any(String),
        hourlyExpense: '999.90',
        hourlyNetProfit: expect.any(String),
        upgradeCost: '85000.00',
        nextGrowth: '0.00',
        resaleValue: expect.any(String),
      },
      {
        sectorId: 'saas_startup',
        hourlyRevenue: expect.any(String),
        hourlyExpense: '3434.00',
        hourlyNetProfit: expect.any(String),
        upgradeCost: '55000.00',
        nextGrowth: '-1414.00',
        resaleValue: '233520.00',
      },
      {
        sectorId: 'ev_automaker',
        hourlyRevenue: '255440.00',
        hourlyExpense: '201192.00',
        hourlyNetProfit: '54248.00',
        upgradeCost: '900000.00',
        nextGrowth: '54248.00',
        resaleValue: '1344000.00',
      },
      {
        sectorId: 'esports_club',
        hourlyRevenue: expect.any(String),
        hourlyExpense: '54540.00',
        hourlyNetProfit: expect.any(String),
        upgradeCost: '2600000.00',
        nextGrowth: '13650.00',
        resaleValue: '3657500.00',
      },
    ]);

    const totalHourlyNet = getTotalHourlyNetProfit(state, atMs);
    expect(Number(totalHourlyNet)).toBeGreaterThan(0);

    const breakdown = getFortuneBreakdown(state);
    expect(breakdown.totalFortune).toBe(getNetWorth(state));
    const expectedVaultVal = getResidenceVaultSummary(state.residence, state.market).totalValue;
    expect(breakdown.residence).toBe(expectedVaultVal);
    expect(Number(expectedVaultVal)).toBeGreaterThan(350_000);
    expect(Number(getStockPortfolioSummary(state).totalValue)).toBeGreaterThan(0);
    expect(getRealEstateSummary(state).ownedCount).toBe(1);
    expect(Number(getCryptoPortfolioSummary(state).totalValue)).toBeGreaterThan(0);
    expect(state.cryptoHoldings).toHaveLength(1);
    expect(getForbsLeaderboard(state).playerRank).toBeGreaterThanOrEqual(1);
  });

  it('captures baseline settleTimeElapsed, merger, resale, market, and macro cycle behavior', () => {
    const state = buildFullBaselineV3GameState(FIXTURE_BASE_MS, 4242);
    const startMs = state.lastTickAtMs;

    const settled1h = settleTimeElapsed(state, startMs + 3_600_000);
    const expectedHourly = getTotalHourlyNetProfit(state, startMs);
    expect(Number(expectedHourly)).toBeGreaterThan(175_000);
    // Unified chronological settlement over 1h integrates cycles, events, and market dividends
    let stepped = state;
    for (let s = 1; s <= 3600; s += 1) {
      stepped = advanceSimulationTo(stepped, startMs + s * 1000).state;
    }
    expect(settled1h.state.profile.balance).toBe(stepped.profile.balance);
    expect(settled1h.state.market).toEqual(stepped.market);
    expect(settled1h.state.economy).toEqual(stepped.economy);
    expect(Number(settled1h.summary.earned)).toBeGreaterThan(150_000);

    // 1 market tick
    const marketNext = advanceMarketPrices(state, startMs + ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS);
    expect(marketNext.market.lastUpdatedAtMs).toBeGreaterThan(state.market.lastUpdatedAtMs);

    // 1 macro cycle rotation
    const cycleNext = advanceLivingEconomy(
      state,
      startMs + ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS + 1000,
    );
    expect(cycleNext.economy.cyclePhase).toBe('expansion');

    // Resale restores 70% valuation
    const coffee = state.businesses.find((b) => b.sectorId === 'coffee_chain')!;
    const sold = sellBusiness(state, coffee.id, startMs + 100);
    expect(sold.ok).toBe(true);
    if (sold.ok) {
      expect(sold.resaleValue).toBe(getBusinessResaleValue(coffee));
      expect(sold.state.businesses).toHaveLength(4);
    }

    // Legacy merger blueprint check (requirements unmet returns clean failure)
    const mergerFail = executeBusinessMerger(state, 'entertainment_holding', 'Mega Corp', startMs + 200);
    expect(mergerFail.ok).toBe(false);
    if (!mergerFail.ok) {
      expect(mergerFail.reason).toBe('requirements_not_met');
    }
  });
});
