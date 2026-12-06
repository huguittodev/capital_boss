import { NEOBANK_CONFIG } from '@/config/neobank';
import {
  SAVE_SCHEMA_VERSION,
  addMoney,
  buyBusiness,
  createInitialGameState,
  getActiveHoldingSynergies,
  getBusinessHourlyNumbers,
  getNeobankMetrics,
  getNetWorth,
  hireNeobankRiskOfficer,
  injectNeobankCapital,
  migrateRawGameState,
  setNeobankCreditTier,
  setNeobankRates,
  settleTimeElapsed,
  toggleNeobankRiskShield,
  unlockNeobankProduct,
  upgradeBusiness,
  type GameState,
} from '@/engine';

import { FIXTURE_BASE_MS, RAW_V9_SAVE } from '../fixtures/saves';

function withBalance(state: GameState, balance: string): GameState {
  return {
    ...state,
    profile: {
      ...state.profile,
      balance,
      totalEarnedLifetime: balance,
    },
  };
}

describe('engine/block3c4 (Digital Neobank)', () => {
  const START_MS = FIXTURE_BASE_MS;

  it('opens neobank with balanced Assets = Liabilities + Equity and excludes deposits from personal cash & net worth', () => {
    const startCash = '50000000.00';
    let state = withBalance(createInitialGameState(2001, START_MS, 'BankFounder'), startCash);
    const netWorthBefore = getNetWorth(state);

    const opened = buyBusiness(state, 'neobank', 'VaultPay Digital', START_MS + 10);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    state = opened.state;

    const biz = state.businesses.find((b) => b.sectorId === 'neobank')!;
    expect(biz.neobankState).toBeDefined();

    const metrics = getNeobankMetrics(biz.neobankState!, state.economy.cyclePhase);
    // Double-entry balance sheet invariant: activeLoans + liquidityReserve === customerDeposits + bankEquity
    expect(addMoney(metrics.activeLoans, metrics.liquidityReserve)).toBe(
      addMoney(metrics.customerDeposits, metrics.bankEquity),
    );
    expect(metrics.reserveRatioPct).toBeGreaterThanOrEqual(
      NEOBANK_CONFIG.MIN_LIQUIDITY_RESERVE_RATIO * 100,
    );

    // Deposits ($36M+) must NOT leak into player balance or inflate net worth above starting cash
    expect(state.profile.balance).toBe('35000000.00');
    expect(Number(getNetWorth(state))).toBeLessThanOrEqual(Number(netWorthBefore));

    // Starter spread yields positive net hourly profit
    const hourly = getBusinessHourlyNumbers(biz, state.economy, START_MS + 10, state.businesses);
    expect(Number(hourly.hourlyNetProfit)).toBeGreaterThan(50000);
  });

  it('adjusts spread via deposit/loan rates and enforces >=18% reserve floor across credit tiers', () => {
    let state = withBalance(createInitialGameState(2002, START_MS, 'SpreadMaster'), '50000000.00');
    const opened = buyBusiness(state, 'neobank', 'SpreadBank', START_MS);
    if (!opened.ok) throw new Error('open failed');
    state = opened.state;
    const bankId = state.businesses[0]!.id;

    // Switching to subprime increases utilization while respecting 18% liquidity reserve floor
    const subprime = setNeobankCreditTier(state, bankId, 'subprime');
    expect(subprime.ok).toBe(true);
    if (!subprime.ok) return;
    state = subprime.state;

    let metrics = getNeobankMetrics(state.businesses[0]!.neobankState!, state.economy.cyclePhase);
    expect(metrics.reserveRatioPct).toBeGreaterThanOrEqual(18);
    expect(addMoney(metrics.activeLoans, metrics.liquidityReserve)).toBe(
      addMoney(metrics.customerDeposits, metrics.bankEquity),
    );

    // Inverted rates (9.0% deposit APY vs 8.5% loan APR) drive negative spread & loss
    const inverted = setNeobankRates(state, bankId, 9.0, 8.5);
    expect(inverted.ok).toBe(true);
    if (!inverted.ok) return;
    state = inverted.state;

    metrics = getNeobankMetrics(state.businesses[0]!.neobankState!, state.economy.cyclePhase);
    expect(metrics.netSpreadPct).toBeLessThan(0);
    expect(Number(metrics.hourlyNetProfit)).toBeLessThan(0);
  });

  it('unlocks fee products gated by charter level and handles voluntary equity injection without net-worth inflation', () => {
    let state = withBalance(createInitialGameState(2003, START_MS, 'CapitalAllocator'), '200000000.00');
    const opened = buyBusiness(state, 'neobank', 'CharterBank', START_MS);
    if (!opened.ok) throw new Error('open failed');
    state = opened.state;
    const bankId = state.businesses[0]!.id;

    // business_accounts requires Charter Lv 2
    const blocked = unlockNeobankProduct(state, bankId, 'business_accounts', START_MS + 100);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toBe('requirement_not_met');
    }

    // debit_cards is available at Charter Lv 1
    const debit = unlockNeobankProduct(state, bankId, 'debit_cards', START_MS + 200);
    expect(debit.ok).toBe(true);
    if (!debit.ok) return;
    state = debit.state;

    const afterDebit = getNeobankMetrics(state.businesses[0]!.neobankState!, state.economy.cyclePhase);
    expect(afterDebit.productFeeRatePct).toBeCloseTo(0.45, 2);

    // Voluntary equity injection increases bankEquity 1:1 while valuation gains 0.85x (no inflation exploit)
    const netWorthBeforeInject = getNetWorth(state);
    const equityBefore = state.businesses[0]!.neobankState!.bankEquity;
    const injected = injectNeobankCapital(state, bankId, '10000000.00', START_MS + 300);
    expect(injected.ok).toBe(true);
    if (!injected.ok) return;
    state = injected.state;

    const equityAfter = state.businesses[0]!.neobankState!.bankEquity;
    expect(equityAfter).toBe(addMoney(equityBefore, '10000000.00'));
    expect(Number(getNetWorth(state))).toBeLessThan(Number(netWorthBeforeInject));
  });

  it('grows customer deposits offline across ticks and auto-shields subprime during contraction once CRO is hired', () => {
    let state = withBalance(createInitialGameState(2004, START_MS, 'RiskBoss'), '250000000.00');
    const opened = buyBusiness(state, 'neobank', 'FortressBank', START_MS);
    if (!opened.ok) throw new Error('open failed');
    state = opened.state;
    const bankId = state.businesses[0]!.id;

    const depositsBefore = Number(state.businesses[0]!.neobankState!.customerDeposits);

    // CRO locked at Charter Lv 1
    expect(hireNeobankRiskOfficer(state, bankId, START_MS + 50).ok).toBe(false);

    // Upgrade Charter to Lv 2, hire CRO, set subprime, trigger contraction cycle
    const upgraded = upgradeBusiness(state, bankId, START_MS + 100);
    if (!upgraded.ok) throw new Error('upgrade failed');
    state = upgraded.state;

    const cro = hireNeobankRiskOfficer(state, bankId, START_MS + 200);
    expect(cro.ok).toBe(true);
    if (!cro.ok) return;
    state = cro.state;

    const subprime = setNeobankCreditTier(state, bankId, 'subprime');
    if (!subprime.ok) throw new Error('tier failed');
    state = subprime.state;

    // Force contraction phase so 3m bank tick fires inside the 5m contraction window
    state = {
      ...state,
      economy: {
        ...state.economy,
        cyclePhase: 'contraction',
        lastUpdatedAtMs: START_MS + 200,
      },
    };

    const firstSettleAt = START_MS + 200 + NEOBANK_CONFIG.BANK_TICK_INTERVAL_MS + 1000;
    const settled = settleTimeElapsed(state, firstSettleAt);
    state = settled.state;

    const nbAfter = state.businesses[0]!.neobankState!;
    expect(Number(nbAfter.customerDeposits)).toBeGreaterThan(depositsBefore);
    expect(nbAfter.creditRiskTier).toBe('balanced');

    // Disabling auto-shield allows manual subprime even in contraction
    const toggledOff = toggleNeobankRiskShield(state, bankId, false);
    expect(toggledOff.ok).toBe(true);
    if (!toggledOff.ok) return;
    state = setNeobankCreditTier(toggledOff.state, bankId, 'subprime').state;
    state = {
      ...state,
      economy: {
        ...state.economy,
        cyclePhase: 'contraction',
        lastUpdatedAtMs: state.lastTickAtMs,
      },
    };

    const settledManual = settleTimeElapsed(
      state,
      state.lastTickAtMs + NEOBANK_CONFIG.BANK_TICK_INTERVAL_MS + 1000,
    );
    expect(settledManual.state.businesses[0]!.neobankState!.creditRiskTier).toBe('subprime');
  });

  it('activates neobank + saas_startup synergy and migrates RAW_V9_SAVE cleanly to v10', () => {
    let state = withBalance(createInitialGameState(2005, START_MS, 'FintechBoss'), '250000000.00');
    const b1 = buyBusiness(state, 'neobank', 'NeoAlpha', START_MS + 10);
    if (!b1.ok) throw new Error('open bank failed');
    state = b1.state;
    const b2 = buyBusiness(state, 'saas_startup', 'CloudPay', START_MS + 20);
    if (!b2.ok) throw new Error('open saas failed');
    state = b2.state;

    const activeSynergies = getActiveHoldingSynergies(state.businesses);
    expect(activeSynergies.some((s) => s.id === 'neobank_saas_fintech')).toBe(true);

    const migrated = migrateRawGameState(RAW_V9_SAVE, START_MS + 1000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(SAVE_SCHEMA_VERSION).toBeGreaterThanOrEqual(10);
    expect(migrated.state.profile.balance).toBe('20000000.00');
  });
});
